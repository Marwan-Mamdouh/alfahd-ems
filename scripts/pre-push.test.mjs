import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ZERO_OID,
  buildPrePushPlan,
  classifyChangedFiles,
  hasMalformedPrePushLine,
  parsePrePushStdin,
  resolveDiffRanges,
} from './pre-push.mjs';

test('parsePrePushStdin parses updates, ignores blank lines, and skips deletions', () => {
  const localA = 'a'.repeat(40);
  const remoteA = 'b'.repeat(40);
  const input = [
    '',
    `refs/heads/feat ${localA} refs/heads/feat ${remoteA}`,
    `refs/heads/old ${ZERO_OID} refs/heads/old ${remoteA}`,
    `refs/heads/new ${localA} refs/heads/new ${ZERO_OID}`,
    '   ',
    '',
  ].join('\n');

  assert.deepEqual(parsePrePushStdin(input), [
    {
      localRef: 'refs/heads/feat',
      localSha: localA,
      remoteRef: 'refs/heads/feat',
      remoteSha: remoteA,
    },
    {
      localRef: 'refs/heads/new',
      localSha: localA,
      remoteRef: 'refs/heads/new',
      remoteSha: ZERO_OID,
    },
  ]);
});

test('hasMalformedPrePushLine flags malformed lines and allows blank lines, updates, and deletions', () => {
  const localA = 'a'.repeat(40);
  const remoteA = 'b'.repeat(40);

  assert.equal(hasMalformedPrePushLine('garbage'), true);
  assert.equal(hasMalformedPrePushLine('refs/heads/main abc'), true);
  assert.equal(
    hasMalformedPrePushLine(
      `refs/heads/feat ${localA} refs/heads/feat ${remoteA}\nextra-token line here`,
    ),
    true,
  );

  assert.equal(hasMalformedPrePushLine(''), false);
  assert.equal(hasMalformedPrePushLine('   \n\t\n'), false);
  assert.equal(
    hasMalformedPrePushLine(
      [
        '',
        `refs/heads/feat ${localA} refs/heads/feat ${remoteA}`,
        `refs/heads/old ${ZERO_OID} refs/heads/old ${remoteA}`,
        `refs/heads/new ${localA} refs/heads/new ${ZERO_OID}`,
        '   ',
      ].join('\n'),
    ),
    false,
  );
});

test('resolveDiffRanges uses remoteSha..localSha for existing branches', () => {
  const localA = 'a'.repeat(40);
  const remoteA = 'b'.repeat(40);
  let called = false;
  const result = resolveDiffRanges(
    [{ localRef: 'refs/heads/feat', localSha: localA, remoteRef: 'refs/heads/feat', remoteSha: remoteA }],
    {
      resolveMergeBase: () => {
        called = true;
        return null;
      },
    },
  );

  assert.equal(called, false);
  assert.deepEqual(result, {
    ranges: [{ from: remoteA, to: localA }],
    fallbackAll: false,
  });
});

test('resolveDiffRanges uses merge-base for new branches and falls back when unresolvable', () => {
  const localA = 'a'.repeat(40);
  const base = 'c'.repeat(40);
  const resolved = resolveDiffRanges(
    [{ localRef: 'refs/heads/new', localSha: localA, remoteRef: 'refs/heads/new', remoteSha: ZERO_OID }],
    { resolveMergeBase: (sha) => (sha === localA ? base : null) },
  );
  assert.deepEqual(resolved, {
    ranges: [{ from: base, to: localA }],
    fallbackAll: false,
  });

  const unresolved = resolveDiffRanges(
    [{ localRef: 'refs/heads/new', localSha: localA, remoteRef: 'refs/heads/new', remoteSha: ZERO_OID }],
    { resolveMergeBase: () => null },
  );
  assert.deepEqual(unresolved, {
    ranges: [],
    fallbackAll: true,
  });
});

test('classifyChangedFiles maps workspace paths, types, root configs, and ignores docs', () => {
  const result = classifyChangedFiles([
    'apps/api/src/main.ts',
    'apps\\web\\src\\app\\page.tsx',
    './packages/types/src/index.ts',
    'tsconfig.base.json',
    'docs/README.md',
  ]);

  assert.deepEqual(result, {
    packages: new Set(['@alfahd/api', 'fahd-dashboard']),
    typesChanged: true,
    rootConfigChanged: true,
  });

  assert.deepEqual(classifyChangedFiles(['docs/README.md', 'AGENTS.md']), {
    packages: new Set(),
    typesChanged: false,
    rootConfigChanged: false,
  });
});

function planLabels(input, options = { typesDistExists: true }) {
  return buildPrePushPlan(input, options).map((step) => step.label);
}

test('buildPrePushPlan returns empty plan for non-workspace changes', () => {
  assert.deepEqual(
    planLabels({
      packages: new Set(),
      typesChanged: false,
      rootConfigChanged: false,
      fallbackAll: false,
    }),
    [],
  );
});

test('buildPrePushPlan scopes to affected packages and never schedules tests', () => {
  const apiOnly = buildPrePushPlan(
    {
      packages: new Set(['@alfahd/api']),
      typesChanged: false,
      rootConfigChanged: false,
      fallbackAll: false,
    },
    { typesDistExists: true },
  );
  assert.deepEqual(
    apiOnly.map((step) => step.label),
    ['@alfahd/api typecheck'],
  );
  assert.ok(apiOnly.every((step) => !step.args.includes('test') && !step.args.includes('test:e2e')));

  assert.deepEqual(
    planLabels(
      {
        packages: new Set(['fahd-dashboard']),
        typesChanged: false,
        rootConfigChanged: false,
        fallbackAll: false,
      },
      { typesDistExists: false },
    ),
    ['@alfahd/types build', 'fahd-dashboard typecheck'],
  );
});

test('buildPrePushPlan builds types and typechecks all workspaces on types, root config, or fallbackAll', () => {
  const expected = ['@alfahd/types build', '@alfahd/api typecheck', 'fahd-dashboard typecheck'];

  assert.deepEqual(
    planLabels({
      packages: new Set(),
      typesChanged: true,
      rootConfigChanged: false,
      fallbackAll: false,
    }),
    expected,
  );
  assert.deepEqual(
    planLabels({
      packages: new Set(),
      typesChanged: false,
      rootConfigChanged: true,
      fallbackAll: false,
    }),
    expected,
  );
  assert.deepEqual(
    planLabels({
      packages: new Set(),
      typesChanged: false,
      rootConfigChanged: false,
      fallbackAll: true,
    }),
    expected,
  );
});
