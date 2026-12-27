# Theme bulk download

Bulk offline download for themes in `somos-raices` and `umepay-archivos`.

## Specs

- S1: "the download all is working, but why the download prerequsities to download is not working?
  the rules to play an experience depending of the type: You need to be within 80 km of the starting point to listen to this deriva. Current distance: 768 km."
  The bulk download must enforce the same geofence prerequisite as an individual download before enqueuing any track.

## Tasks

- T1 | S1 | worker | Enforce geofence gating on the theme bulk download (prompt accept path) using the same blocked/warning semantics as the per-track download.
- T2 | S1 | worker | Address CodeRabbit review findings on PR #742: bound size probes, geofence-gate retries, gate the status modal to the focused theme route, check cancellation before starting the native download, and release blob URLs from cancelled web attempts.
- T3 | S1 | worker | Unify geofence prerequisite logic in one shared module so detail playback guard and theme bulk download (and future restrictions) use a single implementation.
- T4 | S1 | inline | Unify track storage paths and web cache keys in one shared module used by download store, download hook and theme download checks; switch storage to `experiences/` paths and rename `trackId` identifiers to `experienceId`.

## Log

- L1 (user): "the download all is working, but why the download prerequsities to download is not working?
  the rules to play an experience depending of the type: You need to be within 80 km of the starting point to listen to this deriva. Current distance: 768 km."
