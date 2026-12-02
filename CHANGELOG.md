# Changelog

All notable changes to the `Climate` tab are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the tab version in `version.json` follows [Semantic Versioning](https://semver.org/).

## [0.2.0] - 2026-12-02

### Security
- Removed a live InfluxDB write token that was committed in v0.1.0 (`Send Test Data` inject node). The token was exposed in a public repository and must be treated as leaked: rotate/revoke it in InfluxDB. Repository history was rewritten to purge the token from all commits.

### Changed
- First genericization sweep, id-stable (all node ids, wires and link contracts unchanged; node count still 114; harness green):
  - `Direct to Influx` http request URL: internal host/org/bucket replaced with `${INFLUXDB_HOST}` / `${INFLUXDB_ORG}` / `${INFLUXDB_BUCKET}` placeholders.
  - `Send Test Data` inject headers: token replaced with `${INFLUXDB_TOKEN}` placeholder.
  - Z-Wave topics exposing house layout (bathroom button node/device, utility-closet WTW node/device) replaced with `${ZW_*}` placeholders.
- House-specific values are now supplied at deploy time; see README "Deploy-time configuration".

### Removed
- Full flows export file from the repository and from all of git history.

## [0.1.0] - 2026-12-02

### Added
- Baseline extraction of the `Climate` tab from the 2026-12-02 flows export: 114 nodes = 113 flow nodes on tab `Climate` + tab node, node ids unchanged, byte-verified against the source instance.
- `test/harness.js` structural harness: tab id/label, unique ids, in-tab wires, link contracts (6 link outs into HeishaMoNR [WP Input], incl. the heat-pump RTC room-temperature feed, plus the Wind link out consumed by SomfyNR), config-id allowlists, no subflow instances, semver check on `version.json`.
- README with contents, external dependencies, global-context contract, backlog, and import/merge model.
