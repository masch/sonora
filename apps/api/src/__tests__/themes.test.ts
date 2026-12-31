import { afterEach, beforeEach, describe, expect, it, vi } from 'bun:test';
import app, { setDbClient } from '../index';

const env = {
  JWT_SECRET: 'test-jwt-secret',
  AUDIO_LINK_EXPIRY_SECONDS: '900',
};

describe('GET /themes', () => {
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDb = {
      select: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      then: vi.fn(),
    };
  });

  afterEach(() => {
    setDbClient(null);
  });

  it('returns backgroundImageUrl absolute for themes that have one and null otherwise', async () => {
    const rows = [
      {
        key: 'somos-raices',
        labelKey: 'experiences.categories.somos-raices',
        order: 5,
        applicableFormat: 'track',
        backgroundImageUrl: '/media/public/themes/somos-raices-background.jpg',
      },
      {
        key: 'birds',
        labelKey: 'experiences.categories.birds',
        order: 1,
        applicableFormat: 'track',
        backgroundImageUrl: null,
      },
      {
        key: 'community',
        labelKey: 'experiences.categories.community',
        order: 3,
        applicableFormat: 'track',
      },
    ];
    mockDb.then = vi.fn().mockImplementation((resolve) => Promise.resolve(rows).then(resolve));
    setDbClient(mockDb);

    const res = await app.request('/themes', {}, env);

    expect(res.status).toBe(200);
    const body = (await res.json()) as any[];
    expect(body[0].backgroundImageUrl).toBe(
      'http://localhost/media/public/themes/somos-raices-background.jpg',
    );
    expect(body[1].backgroundImageUrl).toBeNull();
    expect(body[2].backgroundImageUrl).toBeNull();
  });
});
