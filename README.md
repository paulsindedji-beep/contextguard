# ContextGuard

**Know what a delay will break — before it does.**
An [Atlassian Forge](https://developer.atlassian.com/platform/forge/) app (Codegeist 2026) that turns Jira links and Confluence mentions into a weighted dependency graph, scores cascading delivery risk, and exposes it through a **Rovo agent** with three actions. It can enrich the graph through the **Teamwork Graph** API.

Live engine demo (same code, runs in the browser): https://cercleentrepreneurs.com/contextguard/

## Features
| | |
|---|---|
| **Impact Analysis** (Rovo action) | 0–100 risk score, level, most-exposed items, critical paths, cascading blockages |
| **Dependency Extraction** (Rovo action) | Upstream/downstream edges from issue links, description text (“blocked by ABC-1”), Confluence mentions and Teamwork Graph |
| **Mitigation Plan Generation** (Rovo action) | Prioritised P0–P3 steps: unblock cascade roots, break cycles, notify owners, add checkpoints |
| Async ingestion | Product triggers enqueue; a dedicated **Forge Async Events** consumer fetches, normalises and upserts into **Forge Storage** (idempotent, dead-lettered on failure) |
| Jira global page (UI Kit) | Hotspots table, cascades, cycles, per-item analysis + plan, demo-data loader, project sync |

## How the score works
Edge `A → B` means “A must be resolved before B”. Risk from a source node propagates downstream with a best-first, max-product traversal:

```
signal(v) = intrinsic(source) × ∏ edgeWeight × 0.9^depth
edge weights: blocks 1.0 · depends_on 0.85 · parent_of 0.55 · documents 0.4 · relates 0.3
intrinsic   = priority (+ blocked, overdue/imminent due date, missing assignee), capped at 1; Done = 0
```
Finished work is never impacted; cycles terminate (strongest-path relaxation) and are reported separately; a **cascade** is the set of unfinished items transitively held up through `blocks`/`depends_on` edges by an explicitly Blocked root.
See `src/engine/riskEngine.js` (pure, dependency-free).

## Layout
```
manifest.yml            modules: globalPage, trigger, consumer, rovo:agent, 3× action, functions
src/engine/             riskEngine.js · mitigation.js · extract.js   (pure logic)
src/ingest/             processor.js (idempotent upserts) · queue.js (producer + consumer)
src/storage/store.js    Forge Storage (@forge/kvs) adapter + in-memory store for tests
src/teamwork/graph.js   Teamwork Graph enrichment (requestTeamworkGraph)
src/rovo/actions.js     the 3 Rovo actions
src/index.js            Forge entry points · src/resolver.js (UI backend) · src/frontend/index.jsx
resource/agent/         Rovo agent prompt
test/                   21 unit tests (node:test)
```

## Develop
Requires **Node 22+** for the Forge CLI (`@forge/cli` 16).
```bash
npm install
npm test          # 21 tests: engine, queue/consumer, Rovo actions, manifest wiring
npx forge lint    # needs forge login + forge register
```
Installation and deployment: [docs/INSTALL.md](docs/INSTALL.md). Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Known limitations (honest status)
- Teamwork Graph enrichment is optional and only active when a saved Cypher query key is set in `CG_TWG_QUERY_KEY`; the Teamwork Graph API is in Preview and calls run as the user. Without it, the graph is built from Jira links, text and Confluence.
- Storage scans use prefix queries — fine for team/project scale; shard by project for very large sites.
- Risk weights are heuristic defaults, not learned from your history.

MIT licensed.
