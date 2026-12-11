import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const ROOT_CONFIG_FILES = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.base.json',
]);

export const HOOK_SELF_FILES = new Set([
  'scripts/pre-commit.mjs',
  'scripts/pre-commit.test.mjs',
]);

/**
 * Parse NUL-delimited output from `git diff --cached --name-only -z` into normalized POSIX paths.
 * @param {Buffer | string} output
 * @returns {string[]}
 */
export function parseGitNameOnlyZ(output) {
  const text = Buffer.isBuffer(output) ? output.toString('utf8') : String(output ?? '');
  return text
    .split('\0')
    .map((entry) => entry.trim().replaceAll('\\', '/').replace(/^\.\//, ''))
    .filter((entry) => entry.length > 0);
}

/**
 * Classify staged repository paths into workspace/hook scopes.
 * @param {string[]} files
 * @returns {{ api: boolean, web: boolean, types: boolean, rootConfig: boolean, hookSelf: boolean }}
 */
export function classifyStagedFiles(files) {
  const scope = {
    api: false,
    web: false,
    types: false,
    rootConfig: false,
    hookSelf: false,
  };

  for (const file of files) {
    if (file.startsWith('apps/api/')) {
      scope.api = true;
    } else if (file.startsWith('apps/web/')) {
      scope.web = true;
    } else if (file.startsWith('packages/types/')) {
      scope.types = true;
    } else if (ROOT_CONFIG_FILES.has(file)) {
      scope.rootConfig = true;
    } else if (HOOK_SELF_FILES.has(file)) {
      scope.hookSelf = true;
    }
  }

  return scope;
}

/**
 * Build the ordered list of pre-commit commands for the detected scope.
 * @param {{ api: boolean, web: boolean, types: boolean, rootConfig: boolean, hookSelf: boolean }} scope
 * @param {{ typesDistExists?: boolean }} [options]
 * @returns {Array<{ label: string, cmd: string, args: string[] }>}
 */
export function buildCommandPlan(scope, { typesDistExists = true } = {}) {
  const runApi = scope.api || scope.types || scope.rootConfig;
  const runWeb = scope.web || scope.types || scope.rootConfig;
  const runTypesBuild =
    scope.types || scope.rootConfig || ((runApi || runWeb) && !typesDistExists);

  /** @type {Array<{ label: string, cmd: string, args: string[] }>} */
  const steps = [];

  if (runTypesBuild) {
    steps.push({
      label: '@alfahd/types build',
      cmd: 'pnpm',
      args: ['--filter', '@alfahd/types', 'build'],
    });
  }

  if (runApi) {
    steps.push(
      { label: '@alfahd/api typecheck', cmd: 'pnpm', args: ['--filter', '@alfahd/api', 'typecheck'] },
      { label: '@alfahd/api format', cmd: 'pnpm', args: ['--filter', '@alfahd/api', 'format'] },
      { label: '@alfahd/api lint', cmd: 'pnpm', args: ['--filter', '@alfahd/api', 'lint'] },
      { label: '@alfahd/api test', cmd: 'pnpm', args: ['--filter', '@alfahd/api', 'test'] },
      { label: '@alfahd/api test:e2e', cmd: 'pnpm', args: ['--filter', '@alfahd/api', 'test:e2e'] },
    );
  }

  if (runWeb) {
    steps.push(
      {
        label: 'fahd-dashboard typecheck',
        cmd: 'pnpm',
        args: ['--filter', 'fahd-dashboard', 'typecheck'],
      },
      {
        label: 'fahd-dashboard lint',
        cmd: 'pnpm',
        args: ['--filter', 'fahd-dashboard', 'lint'],
      },
      {
        label: 'fahd-dashboard test',
        cmd: 'pnpm',
        args: ['--filter', 'fahd-dashboard', 'test'],
      },
    );
  }

  if (scope.hookSelf) {
    steps.push({
      label: 'pre-commit hook tests',
      cmd: process.execPath,
      args: ['--test', 'scripts/pre-commit.test.mjs'],
    });
  }

  return steps;
}

/**
 * Inspect staged git files and run only the checks required for affected workspaces.
 */
export function main() {
  const stagedOutput = execFileSync(
    'git',
    ['diff', '--cached', '--name-only', '--diff-filter=ACMRD', '-z'],
  );
  const stagedFiles = parseGitNameOnlyZ(stagedOutput);
  const scope = classifyStagedFiles(stagedFiles);
  const typesDistExists = existsSync(resolve('packages/types/dist/index.d.ts'));
  const plan = buildCommandPlan(scope, { typesDistExists });

  if (plan.length === 0) {
    console.log('[pre-commit] No app/package changes staged — skipping checks.');
    return;
  }

  console.log(
    `[pre-commit] Running ${plan.length} check(s): ${plan.map((step) => step.label).join(', ')}`,
  );

  for (const step of plan) {
    console.log(`\n[pre-commit] -> ${step.label}`);
    const result = spawnSync(step.cmd, step.args, {
      stdio: 'inherit',
      shell: process.platform === 'win32' && step.cmd === 'pnpm',
    });

    if (result.error) {
      console.error(`[pre-commit] Failed to start "${step.label}": ${result.error.message}`);
      process.exit(1);
    }

    if (result.status !== 0) {
      console.error(`[pre-commit] "${step.label}" exited with status ${result.status ?? 1}`);
      process.exit(result.status ?? 1);
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main();
}
