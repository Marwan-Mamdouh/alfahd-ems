import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const deployDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.dirname(deployDir);

function loadComposeConfig(stack) {
  const stackDir = path.join(deployDir, stack);
  const composeFile = path.join(stackDir, 'docker-compose.yml');
  const envFile = path.join(stackDir, '.env.example');
  const raw = execFileSync(
    'docker',
    ['compose', '--env-file', envFile, '-f', composeFile, 'config', '--format', 'json'],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ENV_FILE: '.env.example' },
    },
  );
  return JSON.parse(raw);
}

function totalMemoryBytes(composeConfig) {
  return Object.values(composeConfig.services).reduce((sum, service) => {
    const rawLimit = service.deploy?.resources?.limits?.memory;
    assert.ok(rawLimit, `Expected memory limit for service in stack ${composeConfig.name}`);
    const bytes = Number(rawLimit);
    assert.ok(Number.isFinite(bytes) && bytes > 0, `Invalid memory limit: ${rawLimit}`);
    return sum + bytes;
  }, 0);
}

function findBash() {
  const candidates = ['bash', 'C:\\Program Files\\Git\\bin\\bash.exe'];
  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ['--version'], { stdio: 'ignore' });
      return candidate;
    } catch {
      // try next candidate
    }
  }
  return null;
}

describe('Hostinger VPS deployment templates (ADR 0003)', () => {
  const edge = loadComposeConfig('edge');
  const prod = loadComposeConfig('prod');
  const staging = loadComposeConfig('staging');

  it('uses isolated project names across edge, prod, and staging', () => {
    const names = new Set([edge.name, prod.name, staging.name]);
    assert.equal(names.size, 3);
    assert.deepEqual(names, new Set(['alfahd-edge', 'alfahd-prod', 'alfahd-staging']));
  });

  it('only exposes ports 80 and 443 on edge (zero host ports on prod or staging)', () => {
    const edgePorts = new Set(
      (edge.services.caddy.ports ?? []).map((p) => Number(p.published)),
    );
    assert.ok(edgePorts.has(80), 'edge must publish port 80');
    assert.ok(edgePorts.has(443), 'edge must publish port 443');

    for (const [stackName, config] of [
      ['prod', prod],
      ['staging', staging],
    ]) {
      for (const [serviceName, service] of Object.entries(config.services)) {
        assert.equal(
          (service.ports ?? []).length,
          0,
          `${stackName}.${serviceName} must not publish host ports`,
        );
      }
    }
  });

  it('shares no DB, Redis, volumes, or networks between prod and staging', () => {
    const prodNetworks = new Set(Object.keys(prod.networks ?? {}).map((k) => prod.networks[k].name));
    const stagingNetworks = new Set(
      Object.keys(staging.networks ?? {}).map((k) => staging.networks[k].name),
    );
    for (const net of prodNetworks) {
      assert.ok(!stagingNetworks.has(net), `Network ${net} must not be shared by prod and staging`);
    }

    const prodVolumes = new Set(Object.keys(prod.volumes ?? {}).map((k) => prod.volumes[k].name));
    const stagingVolumes = new Set(
      Object.keys(staging.volumes ?? {}).map((k) => staging.volumes[k].name),
    );
    for (const vol of prodVolumes) {
      assert.ok(!stagingVolumes.has(vol), `Volume ${vol} must not be shared by prod and staging`);
    }

    for (const [stackName, config] of [
      ['prod', prod],
      ['staging', staging],
    ]) {
      assert.deepEqual(
        Object.keys(config.services.postgres.networks ?? {}),
        ['internal'],
        `${stackName}.postgres must attach only to internal network`,
      );
      assert.deepEqual(
        Object.keys(config.services.redis.networks ?? {}),
        ['internal'],
        `${stackName}.redis must attach only to internal network`,
      );
    }
  });

  it('caps prod at <= 4.5 GB and staging at <= 2.0 GB total container memory', () => {
    const MiB = 1024 * 1024;
    const prodMiB = totalMemoryBytes(prod) / MiB;
    const stagingMiB = totalMemoryBytes(staging) / MiB;

    assert.ok(prodMiB <= 4608, `prod memory cap ${prodMiB} MiB exceeds 4608 MiB (4.5 GB)`);
    assert.ok(stagingMiB <= 2048, `staging memory cap ${stagingMiB} MiB exceeds 2048 MiB (2.0 GB)`);
  });

  it('configures Caddyfile with staging basic_auth scoping and Socket.io proxies using unique aliases', () => {
    const caddyfile = fs.readFileSync(path.join(deployDir, 'edge', 'Caddyfile'), 'utf8');
    assert.match(caddyfile, /not path \/api\/\* \/socket\.io\/\*/);
    assert.match(caddyfile, /basic_auth @staging_web\s*\{/);
    assert.match(caddyfile, /path \/api\/socket\.io \/api\/socket\.io\/\*/);
    assert.match(caddyfile, /uri strip_prefix \/api/);
    assert.match(caddyfile, /reverse_proxy\s+prod-api:3000/);
    assert.match(caddyfile, /reverse_proxy\s+prod-web:3001/);
    assert.match(caddyfile, /reverse_proxy\s+staging-api:3000/);
    assert.match(caddyfile, /reverse_proxy\s+staging-web:3001/);
    assert.match(caddyfile, /handle\s+\/socket\.io\/\*/);
    assert.ok(!caddyfile.includes('\t'), 'Caddyfile must use spaces, not tabs (.editorconfig)');
  });

  it('keeps trailing newline on .dockerignore', () => {
    const dockerignore = fs.readFileSync(path.join(repoRoot, '.dockerignore'), 'utf8');
    assert.ok(dockerignore.endsWith('\n'), '.dockerignore must end with LF newline (.editorconfig)');
  });

  it('validates backup-pg-to-r2.sh syntax and dry-run retention defaults', (t) => {
    const bash = findBash();
    if (!bash) {
      t.skip('bash not available in PATH');
      return;
    }

    const relativeScript = 'scripts/backup-pg-to-r2.sh';
    execFileSync(bash, ['-n', relativeScript], { cwd: deployDir, stdio: 'pipe' });

    const prodOut = execFileSync(bash, [relativeScript, '--env', 'prod', '--dry-run'], {
      cwd: deployDir,
      encoding: 'utf8',
    });
    assert.match(prodOut, /retention_days=14/);
    assert.match(prodOut, /prune_prefix=prod\//);

    const stagingOut = execFileSync(bash, [relativeScript, '--env', 'staging', '--dry-run'], {
      cwd: deployDir,
      encoding: 'utf8',
    });
    assert.match(stagingOut, /retention_days=7/);
    assert.match(stagingOut, /prune_prefix=staging\//);

    const customOut = execFileSync(
      bash,
      [relativeScript, '--env', 'prod', '--retention-days', '30', '--dry-run'],
      { cwd: deployDir, encoding: 'utf8' },
    );
    assert.match(customOut, /retention_days=30/);

    assert.throws(
      () => execFileSync(bash, [relativeScript, '--env'], { cwd: deployDir, stdio: 'pipe' }),
      /requires a value/,
    );

    const scriptContent = fs.readFileSync(path.join(deployDir, relativeScript), 'utf8');
    assert.match(scriptContent, /while IFS= read -r key;/);
    assert.doesNotMatch(scriptContent, /for key in \$EXPIRED_KEYS/);

    const indexEntry = execFileSync(
      'git',
      ['ls-files', '-s', 'deploy/scripts/backup-pg-to-r2.sh'],
      { cwd: repoRoot, encoding: 'utf8' },
    ).trim();
    assert.ok(
      indexEntry.startsWith('100755 '),
      `backup-pg-to-r2.sh must be executable (100755), got: ${indexEntry}`,
    );
  });

  it('replaces deploy-api.yml with GHCR deploy.yml having staging auto-deploy and prod manual gate', () => {
    const oldWorkflow = path.join(repoRoot, '.github', 'workflows', 'deploy-api.yml');
    const newWorkflow = path.join(repoRoot, '.github', 'workflows', 'deploy.yml');
    assert.equal(fs.existsSync(oldWorkflow), false, 'deploy-api.yml should be removed');
    const content = fs.readFileSync(newWorkflow, 'utf8');
    assert.match(content, /workflow_dispatch:/);
    assert.match(content, /alfahd-ems-api/);
    assert.match(content, /alfahd-ems-web/);
    assert.match(content, /environment:\s*staging/);
    assert.match(content, /environment:\s*production/);
    assert.match(content, /github\.event_name == 'workflow_dispatch'/);
    const [topLevel] = content.split('\njobs:\n');
    assert.doesNotMatch(topLevel, /packages:\s*write/, 'packages: write must be job-scoped');
    const actionPath = path.join(repoRoot, '.github', 'actions', 'deploy-vps', 'action.yml');
    assert.equal(fs.existsSync(actionPath), true, 'deploy-vps composite action should exist');
    const actionContent = fs.readFileSync(actionPath, 'utf8');
    assert.match(actionContent, /upsert_env/);
    assert.match(actionContent, /unset GHCR_READ_TOKEN/);
    assert.match(actionContent, /\^\[A-Za-z0-9\._-\]\+\$/);
    assert.match(actionContent, /-o BatchMode=yes -o StrictHostKeyChecking=yes/);
  });
});
