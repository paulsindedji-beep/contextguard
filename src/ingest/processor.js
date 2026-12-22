// Event processing core. Idempotent: replaying an event yields the same graph.
import { extractDependencies } from '../engine/extract.js';
import { edgeKey } from '../storage/store.js';

/** Flatten Atlassian Document Format (or plain string) to text. */
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  return (node.content || []).map(adfToText).join(node.type === 'paragraph' ? '\n' : ' ');
}

export function normalizeIssue(raw) {
  const f = raw.fields || {};
  return {
    key: raw.key,
    node: {
      id: raw.key,
      title: f.summary || raw.key,
      status: f.status?.name || 'Unknown',
      priority: f.priority?.name || 'Medium',
      dueDate: f.duedate || null,
      assignee: f.assignee?.accountId || f.assignee?.displayName || null,
      type: f.issuetype?.name || 'Task',
      updated: f.updated || null,
    },
    links: f.issuelinks || [],
    text: adfToText(f.description),
    epic: f.parent?.key || null,
  };
}

async function replaceOwnedEdges(store, owner, edges) {
  const prev = (await store.get(`own:${owner}`)) || [];
  const next = new Set(edges.map(edgeKey));
  for (const k of prev) if (!next.has(k)) await store.delete(k);
  for (const e of edges) await store.set(edgeKey(e), { ...e, owner });
  await store.set(`own:${owner}`, [...next]);
}

async function ensureStub(store, id) {
  if (!(await store.get(`node:${id}`))) await store.set(`node:${id}`, { id, title: id, status: 'Unknown', priority: 'Medium', stub: true });
}

export async function ingestIssue(store, raw) {
  const n = normalizeIssue(raw);
  const edges = extractDependencies({ key: n.key, links: n.links, text: n.text });
  if (n.epic) edges.push({ from: n.epic, to: n.key, type: 'parent_of', source: 'jira-parent' });
  await store.set(`node:${n.key}`, n.node);
  for (const e of edges) await ensureStub(store, e.from === n.key ? e.to : e.from);
  await replaceOwnedEdges(store, n.key, edges);
  return { key: n.key, edges: edges.length };
}

export async function ingestPage(store, page) {
  const owner = `page-${page.id}`;
  const keys = [...new Set((page.body || '').match(/\b[A-Z][A-Z0-9]{1,9}-\d+\b/g) || [])];
  const edges = keys.map((k) => ({ from: `page:${page.id}`, to: k, type: 'documents', source: 'confluence' }));
  await store.set(`node:page:${page.id}`, { id: `page:${page.id}`, title: page.title || `Page ${page.id}`, status: 'Current', priority: 'Low', type: 'Page', assignee: 'n/a' });
  for (const k of keys) await ensureStub(store, k);
  await replaceOwnedEdges(store, owner, edges);
  return { page: page.id, edges: edges.length };
}

export async function removeIssue(store, key) {
  await replaceOwnedEdges(store, key, []);
  await store.delete(`node:${key}`);
  await store.delete(`own:${key}`);
}
