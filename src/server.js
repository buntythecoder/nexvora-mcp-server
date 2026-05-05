import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ErrorCode,
} from '@modelcontextprotocol/sdk/types.js';
import { readConfig } from './lib/config.js';
import {
  TOOL_DEFINITIONS,
  handleSubmitTask,
  handleCheckTaskStatus,
  handleGetWalletBalance,
  requireJwt,
} from './tools.js';

export function createServer() {
  const server = new Server(
    { name: '@nexvora/mcp-server', version: '0.1.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOL_DEFINITIONS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args = {} } = request.params;
    const progressToken = request.params._meta?.progressToken;

    try {
      const config = readConfig();
      const jwt = requireJwt(config);

      if (name === 'submit_task') {
        return await handleSubmitTask(args, jwt, async (taskId, status) => {
          if (progressToken !== undefined) {
            await server.notification({
              method: 'notifications/progress',
              params: {
                progressToken,
                progress: 0,
                message: `Status: ${status} — task ${taskId}`,
              },
            });
          }
        });
      }

      if (name === 'check_task_status') {
        return await handleCheckTaskStatus(args, jwt);
      }

      if (name === 'get_wallet_balance') {
        return await handleGetWalletBalance(jwt);
      }

      throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
    } catch (err) {
      if (err instanceof McpError) throw err;
      if (err?.name === 'ZodError') {
        throw new McpError(
          ErrorCode.InvalidParams,
          err.errors?.[0]?.message ?? 'Invalid parameters',
        );
      }
      return { content: [{ type: 'text', text: err.message }], isError: true };
    }
  });

  return server;
}
