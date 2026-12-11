import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildCommandPlan,
  classifyStagedFiles,
  parseGitNameOnlyZ,
} from './pre-commit.mjs';

function labels(files, options = { typesDistExists: true }) {
  return buildCommandPlan(classifyStagedFiles(files), options).map((step) => step.label);
}

test('parseGitNameOnlyZ parses NUL-delimited output, spaces, backslashes, and ./ prefixes', () => {
  assert.deepEqual(parseGitNameOnlyZ(Buffer.alloc(0)), []);
  assert.deepEqual(parseGitNameOnlyZ(''), []);
  assert.deepEqual(
    parseGitNameOnlyZ(
      Buffer.from('./apps/web/src/my file.tsx\0apps\\api\\src\\main.ts\0\0'),
    ),
    ['apps/web/src/my file.tsx', 'apps/api/src/main.ts'],
  );
});

test('empty staged list produces no commands', () => {
  assert.deepEqual(labels([]), []);
});

test('docs, specs, CI, and markdown-only changes skip all checks', () => {
  assert.deepEqual(
    labels([
      'docs/contracts/phase-2-openapi.json',
      'specs/001-auth/spec.md',
      '.github/workflows/ci.yml',
      'AGENTS.md',
      'README.md',
    ]),
    [],
  );
});

test('apps/api changes run only API checks when types dist exists', () => {
  assert.deepEqual(labels(['apps/api/src/app.module.ts'], { typesDistExists: true }), [
    '@alfahd/api typecheck',
    '@alfahd/api format',
    '@alfahd/api lint',
    '@alfahd/api test',
    '@alfahd/api test:e2e',
  ]);
});

test('apps/api changes build @alfahd/types first when types dist is missing', () => {
  assert.deepEqual(labels(['apps/api/src/app.module.ts'], { typesDistExists: false }), [
    '@alfahd/types build',
    '@alfahd/api typecheck',
    '@alfahd/api format',
    '@alfahd/api lint',
    '@alfahd/api test',
    '@alfahd/api test:e2e',
  ]);
});

test('apps/web changes run only fahd-dashboard full suite when types dist exists', () => {
  assert.deepEqual(labels(['apps/web/src/app/page.tsx'], { typesDistExists: true }), [
    'fahd-dashboard typecheck',
    'fahd-dashboard lint',
    'fahd-dashboard test',
  ]);
});

test('apps/web changes build @alfahd/types first when types dist is missing', () => {
  assert.deepEqual(labels(['apps/web/src/app/page.tsx'], { typesDistExists: false }), [
    '@alfahd/types build',
    'fahd-dashboard typecheck',
    'fahd-dashboard lint',
    'fahd-dashboard test',
  ]);
});

test('apps/api + apps/web changes run both suites without rebuilding existing types dist', () => {
  assert.deepEqual(
    labels(['apps/api/src/main.ts', 'apps/web/src/app/page.tsx'], { typesDistExists: true }),
    [
      '@alfahd/api typecheck',
      '@alfahd/api format',
      '@alfahd/api lint',
      '@alfahd/api test',
      '@alfahd/api test:e2e',
      'fahd-dashboard typecheck',
      'fahd-dashboard lint',
      'fahd-dashboard test',
    ],
  );
});

test('packages/types changes always build types and validate both API and web', () => {
  assert.deepEqual(labels(['packages/types/src/index.ts'], { typesDistExists: true }), [
    '@alfahd/types build',
    '@alfahd/api typecheck',
    '@alfahd/api format',
    '@alfahd/api lint',
    '@alfahd/api test',
    '@alfahd/api test:e2e',
    'fahd-dashboard typecheck',
    'fahd-dashboard lint',
    'fahd-dashboard test',
  ]);
});

for (const rootConfig of [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.base.json',
]) {
  test(`root config "${rootConfig}" builds types and validates both API and web`, () => {
    assert.deepEqual(labels([rootConfig], { typesDistExists: true }), [
      '@alfahd/types build',
      '@alfahd/api typecheck',
      '@alfahd/api format',
      '@alfahd/api lint',
      '@alfahd/api test',
      '@alfahd/api test:e2e',
      'fahd-dashboard typecheck',
      'fahd-dashboard lint',
      'fahd-dashboard test',
    ]);
  });
}

test('hook script changes run pre-commit self-tests only when no app files changed', () => {
  assert.deepEqual(labels(['scripts/pre-commit.mjs']), ['pre-commit hook tests']);
  assert.deepEqual(labels(['scripts/pre-commit.test.mjs']), ['pre-commit hook tests']);
});
