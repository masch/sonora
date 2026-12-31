[![Gentle AI Review](https://img.shields.io/badge/Gentle_AI_Review-Reviewed-brightgreen)](https://github.com/features/actions)

# Sonora

Universal Expo app targeting iOS, Android, and Web.

**Stack:** Expo SDK 57 · React Native 0.86 · TypeScript 6.0 · expo-router · Tailwind CSS v4 · Jest · Bun · Hono · Drizzle ORM · PostgreSQL

## Environments (Web Access)

### 🟢 Production

- **Mobile App (Web):** [https://sonoraderivapoeticas-team-sonora.expo.app](https://sonoraderivapoeticas-team-sonora.expo.app)
- **Admin Portal:** [https://sonora-admin.expo.app](https://sonora-admin.expo.app)
- **Smart App Link (Android / Web):** [https://sonora-api.sonora-api.workers.dev/app](https://sonora-api.sonora-api.workers.dev/app)
- **App QR Code Generator:** [https://sonora-api.sonora-api.workers.dev/app/qr](https://sonora-api.sonora-api.workers.dev/app/qr)

<p align="center">
  <a href="https://sonora-api.sonora-api.workers.dev/app">
    <img src="./docs/assets/sonora-app-qr.svg" width="180" height="180" alt="Sonora App QR Code" />
  </a>
  <br />
  <sub>Scan to open Sonora (Google Play on Android / Web on other devices)</sub>
</p>

### 🟡 Staging (Preview builds)

- **Mobile App (Web):** [https://sonoraderivapoeticas-team-sonora--staging.expo.app](https://sonoraderivapoeticas-team-sonora--staging.expo.app)
- **Admin Portal:** [https://sonora-admin--staging.expo.app](https://sonora-admin--staging.expo.app)

## Prerequisites

- [bun](https://bun.sh) — package manager
- `make` — build tool (comes with macOS/Linux)
- [gga](https://github.com/enzonotario/gga) (optional) — AI code review

```bash
# Install gga (if not installed)
bun install -g gga
```

## Setup

```bash
make install
```

This runs `bun install` and configures the git pre-commit hook.

> **Note:** Always use `make install` for setup. Running `bun install` directly will not configure the git hook.

## Development

```bash
make          # or make start — Expo dev server (platform picker)
make dev-web  # Expo dev server for web
make dev-ios  # Expo dev server for iOS
make dev-android # Expo dev server for Android
```

## Adding a new experience (track / "pausa sonora")

Adding a track is data only: audio and cover live in R2, and the row ships through the API seed. No new mobile or web build is needed as long as the experience uses an existing format, theme and credit role.

### 1. Upload the audio (private bucket)

The seed `audioUrl` is the object key in R2, not a URL. Upload the MP3 under `experiences/<slug>.mp3`:

```bash
# staging first
make api-upload-audio-staging FILE="/path/to/audio.mp3" KEY="experiences/<slug>.mp3"

# production
make api-upload-audio-production FILE="/path/to/audio.mp3" KEY="experiences/<slug>.mp3"
```

The target prompts for `ADMIN_API_KEY` (or reads it from the environment) and calls `POST /audio/upload`.

### 2. Upload the cover (public bucket)

1. Put the JPG under `assets/content-images/experiences/covers/tracks-<slug>-cover.jpg` using a descriptive file name.
2. Upload the content images to the public bucket:

```bash
make api-upload-content-images-staging
make api-upload-content-images-production
```

Covers are served from `/media/public/experiences/covers/<file>.jpg` and cached for offline use together with the audio download. Uploads use `Cache-Control: public, max-age=0, must-revalidate`: replacing an image means overwriting the same file and running the upload target again, with no database change.

### 3. Add the experience to the base seed

Add an entry to the `tracks` array in `apps/api/src/db/seed-data.ts`:

```ts
{
  id: '<stable-uuid-v4>',
  slug: 'pausa-sonora-rio',
  title: 'Pausa sonora del río',
  description: 'Place or voice name',
  format: 'track',
  themeKey: 'community', // existing theme: birds, landscapes, community, onboarding, somos-raices, umepay-archivos
  audioUrl: 'experiences/pausa-sonora-rio.mp3', // same KEY uploaded in step 1
  durationSeconds: 180,
  latitude: -32.2115,
  longitude: -64.7385,
  free: true, // paid: free: false, price in minor units, currency: 'ARS'
  imageUrl: experienceCoverUrl('tracks-pausa-sonora-rio-cover'),
  geofenceBypassable: false,
  geoMode: 'formatDefaultRadius',
  radiusMeters: null,
  published: true,
  order: 11, // display order within the theme/list
  credits: [
    // optional; roles must exist in packages/shared/src/locales/{es,en}.ts
    { role: 'text', names: 'Author Name' },
    { role: 'voiceover', names: 'Voice Name' },
  ],
},
```

Notes:

- `id` and `slug` must be unique. The seed upserts by `id`, so keep it stable after the first deploy.
- Prices are stored as integers in minor units (e.g. `$15.000` is `1500000`).
- Adding a **new theme** requires a `defaultThemes` entry plus `experiences.categories.<key>` translations in `packages/shared/src/locales/{es,en}.ts`, which does require an app build.
- A **new credit role** needs a label in `packages/shared/src/locales/{es,en}.ts`. Reusing existing themes and roles keeps the change data-only.

### 4. Apply the seed

```bash
# local Postgres (runs migrations + base seed)
make api-db-seed

# staging (base + staging-only data)
make api-db-seed-staging

# production
make api-db-seed-production
```

The production API deploy workflow also runs migrations and the base seed automatically, so deploying the API is enough to publish a seed row.

### 5. Verify

- Run the API suite: `cd apps/api && bun run test` (update count/order expectations if the new track belongs to a theme asserted in tests, such as `umepay-archivos`).
- `GET /experiences` with an `X-Device-Id` header returns the track with an absolute `imageUrl`.
- In the app the track appears under its theme with its cover; downloading it caches audio and cover for offline use.

## Makefile targets

Run `make help` for the complete list of targets. The most common ones:

| Target           | Description                                                    |
| ---------------- | -------------------------------------------------------------- |
| **Setup**        |                                                                |
| `install`        | Install workspace dependencies + configure git hooks           |
| **Dev server**   |                                                                |
| `start`          | Launch Expo dev server (default)                               |
| `dev-web`        | Expo dev server for web                                        |
| `dev-ios`        | Expo dev server for iOS                                        |
| `dev-android`    | Expo dev server for Android (Expo Go)                          |
| `start-wrangler` | Dev server pointing to local wrangler (port 8787)              |
| `start-staging`  | Dev server pointing to remote staging API                      |
| **Admin**        |                                                                |
| `admin-dev`      | Launch Admin Web dev server                                    |
| **Common tasks** |                                                                |
| `test`           | Run all tests                                                  |
| `lint`           | Run ESLint across all workspaces                               |
| `typecheck`      | TypeScript type checks                                         |
| `validate`       | Full development gate (format → test → lint → typecheck → gga) |
| `help`           | Print all targets                                              |

### Validation pipeline

A **git pre-commit hook** (`.githooks/pre-commit`) runs on every commit and executes these checks:

1. **format-check** — Prettier checks formatting; auto-fixes and stages files if needed
2. **test-ci, lint, typecheck** — run concurrently through Turborepo (each cached), with a fail-fast gate: the first failure rejects the commit after the in-flight checks finish
3. **doctor-ci** — React Doctor audit
4. **deps-check** — catalog/literal dependency drift check
5. **expo-doctor** — Expo dependency compatibility check (non-blocking — known false positives with Bun)
6. **gga** — AI code review on staged files

If any blocking step fails, the commit is rejected.

The `validate` target (`make validate`: `format-staged` → `lint` → `typecheck` → `doctor-ci` → `test` → `gga`) can be run manually for the same development gate. `make test-scripts` additionally runs the shell suites that pin the env-loader contract. For a quick local signal after touching one file, run its workspace suite directly (for example `cd apps/api && bun run test`); Bun and the Turborepo cache make the full suites fast enough that no per-file selection step is needed.

## Project structure

```text
sonora/
├── apps/
│   ├── mobile/          # Expo mobile app (iOS, Android, Web)
│   │   └── src/
│   │       ├── app/           # expo-router file-based routes
│   │       ├── components/    # Reusable UI components
│   │       ├── config/        # App configuration
│   │       ├── constants/     # App constants
│   │       ├── data/          # Static data
│   │       ├── hooks/         # Custom React hooks
│   │       ├── i18n/          # Internationalization
│   │       ├── services/      # API service layer
│   │       ├── storage/       # Local storage
│   │       ├── store/         # State management (Zustand)
│   │       ├── tw/            # Tailwind utility components
│   │       ├── types/         # TypeScript type definitions
│   │       ├── utils/         # Utility functions
│   │       ├── __tests__/     # Test suites
│   │       └── global.css     # Global styles
│   ├── __mocks__/             # Jest mocks (react-i18next, reanimated, etc.)
│   ├── api/                   # Hono backend (Cloudflare Workers + Neon)
│   │   └── src/
│   │       ├── db/            # Drizzle ORM schema & migrations
│   │       ├── lib/           # Library code (HttpClient, etc.)
│   │       ├── middleware/    # Hono middleware
│   │       ├── payments/      # MercadoPago integration
│   │       ├── routes/        # API route handlers
│   │       ├── scripts/       # Utility scripts
│   │       ├── utils/         # Utility functions
│   │       ├── index.ts       # Worker entry point
│   │       ├── server.local.ts
│   │       └── __tests__/     # Test suites
│   └── admin/                 # Admin web portal (Expo)
│       └── src/
│           ├── app/           # expo-router routes
│           ├── components/    # UI components
│           ├── config/
│           ├── constants/
│           ├── hooks/
│           ├── i18n/
│           ├── services/
│           └── tw/
├── packages/
│   └── shared/                # Shared types, utilities, constants
├── openspec/                  # SDD/gentle-ai artifacts
│   ├── changes/
│   ├── config.yaml
│   ├── designs/
│   ├── specs/
│   └── tasks/
├── docs/                      # Documentation
│   ├── admin_auth_architecture.md  # Admin Authentication & HttpOnly Cookie Architecture
│   └── payment_flow_architecture.md # Complete Payment Flow Architecture (Web, iOS, Android)
├── scripts/                   # Root-level utility scripts
├── scratch/                   # Temporary/scratch files
├── .githooks/
│   └── pre-commit             # Git pre-commit hook
├── .engram/
│   └── config.json
├── make/                      # Makefile includes (mobile, api, map, ci, deploy)
├── Makefile                   # Root: shared variables + includes + help
├── package.json               # Bun workspace root
├── bunfig.toml
└── renovate.json
```

## Documentation

- **[Admin Auth Architecture](docs/admin_auth_architecture.md)** — Admin portal HttpOnly cookie session management, environment-driven security (`SameSite`/`Secure`), and XSS immunity.
- **[Payment Flow Architecture](docs/payment_flow_architecture.md)** — Detailed sequence flows, Web vs Native redirection logic, SSOT app scheme resolution (`app-identifiers.json`), and Mercado Pago webhook synchronization.
- **[API Logging Redaction](docs/api_logging_redaction.md)** — How the API sanitizes request/response logging: shared redaction helper, allowlists, and the `ENABLE_API_LOGGING` toggle.
- **[Map Assets Pipeline](docs/map-assets-pipeline.md)** — How the base-map style reaches a device: the serve-time rewrite, and the `map-assets-fetch` / `api-upload-map-assets-*` / `map-assets-verify` steps that keep the self-hosted glyphs and sprite in the bucket, with when to re-run them and what breaks if one is skipped.
- **[Map Tiles](docs/map-tiles.md)** — What the published tiles actually carry (measured, per layer), why the map cannot show what OpenStreetMap shows, the three paths to change that with their real cost, and the reproducible planetiler spike that measures the middle one. The fork of the upstream profile that closes the gap, and why it is carried as patches, lives in **[scripts/map-tiles](scripts/map-tiles/README.md)**.

## API — Feedback Database

The backend API (`apps/api/`) stores feedback in Postgres. Two runtimes are supported: local development with Podman, and production on Cloudflare Workers with Neon.

### Local setup

```bash
# 1. Start Postgres via Podman
make api-db-up

# 2. Generate and apply the initial migration
make api-db-migrate

# 3. Start the local Hono server (port 3000)
make api-dev-local

# 4. Test it
curl -X POST http://localhost:3000/feedback \
  -H 'Content-Type: application/json' \
  -d '{"tripId":"trip-1","message":"Great trail!","idempotencyKey":"key-1","createdAt":"2026-06-03T00:00:00.000Z"}'

# 5. Open a psql shell to inspect data
make api-db-shell

# 6. Stop Postgres when done
make api-db-down
```

### Production setup (Neon + Cloudflare Workers)

```bash
# 1. Create a Neon Postgres project (https://neon.tech)
#    Copy the connection string (starts with postgres://...)

# 2. Generate and apply the migration locally first
make api-db-migrate

# 3. Set the Neon connection string as a Worker secret
cd apps/api && npx wrangler secret put NEON_DATABASE_URL
# Paste the connection string when prompted

# 4. Deploy the API to Cloudflare Workers
make api-deploy
```

The Worker reads `DB_ADAPTER=neon` from `wrangler.toml` and connects via `@neondatabase/serverless` HTTP driver automatically.

### Makefile targets (database)

| Target            | Description                                  |
| ----------------- | -------------------------------------------- |
| `api-db-up`       | Start Postgres container (Podman)            |
| `api-db-down`     | Stop Postgres container                      |
| `api-db-generate` | Generate a Drizzle migration from schema     |
| `api-db-migrate`  | Generate + apply pending migrations          |
| `api-db-studio`   | Launch Drizzle Studio (GUI database browser) |
| `api-db-shell`    | Open an interactive psql shell               |
| `api-dev-local`   | Run the API server locally with Postgres     |

## Group Trip Coupons

To create or update a group trip coupon for an experience, use the `api-create-coupon-staging` (or `api-create-coupon-production`) Makefile target:

```bash
make api-create-coupon-staging \
  ADMIN_API_KEY="<staging-admin-key>" \
  EXP_ID="a23baa7e-2c82-472f-9241-4f23e00c1732" \
  EMAIL="test@sonora.org" \
  STARTS="2026-10-09T00:18:00-03:00" \
  EXPIRES="2026-10-12T00:00:00-03:00" \
  NOTES="Viaje Grupal Bosque domingo 2026-10-09" \
  MAX=3
```

| Parameter       | Required | Description                                                                                  |
| --------------- | -------- | -------------------------------------------------------------------------------------------- |
| `ADMIN_API_KEY` | Yes      | Admin API key for the target environment (same key used to log into the Admin portal)        |
| `EXP_ID`        | Yes      | Experience UUID (e.g. `a23baa7e-2c82-472f-9241-4f23e00c1732` for _Deriva del bosque al río_) |
| `EMAIL`         | Yes      | User email                                                                                   |
| `STARTS`        | Yes      | ISO 8601 start date/time (accepts local offset like `-03:00` or UTC `Z`, auto-normalized)    |
| `EXPIRES`       | Yes      | ISO 8601 expiry date/time                                                                    |
| `NOTES`         | Yes      | Description or group reference                                                               |
| `MAX`           | No       | Max downloads/devices allowed (defaults to `1`)                                              |

## Home Sections

The home menu is a list of cards rendered from `apps/mobile/src/constants/home-sections.ts`. The server can hide any of them through `HOME_HIDDEN_SECTIONS`, a compiled constant in `apps/api/src/config/home.ts` published in the `/config` payload as `home.hiddenSections`.

It is a **blocklist**: empty means every card is shown, so a stale cache, an unreachable API or a payload this build cannot parse can never empty the home. Add an id to hide a card, remove it to bring the card back, and deploy the API.

| Section id              | Card                                 |
| ----------------------- | ------------------------------------ |
| `derivas`               | Derivas (trip list)                  |
| `pausas-sonoras`        | Pausa sonora (track list)            |
| `theme-somos-raices`    | Somos Raíces (theme list)            |
| `theme-umepay-archivos` | Umepay Archivos (theme list)         |
| `local-messages`        | Local messages (behind a build flag) |

The id vocabulary lives in `packages/shared/src/home.ts` and is enforced by the config schema, so a typo fails the build instead of silently hiding nothing. Hiding a card never removes the screen behind it: the route, the tab and the list keep working.

## App Version Check

The app enforces a minimum version via remote config. On `init()`, the store fetches config from the API, compares the installed version (from `app.config.ts` → `Constants.expoConfig.version`) against the server's `minimumVersion`, and sets a `versionStatus` that drives conditional UI.

### States

| Status  | UI                                                           | Condition                                                                    |
| ------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| `ok`    | Normal app                                                   | Installed version >= minimum version                                         |
| `warn`  | `UpdateWarningBanner` (non-blocking, dismissible)            | Installed version < minimum, `blockOlderVersions=false`                      |
| `block` | `UpdateRequiredModal` (blocking — full-screen, no dismissal) | Installed version < minimum, `blockOlderVersions=true` (and no active grace) |

### Grace period

When `blockOlderVersions=true`, a grace period can downgrade `block` → `warn` for a window defined by the server:

```text
now >= GRACE_PERIOD_START && now < GRACE_PERIOD_END  →  warn (downgraded)
otherwise                                               block
```

- Grace period is **server-authoritative** — dates are ISO 8601 strings compared server-side, and the result is included in the API response. Client does not compute grace.
- If `GRACE_PERIOD_START` or `GRACE_PERIOD_END` is missing, no grace is applied.

### API environment variables

Set these on the Cloudflare Worker (`[vars]` in `wrangler.toml` or `wrangler.secret.toml`, or `wrangler secret put`):

| Variable               | Default  | Description                                                      |
| ---------------------- | -------- | ---------------------------------------------------------------- |
| `MINIMUM_APP_VERSION`  | `0.0.0`  | Semver minimum required version. Set to `0.0.0` to disable check |
| `BLOCK_OLDER_VERSIONS` | `false`  | When `true`, below-minimum users see a blocking modal            |
| `GRACE_PERIOD_START`   | _(none)_ | ISO date start of grace window (e.g. `2026-06-25`)               |
| `GRACE_PERIOD_END`     | _(none)_ | ISO date end of grace window (e.g. `2026-07-10`)                 |

> **Note:** `MINIMUM_APP_VERSION=0.0.0` in dev bypasses the version check. In staging/production set it to the actual minimum.

### Manual testing

The app version is `1.0.0` (hardcoded in `app.config.ts`). To test each state, deploy the API with different `[vars]` in `wrangler.staging.toml`:

```bash
# 1. Deploy to staging
make api-deploy-staging

# 2. Run the app pointing to staging
make start-staging
```

**Case — `ok` (no banner, no modal):**

```toml
MINIMUM_APP_VERSION = "0.0.0"
```

**Case — `warn` (banner visible):**

```toml
MINIMUM_APP_VERSION = "2.0.0"
BLOCK_OLDER_VERSIONS = "false"
```

**Case — `block` (modal bloqueante):**

```toml
MINIMUM_APP_VERSION = "2.0.0"
BLOCK_OLDER_VERSIONS = "true"
```

**Case — grace (block downgraded to warn):**

```toml
MINIMUM_APP_VERSION = "2.0.0"
BLOCK_OLDER_VERSIONS = "true"
GRACE_PERIOD_START = "2026-06-25"
GRACE_PERIOD_END   = "2026-07-10"
```

> Set `GRACE_PERIOD_START` to yesterday and `GRACE_PERIOD_END` to tomorrow from today's date.

**Case — grace expired (back to block):**

```toml
MINIMUM_APP_VERSION = "2.0.0"
BLOCK_OLDER_VERSIONS = "true"
GRACE_PERIOD_START = "2026-06-01"
GRACE_PERIOD_END   = "2026-06-20"
```

Each change requires a redeploy: `make api-deploy-staging`.

## Platform support

| Platform | Target                     |
| -------- | -------------------------- |
| iOS      | Native via Expo dev client |
| Android  | Native via Expo dev client |
| Web      | Static output via Expo     |

## Dependency Management & Security

### Version pinning

All workspace `package.json` files use **exact pinned versions** (no `^`, `~`, or `*`). This ensures deterministic installs and lets Dependabot correctly identify advisory status.

**`scripts/pin-deps.ts`** is a one-time script that replaces any range specifier with the exact resolved version from `bun.lock`.

| When                                   | Why                                                                     | How             |
| -------------------------------------- | ----------------------------------------------------------------------- | --------------- |
| **Never in daily work**                | Renovate already creates PRs with exact versions (`rangeStrategy: pin`) | —               |
| **After a manual `bun add`**           | You added a dependency without an exact version                         | `make pin-deps` |
| **After editing package.json by hand** | You accidentally added a `^` or `*`                                     | `make pin-deps` |
| **When bootstrapping a new workspace** | To pin all new dependencies cleanly                                     | `make pin-deps` |

### Renovate

We use **Renovate Community Cloud** (free tier) for automated dependency updates. Configuration in `renovate.json`:

- `enabledManagers: ["bun"]` — Bun-only, won't interfere with other managers
- `rangeStrategy: "pin"` — updates use exact versions (no caret)
- `schedule: ["before 6am on Monday"]` — weekly
- `dependencyDashboard: true` — visibility into all pending updates

**Post-merge:** install the [Renovate GitHub App](https://github.com/apps/renovate) on the repository.

### Security audit

The `.github/workflows/security-audit.yml` workflow runs `bun audit` weekly (Monday 06:00 UTC) and supports manual execution via `workflow_dispatch`.

| Feature           | Detail                                                          |
| ----------------- | --------------------------------------------------------------- |
| Default threshold | `moderate` (configurable: low/moderate/high/critical)           |
| Output            | `$GITHUB_STEP_SUMMARY` with findings table                      |
| Issue creation    | Optional, only on `workflow_dispatch` with `create-issue: true` |
| Fallback          | If `bun audit --format=json` fails, parses plain text           |
