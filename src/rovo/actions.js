// The three Rovo actions. `createActions(deps)` keeps them testable; index.js wires real Forge dependencies.
import { buildGraph, analyzeImpact, rankHotspots } from '../engine/riskEngine.js';
import { generateMitigationPlan } from '../engine/mitigation.js';
import { extractDependencies } from '../engine/extract.js';
import { loadGraphData } from '../storage/store.js';
import { normalizeIssue, ingestIssue } from '../ingest/processor.js';

const KEY_RE = /^[A-Z][A-Z0-9]{1,9}-\d+$/;
const clean = (k) => String(k || '').trim().toUpperCase();

export function createActions({ store, jira, twg }) {
  async function graphFor(issueKey) {
    const key = clean(issueKey);
    if (!KEY_RE.test(key)) throw new Error(`"${issueKey}" is not a valid work item key (expected e.g. PAY-123).`);
    const { nodes, edges } = await loadGraphData(store);
    const g = buildGraph(nodes, edges);
    if (!g.nodes.has(key)) {
      if (jira) await ingestIssue(store, await jira.getIssue(key)); // lazy ingest
      const d = await loadGraphData(store);
      return { key, graph: buildGraph(d.nodes, d.edges) };
    }
    return { key, graph: g };
  }

  return {
    async impactAnalysis({ issueKey }) {
      const { key, graph } = await graphFor(issueKey);
      const a = analyzeImpact(graph, key);
      return {
        summary: `${key} risk ${a.score}/100 (${a.level}); ${a.impactedCount} downstream item(s) exposed; ${a.cascades.length} cascade(s).`,
        analysis: { ...a, impacted: a.impacted.slice(0, 10) },
        hotspots: rankHotspots(graph, { limit: 3 }),
      };
    },

    async dependencyExtraction({ issueKey }) {
      const key = clean(issueKey);
      if (!KEY_RE.test(key)) throw new Error(`"${issueKey}" is not a valid work item key.`);
      const n = normalizeIssue(await jira.getIssue(key));
      const edges = extractDependencies({ key, links: n.links, text: n.text });
      if (twg) edges.push(...(await twg.relatedIssues(key, n.ari)));
      await ingestIssue(store, await jira.getIssue(key));
      return {
        summary: `${edges.length} dependency edge(s) found for ${key}.`,
        upstream: edges.filter((e) => e.to === key).map((e) => ({ item: e.from, type: e.type, source: e.source })),
        downstream: edges.filter((e) => e.from === key).map((e) => ({ item: e.to, type: e.type, source: e.source })),
      };
    },

    async mitigationPlan({ issueKey }) {
      const { key, graph } = await graphFor(issueKey);
      const a = analyzeImpact(graph, key);
      const plan = generateMitigationPlan(graph, a);
      return { summary: `${plan.steps.length} mitigation step(s) for ${key} (${plan.level}, ${plan.score}/100).`, plan };
    },
  };
}
