import { describe, expect, test } from 'bun:test';
import { planTestRuns } from '../test-changed';

describe('test-changed planning', () => {
  test('clean tree runs nothing', () => {
    expect(planTestRuns([])).toEqual([]);
  });

  test('a touched API test runs only that file', () => {
    const runs = planTestRuns(['apps/api/src/utils/__tests__/db-errors.test.ts']);
    expect(runs).toHaveLength(1);
    expect(runs[0].workspace).toBe('api');
    expect(runs[0].full).toBe(false);
    expect(runs[0].command).toEqual(['bun', 'test', 'src/utils/__tests__/db-errors.test.ts']);
  });

  test('a changed shared source file runs shared and every downstream app suite', () => {
    const runs = planTestRuns(['packages/shared/src/experiences.ts']);
    expect(runs.map((r) => r.workspace)).toEqual(['shared', 'api', 'mobile', 'admin']);
    expect(runs.every((r) => r.full)).toBe(true);
    expect(runs.find((r) => r.workspace === 'api')?.command).toEqual(['bun', 'test']);
    expect(runs.find((r) => r.workspace === 'mobile')?.command).toEqual([
      'bun',
      'run',
      'jest',
      '--passWithNoTests',
      '--watchAll=false',
    ]);
  });

  test('a changed shared test runs only that file', () => {
    const runs = planTestRuns(['packages/shared/src/__tests__/config.test.ts']);
    expect(runs).toHaveLength(1);
    expect(runs[0].workspace).toBe('shared');
    expect(runs[0].command).toEqual(['bun', 'test', 'src/__tests__/config.test.ts']);
  });

  test('a changed mobile source file runs the mobile suite', () => {
    const runs = planTestRuns(['apps/mobile/src/app/index.tsx']);
    expect(runs).toHaveLength(1);
    expect(runs[0].workspace).toBe('mobile');
    expect(runs[0].full).toBe(true);
    expect(runs[0].command).toEqual([
      'bun',
      'run',
      'jest',
      '--passWithNoTests',
      '--watchAll=false',
    ]);
  });

  test('a deleted test file selects its workspace full suite', () => {
    const runs = planTestRuns(['apps/api/src/utils/__tests__/no-longer-there.test.ts']);
    expect(runs).toHaveLength(1);
    expect(runs[0].workspace).toBe('api');
    expect(runs[0].full).toBe(true);
    expect(runs[0].command).toEqual(['bun', 'test']);
  });

  test('a renamed shared source file selects shared, api, mobile and admin', () => {
    // --no-renames reports the rename as a deletion plus an addition: the shared source
    // removal (old path) and the api addition (new path) both appear.
    const runs = planTestRuns([
      'packages/shared/src/experiences.ts',
      'apps/api/src/experiences.ts',
    ]);
    expect(runs.map((r) => r.workspace)).toEqual(['shared', 'api', 'mobile', 'admin']);
    expect(runs.every((r) => r.full)).toBe(true);
  });

  test('files outside the workspaces are ignored', () => {
    expect(planTestRuns(['Makefile', 'scripts/check-deps.ts'])).toEqual([]);
  });
});
