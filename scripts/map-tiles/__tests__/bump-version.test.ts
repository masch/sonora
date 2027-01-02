/**
 * The config PR that makes a published version live.
 *
 * Publishing happens before the config moves: the objects are immutable and nobody reads them
 * until `/config` names their version, which is what keeps the move from ever pointing at
 * nothing. This is the other half — the branch, the commit and the pull request that move
 * `MAP_ARTIFACT_VERSION`, opened automatically and merged by a human.
 *
 * The property worth pinning is that it never touches the worktree: the commit is built through
 * a private index and written straight to a branch, so an operator's uncommitted work is not
 * carried into the config PR and no checkout ever moves under it.
 */
import { describe, expect, it } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  CONFIG_PATHS,
  apiCommitPreferred,
  branchName,
  commitTreeArgs,
  configVersion,
  expandPath,
  bumpConfig,
  bumpVersion,
  versionProblem,
  type CommandResult,
  type RunCommand,
} from '../bump-version';

const CONFIG = `[vars]
ENVIRONMENT = "staging"

# Published once per version: bump this before publishing anything new.
MAP_ARTIFACT_VERSION = "v1"
MAP_RENDERER = "leaflet"
`;

describe('versionProblem', () => {
  it('accepts a version the client can key a file by', () => {
    expect(versionProblem('v2')).toBeNull();
    expect(versionProblem('20261103a')).toBeNull();
    expect(versionProblem('v2.1')).toBeNull();
  });

  it('refuses a dash, because the archive file name is region-version-origin', () => {
    expect(versionProblem('2026-11-03')).toContain('dash');
  });

  it('refuses what is not a version segment at all', () => {
    expect(versionProblem('')).not.toBeNull();
    expect(versionProblem(' v2')).not.toBeNull();
    expect(versionProblem('v2/3')).not.toBeNull();
  });
});

describe('bumpConfig', () => {
  it('replaces the version and leaves the comment and every other key alone', () => {
    const next = bumpConfig(CONFIG, 'v2');
    expect(next).toContain('MAP_ARTIFACT_VERSION = "v2"');
    expect(next).toContain(
      '# Published once per version: bump this before publishing anything new.',
    );
    expect(next).toContain('MAP_RENDERER = "leaflet"');
    expect(next).not.toContain('MAP_ARTIFACT_VERSION = "v1"');
  });

  it('says so when there is no version to replace', () => {
    expect(() => bumpConfig('[vars]\nMAP_RENDERER = "leaflet"\n', 'v2')).toThrow(
      /MAP_ARTIFACT_VERSION/,
    );
  });

  it('refuses an ambiguous config instead of guessing which line to rewrite', () => {
    expect(() => bumpConfig(`${CONFIG}MAP_ARTIFACT_VERSION = "v0"\n`, 'v2')).toThrow(/twice/);
  });

  it('reads the version the config names, whatever the spacing around it', () => {
    expect(configVersion(CONFIG)).toBe('v1');
    expect(configVersion('MAP_ARTIFACT_VERSION="v7"\n')).toBe('v7');
    expect(configVersion('[vars]\nMAP_RENDERER = "leaflet"\n')).toBeNull();
  });

  it('names the branch after the environment and the version, so the two never collide', () => {
    expect(branchName('staging', 'v2')).toBe('chore/map-artifact-version-staging-v2');
    expect(branchName('production', 'v2')).toBe('chore/map-artifact-version-production-v2');
    // The documented examples use one version for both environments: one branch would mean the
    // production run force-updating the staging branch and landing under its pull request.
    expect(branchName('staging', 'v2')).not.toBe(branchName('production', 'v2'));
  });
});

/** A repository shaped like this one, with `origin/main` holding the config to bump. */
function scratchRepo(): {
  root: string;
  branch: () => string;
  diskVersion: () => string;
  /** What a merge of the config PR looks like: `origin/main` moves onto that branch. */
  promoteToMain: (branch: string) => void;
  /** Writes the config `origin/main` carries, for the cases about its content. */
  writeMainConfig: (text: string) => void;
} {
  const root = mkdtempSync(join(tmpdir(), 'map-tiles-bump-'));
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_SYSTEM: '/dev/null',
  };
  const origin = join(root, 'origin.git');
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', origin], {
    encoding: 'utf8',
    env,
  });
  const work = join(root, 'work');
  mkdirSync(work, { recursive: true });
  const git = (args: string[], cwd = work): string =>
    execFileSync('git', args, { cwd, encoding: 'utf8', env });
  git(['init', '--quiet', '-b', 'main']);
  git(['config', 'user.name', 't']);
  git(['config', 'user.email', 't@example.invalid']);
  mkdirSync(join(work, 'apps/api'), { recursive: true });
  writeFileSync(join(work, CONFIG_PATHS.staging), CONFIG);
  git(['add', '.']);
  git(['commit', '-q', '-m', 'main']);
  git(['remote', 'add', 'origin', origin]);
  git(['push', '--quiet', 'origin', 'main']);
  // An operator's own work in progress, which the config commit must not carry.
  writeFileSync(join(work, CONFIG_PATHS.staging), CONFIG + '# local edit\n');
  git(['checkout', '-q', '-b', 'feat/something']);

  return {
    root: work,
    branch: () => git(['rev-parse', '--abbrev-ref', 'HEAD']).trim(),
    diskVersion: () => readFileSync(join(work, CONFIG_PATHS.staging), 'utf8'),
    writeMainConfig: (text: string) => {
      writeFileSync(join(work, CONFIG_PATHS.staging), text);
      git(['commit', '-q', '-am', 'main config']);
      git(['push', '--quiet', 'origin', 'HEAD:main']);
      git(['fetch', '--quiet', 'origin', 'main']);
    },
    promoteToMain: (branch: string) => {
      git(['push', '--quiet', 'origin', `${branch}:main`]);
      git(['fetch', '--quiet', 'origin', 'main']);
    },
  };
}

/** A runner whose `git push` fails, as a network drop or a rejected ref would. */
function failingPush(): { run: RunCommand; fetchStatus: (url: string) => Promise<number> } {
  const { run, fetchStatus } = recorder();
  return {
    run: async (command) => {
      if (command.file === 'git' && command.args.includes('push')) {
        return { exitCode: 1, stdout: '', stderr: 'the remote hung up' } as CommandResult;
      }
      return run(command);
    },
    fetchStatus,
  };
}

/**
 * Records what the script asked for, runs the git it asks for for real, and answers `gh`.
 *
 * The git commands are not stubbed on purpose: the property under test is that the commit is
 * assembled through a private index, and a fake runner would prove a fake.
 */
function recorder(): {
  calls: { file: string; args: string[] }[];
  run: RunCommand;
  fetchStatus: (url: string) => Promise<number>;
} {
  const calls: { file: string; args: string[] }[] = [];
  const run: RunCommand = async (command: {
    file: string;
    args: string[];
    cwd: string;
    env?: Record<string, string>;
    input?: string;
  }) => {
    calls.push({ file: command.file, args: command.args });
    if (command.file === 'gh') {
      return { exitCode: 0, stdout: 'https://github.com/masch/sonora/pull/999', stderr: '' };
    }
    const result = spawnSync(command.file, command.args, {
      cwd: command.cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        ...command.env,
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_CONFIG_SYSTEM: '/dev/null',
      },
      input: command.input,
    });
    return {
      exitCode: result.status ?? 1,
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
    } as CommandResult;
  };
  // Both objects of the version are published, which is what a real publish leaves behind.
  return { calls, run, fetchStatus: async () => 200 };
}

/** The script's own command line, run the way the publish target runs it. */
function cli(args: string[]): { status: number; stdout: string; stderr: string } {
  const script = fileURLToPath(new URL('../bump-version.ts', import.meta.url));
  const result = spawnSync('bun', [script, ...args], { encoding: 'utf8' });
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

describe('the check-version command line', () => {
  it('answers on its own, without a --version beside it', () => {
    // The publish target calls exactly this before it builds; requiring `--version` first made the
    // whole command stop with "version is required" on a version it had just discovered.
    const ok = cli(['--check-version=v5']);
    expect(ok.status).toBe(0);

    const refused = cli(['--check-version=2026-11-03']);
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('dash');

    // Both flags: the check's own value is the one under test, not a stale `--version` beside it.
    const both = cli(['--version=v5', '--check-version=2026-11-03']);
    expect(both.status).toBe(1);
    expect(both.stderr).toContain('dash');
  });
});

describe('apiCommitPreferred', () => {
  it('chooses the API only when Actions runs it and a token is present', () => {
    expect(apiCommitPreferred({ GITHUB_ACTIONS: 'true', GH_TOKEN: 'tok' })).toBe(true);
    expect(apiCommitPreferred({ GITHUB_ACTIONS: 'true' })).toBe(false);
    expect(apiCommitPreferred({ GITHUB_ACTIONS: 'true', GH_TOKEN: '' })).toBe(false);
    expect(apiCommitPreferred({ GH_TOKEN: 'tok' })).toBe(false);
  });
});

describe('commitTreeArgs', () => {
  it('signs when the repository asks for it, because commit-tree signs nothing by itself', () => {
    const signed = commitTreeArgs({ tree: 't', parent: 'p', subject: 's', sign: true });
    const plain = commitTreeArgs({ tree: 't', parent: 'p', subject: 's', sign: false });

    expect(signed).toContain('-S');
    expect(plain).not.toContain('-S');
    // The rest of the invocation is the same either way.
    expect(signed.filter((arg) => arg !== '-S')).toEqual(plain);
  });
});

describe('expandPath', () => {
  it('turns the tilde a shell would expand into the home a child process needs', () => {
    // `gh` lives on a PATH entry written as `~/dev/linux/dotfiles/bin` on at least one machine,
    // which is why the publish reported an empty failure: the child never found the executable.
    expect(expandPath('~/bin:/usr/bin', '/home/someone')).toBe('/home/someone/bin:/usr/bin');
    expect(expandPath('~:/usr/bin', '/home/someone')).toBe('/home/someone:/usr/bin');
    expect(expandPath('/usr/bin', '/home/someone')).toBe('/usr/bin');
  });
});

describe('bumpVersion', () => {
  it('writes the version to a branch without touching the worktree or the current branch', async () => {
    const repo = scratchRepo();
    const before = repo.diskVersion();
    const { calls, run, fetchStatus } = recorder();
    try {
      const result = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        { run, fetchStatus, repoRoot: repo.root, git: realGit(repo.root) },
      );

      expect(result.ok).toBe(true);
      expect(result.branch).toBe('chore/map-artifact-version-staging-v2');
      expect(result.prUrl).toBe('https://github.com/masch/sonora/pull/999');
      // The operator is still on their own branch, with their own edit still on disk.
      expect(repo.branch()).toBe('feat/something');
      expect(repo.diskVersion()).toBe(before);
      // And the config commit carries the bump alone.
      const committed = realGit(repo.root)([
        'show',
        'chore/map-artifact-version-staging-v2:apps/api/wrangler.staging.toml',
      ]);
      expect(committed).toContain('MAP_ARTIFACT_VERSION = "v2"');
      expect(committed).not.toContain('local edit');
      // The PR is opened against main, with the branch as its head.
      const pr = calls.find((call) => call.file === 'gh');
      expect(pr?.args).toContain('--base');
      expect(pr?.args).toContain('main');
      expect(pr?.args).toContain('chore/map-artifact-version-staging-v2');
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });

  it('does nothing once origin/main itself names that version', async () => {
    const repo = scratchRepo();
    const { calls, run, fetchStatus } = recorder();
    try {
      const first = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        { run, fetchStatus, repoRoot: repo.root, git: realGit(repo.root) },
      );
      expect(first.ok).toBe(true);

      // The PR merged: the only state that means "this version is already in the config".
      repo.promoteToMain('chore/map-artifact-version-staging-v2');

      const second = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        { run, fetchStatus, repoRoot: repo.root, git: realGit(repo.root) },
      );
      expect(second.ok).toBe(true);
      expect(second.alreadyCurrent).toBe(true);
      expect(calls.filter((call) => call.file === 'gh')).toHaveLength(1);
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });

  it('retries the push and the pull request when the previous run died before GitHub', async () => {
    const repo = scratchRepo();
    const failing = failingPush();
    try {
      // The local branch is created before the push, so a failure here leaves one behind that
      // must not be mistaken for a completed run.
      const failed = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        {
          run: failing.run,
          fetchStatus: failing.fetchStatus,
          repoRoot: repo.root,
          git: realGit(repo.root),
        },
      );
      expect(failed.ok).toBe(false);
      expect(failed.message).toContain('push');

      const retry = recorder();
      const second = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        {
          run: retry.run,
          fetchStatus: retry.fetchStatus,
          repoRoot: repo.root,
          git: realGit(repo.root),
        },
      );
      expect(second.ok).toBe(true);
      expect(second.prUrl).toBe('https://github.com/masch/sonora/pull/999');
      // The retry really pushed and really asked for a PR, instead of trusting the local branch.
      expect(retry.calls.filter((call) => call.args.includes('push'))).toHaveLength(1);
      expect(retry.calls.filter((call) => call.file === 'gh')).toHaveLength(1);
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });

  it('does not open a pull request that only reformats the config', async () => {
    const repo = scratchRepo();
    // `origin/main` already says v2, written without the spaces the bump would use.
    repo.writeMainConfig(
      CONFIG.replace('MAP_ARTIFACT_VERSION = "v1"', 'MAP_ARTIFACT_VERSION="v2"'),
    );
    const { calls, run, fetchStatus } = recorder();
    try {
      const result = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        { run, fetchStatus, repoRoot: repo.root, git: realGit(repo.root) },
      );

      expect(result.ok).toBe(true);
      expect(result.alreadyCurrent).toBe(true);
      expect(calls.filter((call) => call.file === 'gh')).toHaveLength(0);
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });

  it('treats an already-existing pull request as done, whichever stream says so', async () => {
    const repo = scratchRepo();
    const { calls, run, fetchStatus } = recorder();
    try {
      const result = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        {
          run: async (command) => {
            if (command.file === 'gh') {
              // gh writes this sentence where it likes, and reading only stderr lost it once.
              return {
                exitCode: 1,
                stdout: 'a pull request for branch "x" already exists',
                stderr: '',
              };
            }
            return run(command);
          },
          fetchStatus,
          repoRoot: repo.root,
          git: realGit(repo.root),
        },
      );

      expect(result.ok).toBe(true);
      expect(result.message).toContain('already exists');
      expect(calls.filter((call) => call.file === 'gh')).toHaveLength(0);
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });

  it('writes the commit through the GitHub API under Actions, with no branch or push of its own', async () => {
    const repo = scratchRepo();
    const { calls, run, fetchStatus } = recorder();
    try {
      const result = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        {
          run,
          fetchStatus,
          repoRoot: repo.root,
          git: realGit(repo.root),
          useApiCommit: true,
        },
      );

      expect(result.ok, `bumpVersion said: ${result.message ?? 'ok'}`).toBe(true);
      expect(result.prUrl).toBe('https://github.com/masch/sonora/pull/999');

      // The mutation carries the bump alone, base64-encoded, with main as the expected head.
      const repoId = calls.find((call) => call.args[0] === 'repo');
      expect(repoId?.args).toContain('--json');
      const mutation = calls.find((call) => call.args[0] === 'api');
      expect(mutation).toBeDefined();
      const argv = mutation?.args ?? [];
      expect(argv.some((arg) => arg.includes('createCommitOnBranch'))).toBe(true);
      expect(argv).toContain(
        `input[expectedHeadOid]=${realGit(repo.root)(['rev-parse', 'origin/main']).trim()}`,
      );
      expect(argv).toContain(`input[branchName]=refs/heads/${branchName('staging', 'v2')}`);
      const contents = argv.find((arg) =>
        arg.startsWith('input[fileChanges][additions][0][contents]='),
      );
      expect(contents).toBeDefined();
      const config = Buffer.from(
        contents!.slice('input[fileChanges][additions][0][contents]='.length),
        'base64',
      ).toString('utf8');
      expect(config).toContain('MAP_ARTIFACT_VERSION = "v2"');
      expect(config).not.toContain('local edit');

      // The API path builds no local branch and pushes nothing: the mutation does both.
      expect(calls.filter((call) => call.args.includes('push'))).toHaveLength(0);
      expect(calls.filter((call) => call.args.includes('branch'))).toHaveLength(0);
      // And the PR is opened from that branch against main, as on the local path.
      const pr = calls.find((call) => call.args[0] === 'pr');
      expect(pr?.args).toContain('chore/map-artifact-version-staging-v2');
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });

  it('stops when the API commit is refused, instead of falling back to an unsigned one', async () => {
    const repo = scratchRepo();
    const { calls, run, fetchStatus } = recorder();
    try {
      const result = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        {
          run: async (command) => {
            if (command.args[0] === 'api') {
              return { exitCode: 1, stdout: '', stderr: 'Ref name is not a branch' };
            }
            return run(command);
          },
          fetchStatus,
          repoRoot: repo.root,
          git: realGit(repo.root),
          useApiCommit: true,
        },
      );

      expect(result.ok).toBe(false);
      expect(result.message).toContain('createCommitOnBranch');
      expect(result.message).toContain('Ref name is not a branch');
      // No local unsigned commit quietly replaced the failed API one.
      expect(calls.filter((call) => call.args.includes('push'))).toHaveLength(0);
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });

  it('writes a signed commit when the repository is configured for signed commits', async () => {
    const repo = scratchRepo();
    const { run, fetchStatus } = recorder();
    try {
      // A stand-in for gpg: git treats whatever it prints as the signature, so the commit carries
      // a `gpgsig` header without a real key. What is under test is that git was asked to sign.
      const fakeGpg = join(repo.root, 'fake-gpg.sh');
      writeFileSync(
        fakeGpg,
        '#!/bin/sh\ncat > /dev/null\necho "-----BEGIN PGP SIGNATURE-----"\necho faked\necho "-----END PGP SIGNATURE-----"\necho "[GNUPG:] SIG_CREATED D 1 8 00 0" >&2\n',
        { mode: 0o755 },
      );
      const git = realGit(repo.root);
      git(['config', 'commit.gpgsign', 'true']);
      git(['config', 'gpg.program', fakeGpg]);

      const result = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        { run, fetchStatus, repoRoot: repo.root, git },
      );
      expect(result.ok, `bumpVersion said: ${result.message ?? 'ok'}`).toBe(true);

      const object = git(['cat-file', 'commit', `refs/heads/${branchName('staging', 'v2')}`]);
      expect(object).toContain('gpgsig');
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });

  it('stops when the fetch fails, instead of committing on a stale base', async () => {
    const repo = scratchRepo();
    const { run, fetchStatus } = recorder();
    try {
      const result = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        {
          run: async (command) => {
            if (command.args.includes('fetch')) {
              return { exitCode: 128, stdout: '', stderr: 'could not read from remote' };
            }
            return run(command);
          },
          fetchStatus,
          repoRoot: repo.root,
          git: realGit(repo.root),
        },
      );

      expect(result.ok).toBe(false);
      expect(result.message).toContain('fetch');
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });

  it('refuses a version nobody published, so the config never names a missing object', async () => {
    const repo = scratchRepo();
    const { calls, run, fetchStatus } = recorder();
    try {
      const result = await bumpVersion(
        { environment: 'staging', version: 'v9', region: 'calamuchita', archivePath: null },
        {
          run,
          // Neither object of v9 exists: a config PR for it would make `/config` omit the region.
          fetchStatus: async (url) => (url.includes('/tiles/') ? 404 : 200),
          repoRoot: repo.root,
          git: realGit(repo.root),
        },
      );
      expect(result.ok).toBe(false);
      expect(result.message).toContain('v9');
      expect(result.message).toContain('tiles/calamuchita/v9.pmtiles');
      expect(calls.filter((call) => call.file === 'gh')).toHaveLength(0);
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });

  it('reads and writes nothing at all in a dry run', async () => {
    const repo = scratchRepo();
    const { calls, run, fetchStatus } = recorder();
    try {
      const result = await bumpVersion(
        { environment: 'staging', version: 'v2', region: 'calamuchita', archivePath: null },
        { run, fetchStatus, repoRoot: repo.root, git: realGit(repo.root), dryRun: true },
      );

      expect(result.ok).toBe(true);
      expect(result.body).toContain('v2');
      // A fetch writes remote-tracking refs and FETCH_HEAD, and the dry run promises it does not.
      expect(calls.filter((call) => call.args.includes('fetch'))).toHaveLength(0);
      expect(calls.filter((call) => call.args.includes('push'))).toHaveLength(0);
      expect(calls.filter((call) => call.file === 'gh')).toHaveLength(0);
      expect(calls.filter((call) => call.args.includes('branch'))).toHaveLength(0);
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });

  it('refuses a dash in the version before it writes anything', async () => {
    const repo = scratchRepo();
    const { calls, run, fetchStatus } = recorder();
    try {
      const result = await bumpVersion(
        { environment: 'staging', version: '2026-11-03', region: 'calamuchita', archivePath: null },
        { run, fetchStatus, repoRoot: repo.root, git: realGit(repo.root) },
      );
      expect(result.ok).toBe(false);
      expect(result.message).toContain('dash');
      expect(calls).toEqual([]);
      expect(
        existsSync(
          join(repo.root, '.git', 'refs', 'heads', 'chore', 'map-artifact-version-2026-11-03'),
        ),
      ).toBe(false);
    } finally {
      rmSync(repo.root, { recursive: true, force: true });
    }
  });
});

/** The real git of the scratch repository, for the assertions and the plumbing it needs. */
function realGit(root: string): (args: string[]) => string {
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_SYSTEM: '/dev/null',
  };
  return (args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', env });
}
