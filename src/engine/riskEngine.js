// ContextGuard risk engine — pure, dependency-free, deterministic.
// Edge semantics: { from, to, type } means "`from` must be resolved before `to` can proceed",
// i.e. risk on `from` propagates DOWNSTREAM to `to`.

export const EDGE_WEIGHTS = Object.freeze({
  blocks: 1.0,
  depends_on: 0.85, // normalised so that the prerequisite is `from`
  parent_of: 0.55, // epic/parent -> child scope risk
  documents: 0.4, // Confluence page -> work item it specifies
  relates: 0.3,
});

const PRIORITY = { highest: 1, critical: 1, high: 0.8, medium: 0.55, low: 0.3, lowest: 0.15 };
const DONE = new Set(['done', 'closed', 'resolved', 'released', 'complete', 'completed']);
const BLOCKED = new Set(['blocked', 'on hold', 'impediment']);
const DECAY = 0.9;

export function isDone(node) {
  return DONE.has(String(node?.status || '').toLowerCase());
}
export function isBlocked(node) {
  return BLOCKED.has(String(node?.status || '').toLowerCase());
}

/** Intrinsic risk of a single node in [0,1]. Finished work carries no risk. */
export function intrinsicRisk(node, now = Date.now()) {
  if (!node || isDone(node)) return 0;
  let r = PRIORITY[String(node.priority || 'medium').toLowerCase()] ?? 0.55;
  if (isBlocked(node)) r = Math.min(1, r + 0.25);
  if (node.dueDate) {
    const days = (new Date(node.dueDate).getTime() - now) / 86400000;
    if (days < 0) r = Math.min(1, r + 0.3);
    else if (days < 3) r = Math.min(1, r + 0.15);
  }
  if (!node.assignee) r = Math.min(1, r + 0.1);
  return Math.round(r * 1000) / 1000;
}

export function buildGraph(nodes = [], edges = []) {
  const g = { nodes: new Map(), out: new Map(), inn: new Map(), edges: [] };
  for (const n of nodes) {
    g.nodes.set(n.id, n);
    g.out.set(n.id, []);
    g.inn.set(n.id, []);
  }
  const seen = new Set();
  for (const e of edges) {
    if (!g.nodes.has(e.from) || !g.nodes.has(e.to) || e.from === e.to) continue;
    const k = `${e.from}>${e.to}>${e.type}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const w = e.weight ?? EDGE_WEIGHTS[e.type] ?? EDGE_WEIGHTS.relates;
    const edge = { from: e.from, to: e.to, type: e.type, weight: w };
    g.edges.push(edge);
    g.out.get(e.from).push(edge);
    g.inn.get(e.to).push(edge);
  }
  return g;
}

export function riskLevel(score) {
  if (score >= 75) return 'CRITICAL';
  if (score >= 50) return 'HIGH';
  if (score >= 25) return 'MEDIUM';
  return 'LOW';
}

/**
 * Weighted dependency traversal (max-product best-first, a Dijkstra variant).
 * Propagated risk reaching node v = intrinsic(source) * prod(edge weights) * DECAY^depth.
 * Returns the strongest path to every reachable downstream node.
 */
export function propagate(graph, sourceId, { now = Date.now(), maxDepth = 8, minSignal = 0.02 } = {}) {
  const src = graph.nodes.get(sourceId);
  if (!src) throw new Error(`Unknown node: ${sourceId}`);
  const base = Math.max(intrinsicRisk(src, now), 0);
  const best = new Map([[sourceId, { signal: base, depth: 0, path: [sourceId] }]]);
  const frontier = [sourceId];
  while (frontier.length) {
    // pick highest signal (small graphs: linear scan keeps code simple & deterministic)
    frontier.sort((a, b) => best.get(b).signal - best.get(a).signal || (a < b ? -1 : 1));
    const u = frontier.shift();
    const cu = best.get(u);
    if (cu.depth >= maxDepth) continue;
    for (const e of graph.out.get(u)) {
      const target = graph.nodes.get(e.to);
      if (isDone(target)) continue; // finished work cannot be impacted
      const signal = cu.signal * e.weight * DECAY;
      if (signal < minSignal) continue;
      const prev = best.get(e.to);
      if (!prev || signal > prev.signal + 1e-12) {
        best.set(e.to, { signal, depth: cu.depth + 1, path: [...cu.path, e.to], via: e.type });
        if (!frontier.includes(e.to)) frontier.push(e.to);
      }
    }
  }
  return best;
}

export function analyzeImpact(graph, sourceId, opts = {}) {
  const now = opts.now ?? Date.now();
  const best = propagate(graph, sourceId, { ...opts, now });
  const impacted = [];
  for (const [id, c] of best) {
    if (id === sourceId) continue;
    const n = graph.nodes.get(id);
    // downstream exposure grows with the target's own intrinsic risk (a late, high-priority target is hit harder)
    const exposure = Math.min(1, c.signal * (0.6 + 0.4 * intrinsicRisk(n, now)));
    impacted.push({
      id,
      title: n.title,
      status: n.status,
      depth: c.depth,
      score: Math.round(exposure * 100),
      via: c.via,
      path: c.path,
    });
  }
  impacted.sort((a, b) => b.score - a.score || a.depth - b.depth || (a.id < b.id ? -1 : 1));
  const src = graph.nodes.get(sourceId);
  const srcRisk = intrinsicRisk(src, now);
  // aggregate: source intrinsic + saturating sum of downstream exposure (1 - prod(1 - e))
  const survive = impacted.reduce((p, i) => p * (1 - i.score / 100), 1);
  const aggregate = Math.round(Math.min(1, srcRisk * 0.5 + (1 - survive) * 0.5 + (impacted.length ? 0 : 0)) * 100);
  const score = Math.max(aggregate, Math.round(srcRisk * 60));
  return {
    source: { id: sourceId, title: src.title, status: src.status, intrinsic: Math.round(srcRisk * 100) },
    score,
    level: riskLevel(score),
    impactedCount: impacted.length,
    impacted,
    criticalPaths: criticalPaths(graph, sourceId, { ...opts, now }),
    cascades: detectCascades(graph).filter((c) => c.chain.includes(sourceId)),
  };
}

/** Top-k strongest downstream paths ending at leaf nodes (or at the deepest reachable node). */
export function criticalPaths(graph, sourceId, { k = 3, now = Date.now(), ...opts } = {}) {
  const best = propagate(graph, sourceId, { ...opts, now });
  const paths = [];
  for (const [id, c] of best) {
    if (id === sourceId) continue;
    const hasLaterBest = [...best.values()].some((o) => o.path.length > c.path.length && o.path.slice(0, c.path.length).join() === c.path.join());
    if (hasLaterBest) continue; // only maximal paths
    paths.push({ nodes: c.path, signal: Math.round(c.signal * 100), length: c.path.length - 1 });
  }
  paths.sort((a, b) => b.signal - a.signal || b.length - a.length || (a.nodes.join() < b.nodes.join() ? -1 : 1));
  return paths.slice(0, k);
}

/** Detects dependency cycles (deadlocks) with iterative DFS colouring. */
export function findCycles(graph) {
  const color = new Map();
  const cycles = [];
  const stack = [];
  const visit = (u) => {
    color.set(u, 1);
    stack.push(u);
    for (const e of graph.out.get(u)) {
      if (e.type === 'relates' || e.type === 'documents') continue;
      const c = color.get(e.to) || 0;
      if (c === 0) visit(e.to);
      else if (c === 1) cycles.push([...stack.slice(stack.indexOf(e.to)), e.to]);
    }
    stack.pop();
    color.set(u, 2);
  };
  for (const id of [...graph.nodes.keys()].sort()) if (!color.get(id)) visit(id);
  return cycles;
}

/**
 * Cascading blockage: an unfinished node is blocked either explicitly (status) or because an unfinished
 * prerequisite (blocks / depends_on edge) is itself blocked. Returns maximal chains rooted at a root blocker.
 */
export function detectCascades(graph) {
  const hard = (e) => e.type === 'blocks' || e.type === 'depends_on';
  const roots = [...graph.nodes.values()].filter((n) => isBlocked(n) && !isDone(n));
  const chains = [];
  for (const root of roots) {
    const reached = new Map([[root.id, [root.id]]]);
    const q = [root.id];
    while (q.length) {
      const u = q.shift();
      for (const e of graph.out.get(u)) {
        if (!hard(e) || reached.has(e.to) || isDone(graph.nodes.get(e.to))) continue;
        reached.set(e.to, [...reached.get(u), e.to]);
        q.push(e.to);
      }
    }
    if (reached.size > 1) {
      const longest = [...reached.values()].sort((a, b) => b.length - a.length)[0];
      chains.push({ root: root.id, blockedCount: reached.size - 1, chain: longest, affected: [...reached.keys()].slice(1) });
    }
  }
  return chains.sort((a, b) => b.blockedCount - a.blockedCount || (a.root < b.root ? -1 : 1));
}

/** Whole-portfolio ranking: which nodes, if they slip, hurt most. */
export function rankHotspots(graph, { limit = 5, now = Date.now() } = {}) {
  return [...graph.nodes.keys()]
    .filter((id) => !isDone(graph.nodes.get(id)))
    .map((id) => {
      const a = analyzeImpact(graph, id, { now });
      return { id, title: a.source.title, score: a.score, level: a.level, impactedCount: a.impactedCount };
    })
    .sort((a, b) => b.score - a.score || b.impactedCount - a.impactedCount || (a.id < b.id ? -1 : 1))
    .slice(0, limit);
}
