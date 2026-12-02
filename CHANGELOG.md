# Changelog

## 0.1.0 - 2026-12-02

- Baseline extracted from flows export 2026-12-02. First working extraction: 1:1, node ids unchanged; refactors deliberately deferred so the baseline stays reviewable.
- `climate-tab.json`: 114 nodes = 113 flow nodes on tab `Climate` + tab node.
- Byte-verified: sha256 of the extraction matches the source instance export anchors.
- Link contracts documented and harness-asserted: 6 link outs into the HeishaMoNR [WP Input] tab (including the heat-pump RTC room-temperature feed from `Woonkamer Shelly HT Temp`), and the Wind link out consumed by SomfyNR.
- Added `test/harness.js` structural harness.

## 0.2.0 - 2026-12-02

- First genericization sweep (id-stable: all node ids, wires and link contracts unchanged; node count still 114, harness green):
  - Removed live InfluxDB token from the `Send Test Data` inject node; now a `${INFLUXDB_TOKEN}` placeholder.
  - Removed internal InfluxDB host/org/bucket from the `Direct to Influx` http request node; now `${INFLUXDB_HOST}` / `${INFLUXDB_ORG}` / `${INFLUXDB_BUCKET}` placeholders.
  - Genericized Z-Wave topics that exposed house layout (`Badkamer`/`Meterkast` node and device names) into `${ZW_*}` placeholders.
- House-specific values must be supplied at deploy time; see README "Deploy-time configuration".
