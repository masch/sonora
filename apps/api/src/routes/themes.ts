import { Hono } from 'hono';
import { absoluteMediaUrl } from '@sonora/shared';
import { themes } from '../db/schema';
import { type Env, type Variables } from '../index';
import { success } from '../middleware/problem-details';
import { dbGuard } from '../middleware/db-guard';

const themesRouter = new Hono<{ Bindings: Env; Variables: Variables }>();

themesRouter.get('/', dbGuard(), async (c) => {
  const db = c.var.db;
  const origin = new URL(c.req.url).origin;
  const list = await db.select().from(themes).orderBy(themes.order);
  return success(
    c,
    list.map((theme) => ({
      ...theme,
      backgroundImageUrl: theme.backgroundImageUrl
        ? absoluteMediaUrl(theme.backgroundImageUrl, origin)
        : null,
    })),
  );
});

export { themesRouter };
