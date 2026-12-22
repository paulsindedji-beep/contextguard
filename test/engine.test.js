import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGraph, analyzeImpact, detectCascades, findCycles, criticalPaths, rankHotspots, intrinsicRisk, riskLevel } from '../src/engine/riskEngine.js';
import { generateMitigationPlan } from '../src/engine/mitigation.js';
import { DEMO_NODES, DEMO_EDGES } from '../src/demo-data.js';

const demo = () => buildGraph(DEMO_NODES, DEMO_EDGES);
const N = (id, o = {}) => ({ id, title: id, status: 'To Do', priority: 'Medium', assignee: 'x', ...o });

test('done work has zero intrinsic risk; blocked + overdue + unassigned raises it', () => {
  assert.equal(intrinsicRisk(N('A', { status: 'Done' })), 0);
  assert.ok(intrinsicRisk(N('A', { status: 'Blocked', priority: 'High', assignee: null, dueDate: '2000-01-01' })) === 1);
  assert.ok(intrinsicRisk(N('A', { priority: 'Low' })) < intrinsicRisk(N('A', { priority: 'Highest' })));
});

test('propagation decays with depth and follows the strongest path', () => {
  const g = buildGraph([N('A', { priority: 'Highest' }), N('B'), N('C'), N('D')], [
    { from: 'A', to: 'B', type: 'blocks' }, { from: 'B', to: 'C', type: 'blocks' },
    { from: 'A', to: 'C', type: 'relates' }, { from: 'C', to: 'D', type: 'blocks' },
  ]);
  const a = analyzeImpact(g, 'A');
  const c = a.impacted.find((i) => i.id === 'C');
  assert.deepEqual(c.path, ['A', 'B', 'C']); // 1.0*1.0 beats 0.3 direct relates
  const b = a.impacted.find((i) => i.id === 'B');
  assert.ok(b.score > c.score && c.score > a.impacted.find((i) => i.id === 'D').score);
});

test('done targets are never impacted', () => {
  const g = buildGraph([N('A', { priority: 'Highest' }), N('B', { status: 'Done' }), N('C')], [{ from: 'A', to: 'B', type: 'blocks' }, { from: 'B', to: 'C', type: 'blocks' }]);
  assert.equal(analyzeImpact(g, 'A').impactedCount, 0);
});

test('demo portfolio: PAY-101 is the top hotspot and critical', () => {
  const hs = rankHotspots(demo(), { limit: 3 });
  assert.equal(hs[0].id, 'PAY-101');
  const a = analyzeImpact(demo(), 'PAY-101');
  assert.ok(['CRITICAL', 'HIGH'].includes(a.level), a.level);
  assert.ok(a.impacted.some((i) => i.id === 'PAY-105'));
});

test('critical paths are maximal and sorted by signal', () => {
  const cp = criticalPaths(demo(), 'PAY-101', { k: 3 });
  assert.ok(cp.length >= 1);
  for (let i = 1; i < cp.length; i++) assert.ok(cp[i - 1].signal >= cp[i].signal);
  assert.equal(cp[0].nodes[0], 'PAY-101');
});

test('cascade detection finds the root blocker and its blocked chain', () => {
  const c = detectCascades(demo());
  assert.equal(c[0].root, 'PAY-101');
  assert.ok(c[0].blockedCount >= 4);
  assert.ok(c[0].affected.includes('PAY-105'));
});

test('cycle detection', () => {
  const g = buildGraph([N('A'), N('B'), N('C')], [{ from: 'A', to: 'B', type: 'blocks' }, { from: 'B', to: 'C', type: 'blocks' }, { from: 'C', to: 'A', type: 'blocks' }]);
  assert.equal(findCycles(g).length, 1);
  assert.equal(findCycles(demo()).length, 0);
});

test('propagation terminates on cycles', () => {
  const g = buildGraph([N('A', { priority: 'High' }), N('B')], [{ from: 'A', to: 'B', type: 'blocks' }, { from: 'B', to: 'A', type: 'blocks' }]);
  assert.equal(analyzeImpact(g, 'A').impactedCount, 1);
});

test('unknown node throws; levels map correctly', () => {
  assert.throws(() => analyzeImpact(demo(), 'NOPE-1'));
  assert.deepEqual([10, 30, 60, 90].map(riskLevel), ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
});

test('mitigation plan leads with the cascade root', () => {
  const g = demo();
  const plan = generateMitigationPlan(g, analyzeImpact(g, 'PAY-101'));
  assert.equal(plan.steps[0].priority, 'P0');
  assert.match(plan.steps[0].action, /PAY-101/);
  const calm = generateMitigationPlan(g, analyzeImpact(g, 'PAY-109'));
  assert.equal(calm.steps.at(-1).priority.startsWith('P'), true);
});
