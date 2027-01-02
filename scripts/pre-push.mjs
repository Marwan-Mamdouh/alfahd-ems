import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const WORKSPACE_TYPECHECK_MAP = [
  { prefix: 'apps/api/', pkg: '@alfahd/api' },
  { prefix: 'apps/web/', pkg: 'fahd-dashboard' },
];

export const TYPES_PREFIX = 'packages/types/';

export const ROOT_CONFIG_FILES = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.base.json',
]);

export const ZERO_OID = '0'.repeat(40);

/**
 * Parse git pre-push stdin lines: `<localRef> <localSha> <remoteRef> <remoteSha>`.
 * Ignores blank lines and ref deletions (`localSha === ZERO_OID`).
 * @param {string} text
 * @returns {Array<{ localRef: string, localSha: string, remoteRef: string, remoteSha: string }>}
 */
export function parsePrePushStdin(text) {
  const updates = [];
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length !== 4) continue;
    const [localRef, localSha, remoteRef, remoteSha] = parts;
    if (localSha === ZERO_OID) continue;
    updates.push({ localRef, localSha, remoteRef, remoteSha });
  }
  return updates;
}

/**
 * Return true if any non-blank pre-push stdin line does not have exactly 4 whitespace-separated tokens.
 * @param {string} text
 * @returns {boolean}
 */
export function hasMalformedPrePushLine(text) {
  for (const rawLine of String(text ?? '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.split(/\s+/).length !== 4) return true;
  }
  return false;
}

/**
 * Resolve git diff ranges for pre-push updates.
 * Uses `remoteSha..localSha` for existing remote refs; for new branches
 * (`remoteSha === ZERO_OID`), calls `resolveMergeBase(localSha)`.
 * Sets `fallbackAll: true` if any merge-base cannot be resolved.
 * @param {Array<{ localRef: string, localSha: string, remoteRef: string, remoteSha: string }>} updates
 * @param {{ resolveMergeBase: (localSha: string) => string | null | undefined }} options
 * @returns {{ ranges: Array<{ from: string, to: string }>, fallbackAll: boolean }}
 */
export function resolveDiffRanges(updates, { resolveMergeBase }) {
  const ranges = [];
  for (const update of updates) {
    if (update.remoteSha !== ZERO_OID) {
      ranges.push({ from: update.remoteSha, to: update.localSha });
      continue;
    }
    const base = resolveMergeBase(update.localSha);
    if (!base) {
      return { ranges: [], fallbackAll: true };
    }
    ranges.push({ from: base, to: update.localSha });
  }
  return { ranges, fallbackAll: false };
}

function normalizePath(entry) {
  return String(entry ?? '').trim().replaceAll('\\', '/').replace(/^\.\//, '');
}

/**
 * Classify changed repository paths into affected workspace packages and global triggers.
 * @param {string[]} files
 * @returns {{ packages: Set<string>, typesChanged: boolean, rootConfigChanged: boolean }}
 */
export function classifyChangedFiles(files) {
  const packages = new Set();
  let typesChanged = false;
  let rootConfigChanged = false;

  for (const rawFile of files) {
    const file = normalizePath(rawFile);
    if (!file) continue;

    if (file.startsWith(TYPES_PREFIX)) {
      typesChanged = true;
      continue;
    }

    if (ROOT_CONFIG_FILES.has(file)) {
      rootConfigChanged = true;
      continue;
    }

    for (const entry of WORKSPACE_TYPECHECK_MAP) {
      if (file.startsWith(entry.prefix)) {
        packages.add(entry.pkg);
        break;
      }
    }
  }

  return { packages, typesChanged, rootConfigChanged };
}

/**
 * Build the ordered list of pre-push commands (typecheck only, never tests).
 * @param {{ packages: Set<string>, typesChanged: boolean, rootConfigChanged: boolean, fallbackAll: boolean }} scope
 * @param {{ typesDistExists?: boolean }} [options]
 * @returns {Array<{ label: string, cmd: string, args: string[] }>}
 */
export function buildPrePushPlan(
  { packages, typesChanged, rootConfigChanged, fallbackAll },
  { typesDistExists = true } = {},
) {
  const runAll = fallbackAll || typesChanged || rootConfigChanged;
  const targetPackages = runAll
    ? WORKSPACE_TYPECHECK_MAP.map((entry) => entry.pkg)
    : WORKSPACE_TYPECHECK_MAP.map((entry) => entry.pkg).filter((pkg) => packages.has(pkg));

  if (targetPackages.length === 0) {
    return [];
  }

  /** @type {Array<{ label: string, cmd: string, args: string[] }>} */
  const steps = [];
  if (runAll || !typesDistExists) {
    steps.push({
      label: '@alfahd/types build',
      cmd: 'pnpm',
      args: ['--filter', '@alfahd/types', 'build'],
    });
  }

  for (const pkg of targetPackages) {
    steps.push({
      label: `${pkg} typecheck`,
      cmd: 'pnpm',
      args: ['--filter', pkg, 'typecheck'],
    });
  }

  return steps;
}

function defaultResolveMergeBase(localSha) {
  try {
    const output = execFileSync('git', ['merge-base', 'origin/master', localSha], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const base = output.trim();
    return base.length > 0 ? base : null;
  } catch {
    return null;
  }
}

function parseGitNameOnlyZ(output) {
  const text = Buffer.isBuffer(output) ? output.toString('utf8') : String(output ?? '');
  return text
    .split('\0')
    .map(normalizePath)
    .filter((entry) => entry.length > 0);
}

/**
 * Inspect pushed ref ranges from stdin and run scoped typechecks.
 */
export function main() {
  let stdin = '';
  try {
    stdin = readFileSync(0, 'utf8');
  } catch {
    stdin = '';
  }

  let scope = {
    packages: new Set(),
    typesChanged: false,
    rootConfigChanged: false,
    fallbackAll: stdin.trim().length === 0 || hasMalformedPrePushLine(stdin),
  };

  if (!scope.fallbackAll) {
    const updates = parsePrePushStdin(stdin);
    if (updates.length === 0) {
      console.log('[pre-push] Only ref deletions — skipping typecheck.');
      return;
    }

    const resolved = resolveDiffRanges(updates, { resolveMergeBase: defaultResolveMergeBase });
    if (resolved.fallbackAll) {
      scope.fallbackAll = true;
    } else {
      const changedFiles = [];
      for (const range of resolved.ranges) {
        try {
          const output = execFileSync('git', ['diff', '--name-only', '-z', `${range.from}..${range.to}`]);
          changedFiles.push(...parseGitNameOnlyZ(output));
        } catch {
          scope.fallbackAll = true;
          break;
        }
      }

      if (!scope.fallbackAll) {
        scope = { ...classifyChangedFiles(changedFiles), fallbackAll: false };
      }
    }
  }

  const typesDistExists = existsSync(resolve('packages/types/dist/index.d.ts'));
  const plan = buildPrePushPlan(scope, { typesDistExists });

  if (plan.length === 0) {
    console.log('[pre-push] No workspace changes — skipping typecheck.');
    return;
  }

  console.log(
    `[pre-push] Running ${plan.length} check(s): ${plan.map((step) => step.label).join(', ')}`,
  );

  for (const step of plan) {
    console.log(`\n[pre-push] -> ${step.label}`);
    const result =
      process.platform === 'win32' && step.cmd === 'pnpm'
        ? spawnSync([step.cmd, ...step.args].join(' '), { stdio: 'inherit', shell: true })
        : spawnSync(step.cmd, step.args, { stdio: 'inherit' });

    if (result.error) {
      console.error(`[pre-push] Failed to start "${step.label}": ${result.error.message}`);
      process.exit(1);
    }

    if (result.status !== 0) {
      console.error(`[pre-push] "${step.label}" exited with status ${result.status ?? 1}`);
      process.exit(result.status ?? 1);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
