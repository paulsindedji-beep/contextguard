// Producer (trigger) + consumer (queue worker) for the dedicated Forge Async Events queue.
import { ingestIssue, ingestPage, removeIssue } from './processor.js';

export const QUEUE_KEY = 'contextguard-ingest';

/** Maps a raw Jira/Confluence product event to lightweight queue messages. Triggers stay fast; the consumer does the I/O. */
export function eventToMessages(event) {
  const t = event?.eventType || '';
  if (t === 'avi:jira:deleted:issue') return [{ kind: 'issue-deleted', key: event.issue?.key }];
  if (t.startsWith('avi:jira:') && t.endsWith(':issue') && event.issue?.key) return [{ kind: 'issue', key: event.issue.key }];
  if (t.includes(':issuelink')) {
    const l = event.issueLink || {};
    const keys = [l.sourceIssueKey, l.destinationIssueKey].filter(Boolean);
    return keys.map((key) => ({ kind: 'issue', key }));
  }
  if (t.startsWith('avi:confluence:') && event.page?.id) return [{ kind: 'page', pageId: String(event.page.id) }];
  return [];
}

export async function produce(queue, event) {
  const msgs = eventToMessages(event).filter((m) => m.key || m.pageId);
  if (!msgs.length) return 0;
  await queue.push(msgs); // Queue.push accepts an array (max 50 per call)
  return msgs.length;
}

/** Consumer. `deps` = { store, jira: {getIssue}, confluence: {getPage} }. Failures go to a dead-letter record and are re-thrown for Forge retry. */
export async function consume(message, deps) {
  const body = message?.body ?? message;
  const { store } = deps;
  try {
    let res;
    if (body.kind === 'issue') res = await ingestIssue(store, await deps.jira.getIssue(body.key));
    else if (body.kind === 'issue-deleted') res = (await removeIssue(store, body.key), { key: body.key, deleted: true });
    else if (body.kind === 'page') res = await ingestPage(store, await deps.confluence.getPage(body.pageId));
    else throw new Error(`Unknown message kind: ${body.kind}`);
    await store.set('meta:lastIngest', { at: new Date().toISOString(), ...res });
    return res;
  } catch (err) {
    const id = `dlq:${Date.now()}.${body?.key || body?.pageId || 'x'}`;
    await store.set(id, { body, error: String(err?.message || err) });
    throw err;
  }
}
