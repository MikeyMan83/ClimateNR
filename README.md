# ClimateNR

Versioned source of the **Climate** (room climate + WTW ventilation) Node-RED flow tab, extracted from a HeishaMoNR-based Node-RED instance (NR 5.0.1, dashboard DB1).

- `climate-tab.json` — complete flow tab `Climate`: 135 nodes = 134 flow nodes + tab node (v0.1.0 baseline: 114, byte-verified against the 2026-12-02 export; v0.2.0 genericized; v0.3.0 self-update + OWM consolidation; v0.4.0 updater hardening; v0.5.0 drop-in carry-over + pre-flight/rollback fixes — see [CHANGELOG.md](CHANGELOG.md)).
- `version.json` — tab version (semver); bumped on every change, recorded in [CHANGELOG.md](CHANGELOG.md). Same protocol as HeishamonNR-update-tab.
- `test/harness.js` — structural test harness; run `node test/harness.js` (currently 55/55 pass, incl. updater fixtures).

## Contents (what the tab does)

- Room sensors: 5x Shelly H&T (badkamer, slaapkamer, gym, 2e verdieping, kinderkamer) + Shelly Wall Display x2i (woonkamer) via MQTT; per-room temperature/humidity stored as `Climate.<Room>.Temperature/Humidity` globals.
- Weather: OpenWeatherMap (wind, sunrise/sunset, outside conditions).
- WTW ventilation control (`Sturing ventilatie`): humidity-delta driven (woonkamer vs badkamer), manual override via bathroom Z-Wave 4-button scenes and `home/ventilatie/override` MQTT, one-hour timer; commands to Z-Wave WTW endpoints.
- Power: Domoticz P1 consumption/production (`domoticz/out/Stroom`) — move candidate, see backlog.
- Influx egress ("Direct to Influx").

## HEAT-PUMP CRITICAL

This tab feeds the HeishaMoNR flow via 6 link outs into tab [WP Input]. Notably `Woonkamer Shelly HT Temp` (`bb68181089803dca`) drives the heat-pump RTC room-temperature input (`Domoticz_2_Room_Zone1_Temperature`). A broken deploy of this tab directly degrades heat-pump room control. The harness asserts these link contracts before every release.

## External dependencies (must exist on the target instance; local configs always win)

- MQTT broker config id `92e5b2c.00a8b5`.
- Dashboard ui_groups owned by SomfyNR: `11b8876a7b7e5539` (Input), `cdd6bc3a70d5012e` (Current State), `85e909c93386b7a6` (Chart), `a2e65bc36447190d` (Control). This tab's widgets (Windsnelheid chart/text, DeltaHum text, Humidity chart, 2 spacers) render on the shared `Zonneschermen` page.
- Link out targets in [WP Input] (HeishaMoNR package): `9d14f9dbabd85620` (Domoticz_6_Consumption), `25b5c6c2e35987ca` (Domoticz_5_Production), `865f73de46d93700` (Domoticz_4_Room_Humidity), `258b2cfa45727e1d` (Domoticz_3_Room_Temperature), `73bf30cdf65e98ac`, `7559389970f919c5` (Domoticz_2_Room_Zone1_Temperature consumers).
- Link out Wind (`f0556cd2fb75c2e1`), consumed by SomfyNR link in `c23caaad5005c3ce`. Its exported `.links` array is empty (asymmetric export): runtime wiring is the union of both link arrays and the editor heals the out side on import.

## Global context

Writes `Climate.*` (room temperatures/humidities, Ventilation.*, Outside, Humidity.Delta defaults). Consumers: SomfyNR (sunscreen logic reads `Climate.<Room>.Temperature`), WP Input via the link outs above.

## Deploy-time configuration

Since v0.2.0 the tab is genericized: house-specific values are placeholders, not literals. All node ids, wires and link contracts are unchanged (id-stable), so merging into the running flow by node id keeps every contract intact — but the placeholder values must be filled in at deploy time:

- `${INFLUXDB_TOKEN}` — InfluxDB write token (`Send Test Data` inject node headers).
- `${INFLUXDB_HOST}` / `${INFLUXDB_ORG}` / `${INFLUXDB_BUCKET}` — `Direct to Influx` http request URL. (The core http request node also honors `msg.url`/`msg.headers` overrides if you prefer setting them from `env` in a preceding node.)
- `${ZW_NODE_BATHROOM}` / `${ZW_DEVICE_BATHROOM_BUTTONS}` — Z-Wave bathroom 4-button scene topics.
- `${ZW_NODE_UTILITY}` / `${ZW_DEVICE_WTW}` — Z-Wave WTW switch topics.
- `CLIMATE_ADMIN_BASE` (env, optional) — Admin API base for the self-updater; defaults to `http://127.0.0.1:1880`.
- `CLIMATE_ADMIN_USER` / `CLIMATE_ADMIN_PASS` (env, optional) — adminAuth credentials for the self-updater; token kept in memory store only.

Never commit real values back into this repo; keep them in the instance (environment variables, credentials, or a non-committed config file).

## Import / merge model

This repo is the versioned source of the tab; merge into the running flow by node id. Node ids are unchanged from the source instance, so link in/out contracts with WP Input and SomfyNR keep working.

## Self-update from GitHub (since v0.3.0)

The tab updates itself from this repo, modeled on the HeishamonNR-update-tab pattern (in-flow Admin API, no scripts/SSH). Two buttons on the shared `Zonneschermen` dashboard page:

- **Check for updates** — fetches `version.json` via the GitHub API and compares with the installed version (boot inject `clu0002` carries the local version; bump it with every release, the harness cross-checks it against `version.json`). Result in the **Update status** text.
- **Update from GitHub** — downloads `climate-tab.json` from the pinned raw URL, validates it (JSON array, unique ids, tab node `4158a6db1a01f479` present), merges into the running flows **by node id** via the Admin API (`GET /flows`, palette pre-flight via `GET /nodes`, atomic `POST /flows` with rev conflict check), reports via toast. v0.4.0 adds a pre-update snapshot (memory store) and a **[Rollback last update]** button that re-deploys it. v0.5.0 makes the merge a true drop-in: **carry-over** keeps every locally-filled value where the repo ships a `${...}` placeholder (code fields `func`/`info`/`template` always come from the repo), the deploy toast reports carried values and any unfilled placeholders, the pre-flight no longer refuses on the editor constructs `tab`/`group` (fixed, see CHANGELOG), and the rollback snapshot is a deep copy instead of an alias of the merged array (fixed, see CHANGELOG). Nodes removed from the repo (e.g. `f158f20182dfa7d7` in v0.3.0) must be deleted manually on the instance after merge.

Security model: repo URL pinned; Admin API base is loopback by default (`CLIMATE_ADMIN_BASE` env override); adminAuth credentials only from `CLIMATE_ADMIN_USER`/`CLIMATE_ADMIN_PASS` env vars; bearer token and downloaded tab live only in the memory context store. Nothing credential-like is committed.

## Backlog

1. Domoticz P1 power (Stroom) — move to its own tab/repo (candidate).
2. Split the shared `Zonneschermen` dashboard page with SomfyNR.
3. The Humidity Delta dashboard input currently lives on the SomfyNR tab (trio documented in its README); move it here in a future release.

## Test

`node test/harness.js` — structural assertions: tab node id/label, unique ids, wires stay in-tab, link contracts (incl. the 6 WP Input feeds), config-id allowlists, no subflow instances, version.json semver. Plus updater fixtures since v0.5.0: `clu0002` local version cross-checked against `version.json`, and the REAL `clu0046` merge (carry-over, snapshot deep-copy), `clu0052` palette pre-flight and `clu0048` result code executed against filled-instance fixtures.
