// Deterministic mitigation planner: turns an analysis into ordered, justified actions.
import { findCycles } from './riskEngine.js';

export function generateMitigationPlan(graph, analysis) {
  const steps = [];
  const push = (priority, action, why, owner = 'Delivery lead') => steps.push({ priority, action, why, owner });
  const src = analysis.source;

  if (analysis.cascades.length) {
    const c = analysis.cascades[0];
    push('P0', `Unblock ${c.root} first — it is the root of a ${c.blockedCount}-item cascade (${c.chain.join(' → ')}).`,
      'Resolving the root blocker releases every downstream item at once.', 'Owner of ' + c.root);
  }
  const cycles = findCycles(graph).filter((cy) => cy.includes(src.id));
  if (cycles.length) {
    push('P0', `Break the dependency cycle ${cycles[0].join(' → ')} by splitting one item or removing a link.`,
      'A cycle means none of the items can ever start.');
  }
  const top = analysis.impacted.filter((i) => i.score >= 50).slice(0, 3);
  for (const t of top) {
    push('P1', `Notify the owner of ${t.id} ("${t.title}") and agree a fallback date.`,
      `Estimated exposure ${t.score}/100 via ${t.path.join(' → ')}.`);
  }
  if (analysis.criticalPaths[0]?.length >= 3) {
    push('P1', `Add a checkpoint at the middle of the critical path ${analysis.criticalPaths[0].nodes.join(' → ')}.`,
      'Long chains hide slippage until the last link.');
  }
  if (src.intrinsic >= 70) {
    push('P2', `De-risk ${src.id}: add a second assignee or reduce scope.`, `Intrinsic risk is ${src.intrinsic}/100 (priority, due date, ownership).`);
  }
  if (!steps.length) push('P3', `Monitor ${src.id}; no action required.`, `Overall score ${analysis.score}/100 (${analysis.level}).`);
  return { target: src.id, level: analysis.level, score: analysis.score, steps };
}
