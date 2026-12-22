import Resolver from '@forge/resolver';
import { Queue } from '@forge/events';
import { buildGraph, rankHotspots, detectCascades, findCycles } from './engine/riskEngine.js';
import { loadGraphData, edgeKey } from './storage/store.js';
import { createActions } from './rovo/actions.js';
import { QUEUE_KEY } from './ingest/queue.js';
import { DEMO_NODES, DEMO_EDGES } from './demo-data.js';
import { jira, getStore } from './adapters.js';

const resolver = new Resolver();
const actions = async () => createActions({ store: await getStore(), jira });

resolver.define('overview', async () => {
  const store = await getStore();
  const { nodes, edges } = await loadGraphData(store);
  const g = buildGraph(nodes, edges);
  return {
    nodeCount: nodes.length, edgeCount: edges.length,
    hotspots: rankHotspots(g, { limit: 5 }),
    cascades: detectCascades(g).slice(0, 5),
    cycles: findCycles(g).slice(0, 3),
    lastIngest: await store.get('meta:lastIngest'),
  };
});
resolver.define('impact', async ({ payload }) => (await actions()).impactAnalysis(payload));
resolver.define('plan', async ({ payload }) => (await actions()).mitigationPlan(payload));
resolver.define('extract', async ({ payload }) => (await actions()).dependencyExtraction(payload));

resolver.define('syncProject', async ({ payload }) => {
  const project = String(payload.project || '').replace(/[^A-Z0-9_]/gi, '');
  if (!project) throw new Error('Project key required');
  const keys = await jira.searchKeys(`project = ${project} ORDER BY updated DESC`, 100);
  const q = new Queue({ key: QUEUE_KEY });
  for (let i = 0; i < keys.length; i += 50) await q.push(keys.slice(i, i + 50).map((key) => ({ kind: 'issue', key })));
  return { queued: keys.length };
});

resolver.define('loadDemo', async () => {
  const store = await getStore();
  for (const n of DEMO_NODES) await store.set(`node:${n.id}`, n);
  for (const e of DEMO_EDGES) await store.set(edgeKey(e), { ...e, owner: 'demo', source: 'demo' });
  return { nodes: DEMO_NODES.length, edges: DEMO_EDGES.length };
});

export const handler = resolver.getDefinitions();
