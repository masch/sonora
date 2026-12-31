import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'bun:test';

const MIGRATIONS_DIR = join(__dirname, '..', '..', 'migrations');
const COVERS_DIR = join(
  __dirname,
  '..',
  '..',
  '..',
  '..',
  'assets',
  'content-images',
  'experiences',
  'covers',
);
const MIGRATION_FILE = join(MIGRATIONS_DIR, '0023_content_image_urls.sql');
const JOURNAL_FILE = join(MIGRATIONS_DIR, 'meta', '_journal.json');
const SNAPSHOT_FILE = join(MIGRATIONS_DIR, 'meta', '0023_snapshot.json');
const SNAPSHOT_0022_FILE = join(MIGRATIONS_DIR, 'meta', '0022_snapshot.json');

describe('0023_content_image_urls migration', () => {
  it('ships the migration artifact and journal/snapshot entries', () => {
    expect(existsSync(MIGRATION_FILE)).toBe(true);
    const journal = JSON.parse(readFileSync(JOURNAL_FILE, 'utf-8')) as {
      entries: { idx: number; tag: string; when: number }[];
    };
    const entry = journal.entries.find((e) => e.idx === 23);
    const previous = journal.entries.find((e) => e.idx === 22);
    expect(entry?.tag).toBe('0023_content_image_urls');
    expect(entry?.when).toBeGreaterThan(previous!.when);
    expect(existsSync(SNAPSHOT_FILE)).toBe(true);
  });

  it('adds background_image_url to themes and sets somos-raices', () => {
    const sql = readFileSync(MIGRATION_FILE, 'utf-8');
    expect(sql).toContain('ALTER TABLE "sonora"."themes" ADD COLUMN "background_image_url" text');
    expect(sql).toContain(
      `SET "background_image_url" = '/media/public/themes/somos-raices-background.jpg' WHERE "key" = 'somos-raices'`,
    );
  });

  it('backfills image_url for every committed cover and falls back to the default cover', () => {
    const sql = readFileSync(MIGRATION_FILE, 'utf-8');
    const defaultCover = '/media/public/experiences/covers/trips-deriva-centro-cover.jpg';
    const covers = readdirSync(COVERS_DIR).filter((file) => file.endsWith('.jpg'));
    expect(covers.length).toBeGreaterThan(0);
    for (const file of covers) {
      const key = file.replace(/\.jpg$/, '');
      expect(sql).toContain(`WHEN '${key}' THEN '/media/public/experiences/covers/${file}'`);
    }
    expect(sql).toContain(`ELSE '${defaultCover}'`);
    expect(sql).toContain('ALTER COLUMN "image_url" SET NOT NULL');
    expect(sql).toContain('DROP COLUMN "image_key"');
  });

  it('reflects the schema change in the 0023 snapshot and the Drizzle schema', () => {
    const snapshot = JSON.parse(readFileSync(SNAPSHOT_FILE, 'utf-8')) as {
      prevId: string;
      tables: Record<string, { columns: Record<string, { notNull: boolean }> }>;
    };
    const snapshot0022 = JSON.parse(readFileSync(SNAPSHOT_0022_FILE, 'utf-8')) as { id: string };
    expect(snapshot.prevId).toBe(snapshot0022.id);
    const experienceColumns = snapshot.tables['sonora.experiences']!.columns;
    expect(experienceColumns.image_url).toMatchObject({ notNull: true });
    expect(experienceColumns.image_key).toBeUndefined();
    const themeColumns = snapshot.tables['sonora.themes']!.columns;
    expect(themeColumns.background_image_url).toMatchObject({ notNull: false });

    const schema = readFileSync(join(__dirname, '..', 'db', 'schema.ts'), 'utf-8');
    expect(schema).toContain(`imageUrl: text('image_url').notNull()`);
    expect(schema).not.toContain('image_key');
    expect(schema).toContain(`backgroundImageUrl: text('background_image_url')`);
  });
});
