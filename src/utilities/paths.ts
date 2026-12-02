import {existsSync, readFileSync} from 'fs';
import {dirname, join} from 'path';

interface PackageManifest {
  name?: string;
  version?: string;
  description?: string;
}

let cachedRoot: string | null = null;
let cachedManifest: PackageManifest | null = null;

/**
 * Finds the project root by walking up from this file until a `package.json`
 * with a `name` field is found. This works both from `src/` (tsx, dev) and
 * from `build/src/` (compiled, production) without hard-coded `../..` counts.
 */
export function packageRoot(startDir: string = __dirname): string {
  if (cachedRoot) return cachedRoot;

  let dir = startDir;
  for (let depth = 0; depth < 8; depth++) {
    const candidate = join(dir, 'package.json');
    if (existsSync(candidate)) {
      try {
        const parsed = JSON.parse(readFileSync(candidate, 'utf8')) as PackageManifest;
        if (parsed.name) {
          cachedRoot = dir;
          cachedManifest = parsed;
          return dir;
        }
      } catch {
        // Keep walking; a broken package.json is not our root.
      }
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  cachedRoot = process.cwd();
  return cachedRoot;
}

export function packageManifest(): PackageManifest {
  packageRoot();
  return cachedManifest ?? {};
}

/** Absolute path to the static dashboard. */
export function publicDir(): string {
  return join(packageRoot(), 'public');
}

/** Absolute path to the project root (used for docs and tests). */
export function projectRoot(): string {
  return packageRoot();
}
