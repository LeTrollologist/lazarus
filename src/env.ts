import {existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';

/**
 * Minimal `.env` loader. Real environment variables always win, so Docker or
 * shell values are never overwritten by a local file.
 *
 * Supported: comments, blank lines, `export KEY=value`, single/double quotes.
 */
export function loadEnvFile(dir: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const file = join(dir, '.env');
  if (!existsSync(file)) return false;

  const content = readFileSync(file, 'utf8');

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;

    const [, key, rawValue] = match;
    let value = rawValue.trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (env[key] === undefined) env[key] = value;
  }

  return true;
}
