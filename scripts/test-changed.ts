#!/usr/bin/env bun
/**
 * `make test-changed` entry point.
 *
 * One mechanism decides what runs: this script lists the files changed against HEAD (staged,
 * unstaged and untracked) and maps them to workspace test commands.
 *
 * Rules:
 * - a changed test file runs only that file in its workspace (`bun test <file>` or Jest <file>);
 * - a changed non-test source file runs the whole suite of its workspace;
 * - a changed non-test file under `packages/shared` also runs the suites of every downstream
 *   workspace (api, mobile, admin), because they all consume shared code;
 * - files outside the four workspaces are ignored;
 * - a clean tree runs nothing and exits 0.
 *
 * The previous target mixed `bun test --changed` (not supported) with Jest `--changedSince=HEAD`;
 * this calculation replaces both so every workspace selects changes the same way.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export type WorkspaceName = 'api' | 'shared' | 'mobile' | 'admin';

export interface WorkspaceRun {
  workspace: WorkspaceName;
  cwd: string;
  command: string[];
  full: boolean;
}

interface WorkspaceDef {
  name: WorkspaceName;
  dir: string;
  bun: boolean;
}

const WORKSPACES: WorkspaceDef[] = [
  { name: 'api', dir: 'apps/api', bun: true },
  { name: 'shared', dir: 'packages/shared', bun: true },
  { name: 'mobile', dir: 'apps/mobile', bun: false },
  { name: 'admin', dir: 'apps/admin', bun: false },
];

const TEST_FILE = /(^|\/)(__tests__\/|.*\.(test|spec)\.[cm]?[jt]sx?$)/;

export function isTestFile(path: string): boolean {
  return TEST_FILE.test(path);
}

function testCommand(bun: boolean, files: string[]): string[] {
  if (bun) {
    return ['bun', 'test', ...files];
  }
  return ['bun', 'run', 'jest', '--passWithNoTests', '--watchAll=false', ...files];
}

// A changed file that no longer exists on disk was deleted (or renamed away). Deleted
// test files cannot be passed to a runner as file filters, so their workspace falls back
// to its full suite — the conservative direction.
const defaultFileExists = (relPath: string): boolean => existsSync(join(process.cwd(), relPath));

export function planTestRuns(
  changedFiles: string[],
  fileExists: (path: string) => boolean = defaultFileExists,
): WorkspaceRun[] {
  const changed = [...new Set(changedFiles.map((f) => f.replace(/\\/g, '/').replace(/^\.\//, '')))];

  const runs = new Map<WorkspaceName, WorkspaceRun>();
  let sharedSourceChanged = false;

  for (const ws of WORKSPACES) {
    const prefix = `${ws.dir}/`;
    const own = changed.filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length));
    if (own.length === 0) continue;

    const testFiles = own.filter(isTestFile);
    const sourceChanged = own.some((f) => !isTestFile(f));
    if (ws.name === 'shared' && sourceChanged) {
      sharedSourceChanged = true;
    }
    const deletedTests = testFiles.filter((f) => !fileExists(`${ws.dir}/${f}`));
    const runFull = sourceChanged || deletedTests.length > 0;
    runs.set(ws.name, {
      workspace: ws.name,
      cwd: ws.dir,
      command: testCommand(ws.bun, runFull ? [] : testFiles.sort()),
      full: runFull,
    });
  }

  if (sharedSourceChanged) {
    for (const ws of WORKSPACES) {
      if (ws.name === 'shared') continue;
      runs.set(ws.name, {
        workspace: ws.name,
        cwd: ws.dir,
        command: testCommand(ws.bun, []),
        full: true,
      });
    }
  }

  const order: WorkspaceName[] = ['shared', 'api', 'mobile', 'admin'];
  return order
    .map((name) => runs.get(name))
    .filter((run): run is WorkspaceRun => run !== undefined);
}

export function changedFiles(root: string): string[] {
  // --no-renames: rename detection reports only the destination path, so a shared->api
  // rename would hide the shared removal and under-select the affected workspaces. With
  // renames disabled, the deletion appears as its own path and the deleted-test fallback
  // above covers it.
  const diff = spawnSync('git', ['diff', '--name-only', '--no-renames', '-z', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (diff.status !== 0) {
    throw new Error(`git diff failed: ${diff.stderr.trim()}`);
  }
  const untracked = spawnSync('git', ['ls-files', '--others', '--exclude-standard', '-z'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (untracked.status !== 0) {
    throw new Error(`git ls-files failed: ${untracked.stderr.trim()}`);
  }
  const split = (out: string) => out.split('\0').filter((line) => line.length > 0);
  return [...split(diff.stdout), ...split(untracked.stdout)];
}

function main(): number {
  const root = process.cwd();
  let runs: WorkspaceRun[];
  try {
    runs = planTestRuns(changedFiles(root));
  } catch (error) {
    console.error(`test-changed: ${(error as Error).message}`);
    return 1;
  }

  if (runs.length === 0) {
    console.log('test-changed: no changed test inputs.');
    return 0;
  }

  for (const run of runs) {
    const cwd = join(root, run.cwd);
    if (!existsSync(cwd)) {
      console.error(`test-changed: missing workspace directory ${run.cwd}`);
      return 1;
    }
    console.log(
      `\n▶ ${run.workspace} (${run.full ? 'full suite' : 'changed test files'}): ${run.command.join(' ')}`,
    );
    const result = spawnSync(run.command[0], run.command.slice(1), { cwd, stdio: 'inherit' });
    if (result.status !== 0) {
      return result.status ?? 1;
    }
  }
  return 0;
}

if (import.meta.main) {
  process.exit(main());
}
