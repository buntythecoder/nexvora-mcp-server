import { readFileSync } from 'fs';
import { homedir } from 'os';
import { join } from 'path';

const CONFIG_PATH = join(homedir(), '.agentverse', 'config.json');

export function readConfig() {
  try {
    const raw = readFileSync(CONFIG_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function getApiUrl() {
  return process.env.NEXVORA_API_URL || 'http://localhost:8080/api';
}
