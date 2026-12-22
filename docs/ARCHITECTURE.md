# Architecture

```mermaid
flowchart LR
  J[Jira events] --> T[Forge trigger<br/>on-event]
  C[Confluence events] --> T
  T -->|push messages| Q[(Async Events queue<br/>contextguard-ingest)]
  Q --> W[Consumer<br/>ingest-consumer]
  W -->|fetch| JA[Jira / Confluence REST]
  W -->|idempotent upsert| S[(Forge Storage<br/>node:* edge:* own:* dlq:*)]
  S --> R[Risk engine<br/>weighted traversal]
  TG[Teamwork Graph<br/>requestTeamworkGraph] -.optional.-> X
  R --> A1[Rovo action: Impact Analysis]
  X[Dependency Extraction] --> S
  R --> A3[Rovo action: Mitigation Plan]
  A1 & X & A3 --> AG[Rovo agent ContextGuard]
  R --> UI[Jira global page<br/>UI Kit]
```

## Design decisions
- **Triggers do no I/O.** They map events to tiny messages (`issue`, `issue-deleted`, `page`) and push to the queue; the consumer fetches fresh data, so bursts and Jira latency never time out a trigger, and replays are safe.
- **Idempotent writes.** Each issue owns its edges (`own:KEY` lists them); re-ingestion replaces them, so removed links disappear. Unknown endpoints become `stub` nodes until ingested.
- **Failure handling.** Consumer errors are recorded under `dlq:*` and re-thrown so Forge can retry.
- **Pure core.** `src/engine` has no Forge imports, so the exact same code runs in unit tests and in the public browser demo.
- **Storage keys** follow Forge KVS rules: `node:PAY-1`, `edge:PAY-1.PAY-2.blocks`.
