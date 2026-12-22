// Forge function entry points referenced from manifest.yml.
import { Queue } from '@forge/events';
import { QUEUE_KEY, produce, consume } from './ingest/queue.js';
import { createActions } from './rovo/actions.js';
import * as twg from './teamwork/graph.js';
import { jira, confluence, getStore } from './adapters.js';

/** Product-event trigger: fast fan-in to the dedicated queue. */
export async function onProductEvent(event) {
  const n = await produce(new Queue({ key: QUEUE_KEY }), event);
  console.log(`ContextGuard: queued ${n} message(s) for ${event?.eventType}`);
}

/** Async Events consumer. */
export async function onQueueMessage(message) {
  return consume(message, { store: await getStore(), jira, confluence });
}

const actions = async () => createActions({ store: await getStore(), jira, twg });
export const impactAnalysis = async (p) => (await actions()).impactAnalysis(p);
export const dependencyExtraction = async (p) => (await actions()).dependencyExtraction(p);
export const mitigationPlan = async (p) => (await actions()).mitigationPlan(p);
