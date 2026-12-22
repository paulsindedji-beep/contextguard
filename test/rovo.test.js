import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryStore } from '../src/storage/store.js';
import { createActions } from '../src/rovo/actions.js';
import { DEMO_NODES, DEMO_EDGES } from '../src/demo-data.js';
import { edgeKey } from '../src/storage/store.js';
import { readFileSync } from 'node:fs';

async function seeded() {
  const store = createMemoryStore();
  for (const n of DEMO_NODES) await store.set(`node:${n.id}`, n);
  for (const e of DEMO_EDGES) await store.set(edgeKey(e), e);
  const jira = { getIssue: async (key) => ({ key, ari: `ari:x/${key}`, fields: { summary: 'Live item', status: { name: 'To Do' }, issuelinks: [{ type: { name: 'Blocks' }, outwardIssue: { key: 'PAY-103' } }, { type: { name: 'Blocks' }, inwardIssue: { key: 'PAY-101' } }] } }) };
  const twg = { relatedIssues: async (k) => [{ from: k, to: 'PAY-109', type: 'relates', source: 'teamwork-graph' }] };
  return createActions({ store, jira, twg });
}

test('Impact Analysis action returns score, level, paths and hotspots', async () => {
  const r = await (await seeded()).impactAnalysis({ issueKey: 'pay-101' });
  assert.match(r.summary, /PAY-101 risk \d+\/100/);
  assert.ok(r.analysis.criticalPaths.length && r.analysis.cascades.length);
  assert.equal(r.hotspots[0].id, 'PAY-101');
});

test('Dependency Extraction action splits upstream/downstream and includes Teamwork Graph edges', async () => {
  const r = await (await seeded()).dependencyExtraction({ issueKey: 'PAY-110' });
  assert.deepEqual(r.upstream.map((u) => u.item), ['PAY-101']);
  assert.ok(r.downstream.some((d) => d.item === 'PAY-103'));
  assert.ok(r.downstream.some((d) => d.source === 'teamwork-graph'));
});

test('Mitigation Plan action returns ordered steps', async () => {
  const r = await (await seeded()).mitigationPlan({ issueKey: 'PAY-101' });
  assert.equal(r.plan.steps[0].priority, 'P0');
  assert.match(r.summary, /mitigation step/);
});

test('actions reject invalid keys and lazily ingest unknown ones', async () => {
  const a = await seeded();
  await assert.rejects(a.impactAnalysis({ issueKey: 'drop table' }), /not a valid/);
  const r = await a.impactAnalysis({ issueKey: 'PAY-110' });
  assert.match(r.summary, /PAY-110/);
});

test('manifest declares the agent, 3 actions with matching functions, queue and consumer', () => {
  const m = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');
  for (const k of ['rovo:agent', 'impact-analysis', 'dependency-extraction', 'mitigation-plan', 'consumer:', 'queue: contextguard-ingest', 'avi:jira:updated:issue']) assert.ok(m.includes(k), k);
  for (const fn of ['impactAnalysis', 'dependencyExtraction', 'mitigationPlan', 'onQueueMessage', 'onProductEvent']) assert.ok(m.includes(`index.${fn}`), fn);
});
