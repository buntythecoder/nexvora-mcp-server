import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';

// --- module mocks (hoisted before imports) ---
vi.mock('../src/lib/config.js', () => ({
  readConfig: vi.fn(),
  getApiUrl: vi.fn(() => 'http://localhost:8080/api'),
}));

vi.mock('../src/lib/poll.js', () => ({
  pollUntilDone: vi.fn(),
}));

import * as pollMod from '../src/lib/poll.js';
import {
  handleSubmitTask,
  handleCheckTaskStatus,
  handleGetWalletBalance,
  requireJwt,
} from '../src/tools.js';

const MOCK_JWT = 'test.jwt.token';
const API_BASE = 'http://localhost:8080/api';
const TASK_ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

function mockFetchOk(body) {
  return vi.fn().mockResolvedValue({
    ok: true,
    headers: { get: () => 'application/json' },
    json: async () => body,
  });
}

function mockFetchError(status, message) {
  return vi.fn().mockResolvedValue({
    ok: false,
    status,
    headers: { get: () => 'application/json' },
    json: async () => ({ message }),
  });
}

// ---------------------------------------------------------------------------
// requireJwt
// ---------------------------------------------------------------------------
describe('requireJwt', () => {
  it('throws error code -32001 when config is null', () => {
    expect(() => requireJwt(null)).toThrow('Not authenticated');
  });

  it('throws error code -32001 when jwt field is absent', () => {
    expect(() => requireJwt({})).toThrow('Not authenticated');
  });

  it('returns the jwt string when present', () => {
    expect(requireJwt({ jwt: MOCK_JWT })).toBe(MOCK_JWT);
  });
});

// ---------------------------------------------------------------------------
// get_wallet_balance
// ---------------------------------------------------------------------------
describe('handleGetWalletBalance', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('calls GET /users/me/wallet with Authorization header and returns balance', async () => {
    const mockFetch = mockFetchOk({ coinBalance: 250, lockedCoins: 0 });
    vi.stubGlobal('fetch', mockFetch);

    const result = await handleGetWalletBalance(MOCK_JWT);

    expect(mockFetch).toHaveBeenCalledWith(
      `${API_BASE}/users/me/wallet`,
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${MOCK_JWT}` }),
      }),
    );
    expect(result.isError).toBeFalsy();
    const payload = JSON.parse(result.content[0].text);
    expect(payload).toEqual({ balance: 250, currency: 'COINS' });
  });

  it('throws when the API returns a non-2xx status', async () => {
    vi.stubGlobal('fetch', mockFetchError(401, 'Unauthorized'));
    await expect(handleGetWalletBalance(MOCK_JWT)).rejects.toThrow('Unauthorized');
  });
});

// ---------------------------------------------------------------------------
// check_task_status
// ---------------------------------------------------------------------------
describe('handleCheckTaskStatus', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('calls GET /tasks/{id} with Authorization header', async () => {
    const mockFetch = mockFetchOk({ status: 'COMPLETED', costCoins: 10, result: 'Done!' });
    vi.stubGlobal('fetch', mockFetch);

    await handleCheckTaskStatus({ taskId: TASK_ID }, MOCK_JWT);

    expect(mockFetch).toHaveBeenCalledWith(
      `${API_BASE}/tasks/${TASK_ID}`,
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${MOCK_JWT}` }),
      }),
    );
  });

  it('returns status, costCoins, and result on COMPLETED task', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchOk({ status: 'COMPLETED', costCoins: 10, result: 'Done!' }),
    );

    const result = await handleCheckTaskStatus({ taskId: TASK_ID }, MOCK_JWT);

    const payload = JSON.parse(result.content[0].text);
    expect(payload.status).toBe('COMPLETED');
    expect(payload.costCoins).toBe(10);
    expect(payload.result).toBe('Done!');
  });

  it('returns status without result for a QUEUED task', async () => {
    vi.stubGlobal('fetch', mockFetchOk({ status: 'QUEUED', costCoins: 5 }));

    const result = await handleCheckTaskStatus({ taskId: TASK_ID }, MOCK_JWT);

    const payload = JSON.parse(result.content[0].text);
    expect(payload.status).toBe('QUEUED');
    expect(payload.result).toBeUndefined();
  });

  it('falls back to feeCoins when costCoins is absent', async () => {
    vi.stubGlobal('fetch', mockFetchOk({ status: 'PROCESSING', feeCoins: 7 }));

    const result = await handleCheckTaskStatus({ taskId: TASK_ID }, MOCK_JWT);

    const payload = JSON.parse(result.content[0].text);
    expect(payload.costCoins).toBe(7);
  });

  it('throws when taskId is empty', async () => {
    await expect(handleCheckTaskStatus({ taskId: '' }, MOCK_JWT)).rejects.toThrow();
  });
});

// ---------------------------------------------------------------------------
// submit_task
// ---------------------------------------------------------------------------
describe('handleSubmitTask', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('POSTs to /tasks with Authorization header and returns result on COMPLETED', async () => {
    const mockFetch = mockFetchOk({
      taskId: TASK_ID,
      status: 'QUEUED',
      costCoins: 5,
    });
    vi.stubGlobal('fetch', mockFetch);
    pollMod.pollUntilDone.mockResolvedValueOnce({ status: 'COMPLETED', result: 'Task output' });

    const result = await handleSubmitTask({ prompt: 'Do something' }, MOCK_JWT, null);

    expect(mockFetch).toHaveBeenCalledWith(
      `${API_BASE}/tasks`,
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: `Bearer ${MOCK_JWT}` }),
      }),
    );
    expect(result.isError).toBeFalsy();
    expect(result.content[0].text).toBe('Task output');
  });

  it('maps model alias to enum value in request body', async () => {
    const mockFetch = mockFetchOk({ taskId: TASK_ID, status: 'QUEUED', costCoins: 5 });
    vi.stubGlobal('fetch', mockFetch);
    pollMod.pollUntilDone.mockResolvedValueOnce({ status: 'COMPLETED', result: '' });

    await handleSubmitTask({ prompt: 'Hello', model: 'claude-sonnet' }, MOCK_JWT, null);

    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.modelPreference).toBe('CLAUDE_SONNET');
  });

  it('returns isError when task FAILED with failureReason', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchOk({ taskId: TASK_ID, status: 'QUEUED', costCoins: 5 }),
    );
    pollMod.pollUntilDone.mockResolvedValueOnce({
      status: 'FAILED',
      failureReason: 'Agent crashed',
    });

    const result = await handleSubmitTask({ prompt: 'Do something' }, MOCK_JWT, null);

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain('FAILED');
    expect(result.content[0].text).toContain('Agent crashed');
  });

  it('calls onProgress callback during polling', async () => {
    vi.stubGlobal(
      'fetch',
      mockFetchOk({ taskId: TASK_ID, status: 'QUEUED', costCoins: 5 }),
    );
    const progressCalls = [];
    pollMod.pollUntilDone.mockImplementationOnce(async (jwt, taskId, onTick) => {
      await onTick('PROCESSING');
      return { status: 'COMPLETED', result: 'Done' };
    });

    await handleSubmitTask(
      { prompt: 'Run' },
      MOCK_JWT,
      (id, status) => { progressCalls.push({ id, status }); },
    );

    expect(progressCalls).toHaveLength(1);
    expect(progressCalls[0].status).toBe('PROCESSING');
  });

  it('throws ZodError when prompt is missing', async () => {
    await expect(handleSubmitTask({}, MOCK_JWT, null)).rejects.toThrow();
  });

  it('throws ZodError when prompt is empty string', async () => {
    await expect(handleSubmitTask({ prompt: '' }, MOCK_JWT, null)).rejects.toThrow();
  });
});
