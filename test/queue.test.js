import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore, loadGraphData } from '../src/storage/store.js';
import { eventToMessages, produce, consume } from '../src/ingest/queue.js';
import { extractDependencies, extractFromText, edgeFromJiraLink } from '../src/engine/extract.js';

const issue = (key, fields = {}) => ({ key, fields: { summary: `S ${key}`, status: { name: 'To Do' }, priority: { name: 'High' }, ...fields } });

test('events map to queue messages', () => {
  assert.deepEqual(eventToMessages({ eventType: 'avi:jira:updated:issue', issue: { key: 'AA-1' } }), [{ kind: 'issue', key: 'AA-1' }]);
  assert.deepEqual(eventToMessages({ eventType: 'avi:jira:deleted:issue', issue: { key: 'AA-1' } }), [{ kind: 'issue-deleted', key: 'AA-1' }]);
  assert.deepEqual(eventToMessages({ eventType: 'avi:confluence:updated:page', page: { id: 42 } }), [{ kind: 'page', pageId: '42' }]);
  assert.equal(eventToMessages({ eventType: 'avi:other' }).length, 0);
});

test('produce pushes to the queue once and ignores irrelevant events', async () => {
  const pushed = [];
  const q = { push: async (m) => pushed.push(m) };
  assert.equal(await produce(q, { eventType: 'avi:jira:created:issue', issue: { key: 'AA-1' } }), 1);
  assert.equal(await produce(q, { eventType: 'avi:nothing' }), 0);
  assert.equal(pushed.length, 1);
});

test('consumer ingests an issue with links, is idempotent, and prunes removed links', async () => {
  const store = createMemoryStore();
  let links = [{ type: { name: 'Blocks' }, inwardIssue: { key: 'AA-1' } }];
  const jira = { getIssue: async (k) => issue(k, { issuelinks: links }) };
  const deps = { store, jira };
  await consume({ body: { kind: 'issue', key: 'BB-2' } }, deps);
  await consume({ body: { kind: 'issue', key: 'BB-2' } }, deps);
  let { nodes, edges } = await loadGraphData(store);
  assert.equal(edges.length, 1);
  assert.deepEqual([edges[0].from, edges[0].to, edges[0].type], ['AA-1', 'BB-2', 'blocks']);
  assert.ok(nodes.find((n) => n.id === 'AA-1').stub);
  links = [];
  await consume({ body: { kind: 'issue', key: 'BB-2' } }, deps);
  ({ edges } = await loadGraphData(store));
  assert.equal(edges.length, 0);
});

test('consumer parses description text, parent epic, deletion, and Confluence pages', async () => {
  const store = createMemoryStore();
  const adf = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'This is blocked by XX-9 and depends on YY-3' }] }] };
  const jira = { getIssue: async (k) => issue(k, { description: adf, parent: { key: 'EPIC-1' } }) };
  const confluence = { getPage: async (id) => ({ id, title: 'Runbook', body: '<p>Covers XX-9 and YY-3</p>' }) };
  await consume({ body: { kind: 'issue', key: 'ZZ-1' } }, { store, jira, confluence });
  await consume({ body: { kind: 'page', pageId: '7' } }, { store, jira, confluence });
  const { edges } = await loadGraphData(store);
  const has = (f, t, ty) => edges.some((e) => e.from === f && e.to === t && e.type === ty);
  assert.ok(has('XX-9', 'ZZ-1', 'blocks') && has('YY-3', 'ZZ-1', 'depends_on') && has('EPIC-1', 'ZZ-1', 'parent_of') && has('page:7', 'XX-9', 'documents'));
  await consume({ body: { kind: 'issue-deleted', key: 'ZZ-1' } }, { store, jira, confluence });
  assert.equal(await store.get('node:ZZ-1'), undefined);
});

test('consumer failures go to the dead-letter store and are re-thrown', async () => {
  const store = createMemoryStore();
  const jira = { getIssue: async () => { throw new Error('boom'); } };
  await assert.rejects(consume({ body: { kind: 'issue', key: 'AA-1' } }, { store, jira }), /boom/);
  assert.equal((await store.list('dlq:')).length, 1);
});

test('dependency extraction helpers', () => {
  assert.deepEqual(edgeFromJiraLink('AA-1', { type: { name: 'Blocks' }, outwardIssue: { key: 'BB-1' } }), { from: 'AA-1', to: 'BB-1', type: 'blocks' });
  assert.equal(extractFromText('AA-1', 'see also BB-2. waiting for CC-3').length, 2);
  assert.equal(extractDependencies({ key: 'AA-1', text: 'blocked by BB-1 blocked by BB-1' }).length, 1);
});
