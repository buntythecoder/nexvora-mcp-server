import { getTask } from './api.js';

const TERMINAL_STATUSES = new Set(['COMPLETED', 'FAILED']);
const POLL_INTERVAL_MS = 5_000;
const TIMEOUT_MS = 10 * 60 * 1_000;

export async function pollUntilDone(jwt, taskId, onTick) {
  const deadline = Date.now() + TIMEOUT_MS;

  while (Date.now() < deadline) {
    const task = await getTask(jwt, taskId);
    if (onTick) await onTick(task.status);
    if (TERMINAL_STATUSES.has(task.status)) return task;
    await sleep(POLL_INTERVAL_MS);
  }

  const err = new Error('Timeout: task did not complete within 10 minutes');
  err.timeout = true;
  throw err;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
