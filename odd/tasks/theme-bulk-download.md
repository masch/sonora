# Theme bulk download

Bulk offline download for themes in `somos-raices` and `umepay-archivos`.

## Specs

- S1: "the download all is working, but why the download prerequsities to download is not working?
  the rules to play an experience depending of the type: You need to be within 80 km of the starting point to listen to this deriva. Current distance: 768 km."
  The bulk download must enforce the same geofence prerequisite as an individual download before enqueuing any track.

## Tasks

- T1 | S1 | worker | Enforce geofence gating on the theme bulk download (prompt accept path) using the same blocked/warning semantics as the per-track download.

## Log

- L1 (user): "the download all is working, but why the download prerequsities to download is not working?
  the rules to play an experience depending of the type: You need to be within 80 km of the starting point to listen to this deriva. Current distance: 768 km."
