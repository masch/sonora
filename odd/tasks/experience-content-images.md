# Remote content images (experience covers + theme backgrounds)

**Feature**: `experience-content-images`
**Branch**: `feat/remote-content-images`
**Risk**: item 1 (data migration rewriting existing rows) and item 3 (API contract change consumed by mobile/web)

## Specs

- **S1** (L1, L3): Adding an experience or theme must not require a new mobile or web build. No experience cover or theme background image ships in the app bundle; those images are served from the API public media bucket by URL, addressed by content hash. Existing bundled images migrate to the bucket layout and the database/seed carry `imageUrl` / `backgroundImageUrl` instead of `imageKey`. Old installed clients need no compatibility.
- **S2** (L2): Content images are downloaded for offline use with the existing experience and theme downloads, and rendered from local storage when present, falling back to the remote URL otherwise.

## Tasks

- [x] T1 — Move the 18 cover images and the theme background to `assets/content-images/` with descriptive paths and add Makefile upload targets (S1) — route inline — commit: 9389f1e
- [x] T2 — Shared types, API schema/migration/seed/routes returning absolute `imageUrl` and `backgroundImageUrl`, plus 304 revalidation on `/media/public/:key` (S1) — route inline — commit: 9389f1e
- [x] T3 — Mobile renders remote URLs and deletes the bundled experience/theme images and `TRACK_IMAGES`/`THEME_BACKGROUNDS` (S1) — route inline — commit: 56febe9
- [x] T4 — Mobile offline image cache: download covers with experience downloads, theme background with theme download, render local when present on native and web (S2) — route inline — commit: 56febe9
- [x] T5 — Update/add tests and run API + mobile typecheck/lint/tests (S1, S2) — route inline — commit: 9389f1e, 56febe9

## Log

- **L1**: "hoy en día para agregar una experiencia nueva si bien se puede agregar por seed de forma dinamica, existen algunos recursos que tienen que viajar en la app nativa y en el bundle de react web como las imagenes, como puedo hace rpara que agregar agregar una expereincia y toda la cfg de la misma no requiera tener que subir una version mobile nueva>"
- **L2**: "quiero que las imagenes se decargen para el modo offline"
- **L3**: "reevlauemos, no quiero que esten más subidas en la app, deberiamos migrar la actuales al nuevo formato. no importa los clientes actaules, ya que se van a bajar la nueva version si o si"
- **L4** (decision): no backward compatibility with installed clients; scope is experience covers plus the one theme background image (app shell images such as logo and section backgrounds stay bundled); offline download hooks into the existing per-experience download manager and theme bulk download.
- **L5** (decision + evidence): the legacy `imageKey` manifest was removed after review; seed rows carry literal `/media/public/...` paths, and only the one-time 0023 backfill CASE keeps old keys. API: 60 files / 747 tests, typecheck and lint green. Mobile: 141 suites / 1375 tests, typecheck, lint and doctor 100/100 green. Both pre-commit runs passed all blocking checks (expo-doctor 17/21 non-blocking). Migration 0023 was verified structurally, not executed against a live Postgres.
