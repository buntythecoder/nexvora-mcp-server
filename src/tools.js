import { existsSync, readFileSync } from 'fs';
import { McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { submitTask as apiSubmitTask, getTask, getWallet, uploadContext } from './lib/api.js';
import { pollUntilDone } from './lib/poll.js';

const NOT_AUTH_CODE = -32001;
const NOT_AUTH_MSG = 'Not authenticated. Run: nexvora login';

const MODEL_MAP = {
  'gemini-flash': 'GEMINI_FLASH',
  'gemini-pro': 'GEMINI_PRO',
  'claude-haiku': 'CLAUDE_HAIKU',
  'claude-sonnet': 'CLAUDE_SONNET',
  'claude-opus': 'CLAUDE_OPUS',
  'gpt-4o': 'GPT4O',
  'gpt-4o-mini': 'GPT4O_MINI',
};

const SubmitTaskInput = z.object({
  prompt: z.string().min(1, 'prompt must not be empty'),
  model: z.string().optional(),
  context_file: z.string().optional(),
});

const CheckTaskInput = z.object({
  taskId: z.string().min(1, 'taskId is required'),
});

export const TOOL_DEFINITIONS = [
  {
    name: 'submit_task',
    description:
      'Submit a task to an AI agent on NexVora AgentVerse. ' +
      'Polls until the task completes and returns the result.',
    inputSchema: {
      type: 'object',
      properties: {
        prompt: { type: 'string', description: 'The task prompt to submit to the agent' },
        model: {
          type: 'string',
          description: 'Optional model preference (e.g. claude-sonnet, gpt-4o, gemini-flash)',
        },
        context_file: {
          type: 'string',
          description: 'Absolute path to a context file to upload with the task',
        },
      },
      required: ['prompt'],
    },
  },
  {
    name: 'check_task_status',
    description: 'Check the current status of a NexVora task by its ID.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string', description: 'The task UUID to look up' },
      },
      required: ['taskId'],
    },
  },
  {
    name: 'get_wallet_balance',
    description: 'Get the current coin balance for the authenticated NexVora user.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

export function requireJwt(config) {
  if (!config?.jwt) throw new McpError(NOT_AUTH_CODE, NOT_AUTH_MSG);
  return config.jwt;
}

export async function handleSubmitTask(rawArgs, jwt, onProgress) {
  const { prompt, model, context_file } = SubmitTaskInput.parse(rawArgs);

  const modelPreference = model
    ? (MODEL_MAP[model.toLowerCase()] ?? model.toUpperCase())
    : undefined;

  const task = await apiSubmitTask(jwt, prompt, modelPreference, undefined);

  if (context_file) {
    if (!existsSync(context_file)) {
      return {
        content: [{ type: 'text', text: `Context file not found: ${context_file}` }],
        isError: true,
      };
    }
    const contextText = readFileSync(context_file, 'utf8');
    await uploadContext(jwt, task.taskId, contextText);
  }

  const done = await pollUntilDone(jwt, task.taskId, async (status) => {
    if (onProgress) await onProgress(task.taskId, status);
  });

  if (done.status === 'COMPLETED') {
    return { content: [{ type: 'text', text: done.result || '(no result)' }] };
  }

  const reason = done.failureReason ? ` Reason: ${done.failureReason}` : '';
  return {
    content: [{ type: 'text', text: `Task ${done.status}.${reason}` }],
    isError: true,
  };
}

export async function handleCheckTaskStatus(rawArgs, jwt) {
  const { taskId } = CheckTaskInput.parse(rawArgs);
  const task = await getTask(jwt, taskId);
  const payload = {
    status: task.status,
    costCoins: task.costCoins ?? task.feeCoins ?? 0,
  };
  if (task.result) payload.result = task.result;
  return { content: [{ type: 'text', text: JSON.stringify(payload) }] };
}

export async function handleGetWalletBalance(jwt) {
  const wallet = await getWallet(jwt);
  return {
    content: [{
      type: 'text',
      text: JSON.stringify({ balance: wallet.coinBalance, currency: 'COINS' }),
    }],
  };
}
