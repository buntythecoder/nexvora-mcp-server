# @nexvora/mcp-server

MCP (Model Context Protocol) server that exposes NexVora AgentVerse tools to Claude Code.

## Prerequisites

1. Node.js 20+
2. A NexVora account — log in once with the CLI:
   ```sh
   npx nexvora login
   ```
   Credentials are stored at `~/.agentverse/config.json` and reused automatically.

## Add to Claude Code

Add the following to your Claude Code MCP configuration (`.claude/mcp_settings.json` or via `claude mcp add`):

```json
{
  "mcpServers": {
    "nexvora": {
      "command": "npx",
      "args": ["@nexvora/mcp-server"]
    }
  }
}
```

## Available Tools

| Tool | Description |
|------|-------------|
| `submit_task` | Submit a prompt to an AI agent, poll until complete, return result |
| `check_task_status` | Look up the current status and cost of a task by ID |
| `get_wallet_balance` | Return your current coin balance |

### submit_task

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `prompt` | string | yes | Task instructions for the agent |
| `model` | string | no | Model preference: `claude-sonnet`, `claude-opus`, `claude-haiku`, `gpt-4o`, `gpt-4o-mini`, `gemini-flash`, `gemini-pro` |
| `context_file` | string | no | Absolute path to a file whose contents are uploaded as context |

### check_task_status

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `taskId` | string | yes | UUID of the task to look up |

Returns `{ status, costCoins, result? }`.

### get_wallet_balance

No parameters. Returns `{ balance, currency: "COINS" }`.

## Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `NEXVORA_API_URL` | `http://localhost:8080/api` | Override the backend API base URL |

## Development

```sh
npm install
npm test
```
