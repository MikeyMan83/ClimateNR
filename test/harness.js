#!/usr/bin/env node
'use strict';
/* ClimateNR structural harness.
 * Asserts the invariants of the climate-tab.json flow export before release.
 * HEAT-PUMP CRITICAL: the link outs into the HeishaMoNR [WP Input] tab (incl. the
 * RTC room-temperature feed from "Woonkamer Shelly HT Temp") are asserted here.
 * Run from the repo root: node test/harness.js
 * v0.5.1: also asserts the updater catch node (clu0062 scoped to the six http
 * nodes) and its reporter, the WTW state topic placeholder, the download
 * cache-buster, and that clu-bootstrap.json stays an exact, internally-wired,
 * placeholder-free subset of the pinned tab.
 * v0.5.2: also asserts the Shelly/Domoticz topic sweep (every shellies/ and
 * domoticz/out/ mqtt-in topic is placeholderized; domoticz/in stays literal as
 * the house-independent Domoticz command topic), that the two Wall Display
 * device spellings keep distinct placeholder names (do not "fix" them into one:
 * both live values must carry over byte-identically until the real hostname is
 * verified on the device), and that carry-over against a pre-sweep instance
 * (v0.5.1 literals) returns exactly those literals.
 */
const fs = require('fs');
const path = require('path');

const CFG = {
  harnessName: 'ClimateNR harness',
  tabFile: 'climate-tab.json',
  totalNodes: 137,
  tabNodes: 136,               // flow nodes with z == tabId
  tabId: '4158a6db1a01f479',
  tabLabel: 'Climate',
  allowedGroups: ['11b8876a7b7e5539', 'cdd6bc3a70d5012e', '85e909c93386b7a6', 'a2e65bc36447190d'], // owned by SomfyNR
  allowedBrokers: ['92e5b2c.00a8b5'],
  allowedServers: [],
  linkOutTargets: [ // link in node ids on the HeishaMoNR [WP Input] tab
    '9d14f9dbabd85620', // Domoticz_6_Consumption   <- P1 verbruik
    '25b5c6c2e35987ca', // Domoticz_5_Production   <- P1 levering
    '865f73de46d93700', // Domoticz_4_Room_Humidity
    '258b2cfa45727e1d', // Domoticz_3_Room_Temperature
    '73bf30cdf65e98ac', // Domoticz_3_Room_Temperature (2nd consumer)
    '7559389970f919c5', // Domoticz_2_Room_Zone1_Temperature (RTC feed)
  ],
  knownEmptyLinkOuts: ['f0556cd2fb75c2e1'], // Link Out Wind: .links empty in export, healed by editor on import
  criticalLinkOuts: [
    { id: 'bb68181089803dca', targets: ['258b2cfa45727e1d', '73bf30cdf65e98ac'] }, // Woonkamer Shelly HT Temp
  ],
};

let pass = 0, fail = 0;
const failures = [];
function check(cond, msg) { if (cond) pass++; else { fail++; failures.push(msg); } }

const root = path.join(__dirname, '..');
const tabPath = path.join(root, CFG.tabFile);
check(fs.existsSync(tabPath), `missing ${CFG.tabFile}`);
const nodes = JSON.parse(fs.readFileSync(tabPath, 'utf8'));

// --- shape ---
check(Array.isArray(nodes), 'tab file is not a JSON array');
check(nodes.length === CFG.totalNodes, `node count ${nodes.length} != ${CFG.totalNodes}`);

const byId = new Map();
let dup = 0;
for (const n of nodes) {
  if (byId.has(n.id)) dup++;
  byId.set(n.id, n);
}
check(dup === 0, `duplicate node ids: ${dup}`);

// --- tab node ---
const tabNode = byId.get(CFG.tabId);
check(!!tabNode, 'tab node missing');
check(tabNode && tabNode.type === 'tab', 'tab node has wrong type');
check(tabNode && tabNode.label === CFG.tabLabel, `tab label "${tabNode && tabNode.label}" != "${CFG.tabLabel}"`);
const onTab = nodes.filter(n => n.z === CFG.tabId);
check(onTab.length === CFG.tabNodes, `flow nodes on tab: ${onTab.length} != ${CFG.tabNodes}`);

// --- wires stay inside the tab ---
const wireStrays = [];
for (const n of onTab) {
  for (const w of (n.wires || [])) {
    for (const target of w) {
      if (!byId.has(target)) wireStrays.push(`${n.id} -> ${target}`);
    }
  }
}
check(wireStrays.length === 0, `wire targets outside tab set: ${wireStrays.join(', ')}`);

// --- no dashboard ownership: widgets live on SomfyNR's groups ---
check(nodes.filter(n => n.type === 'ui_tab').length === 0, 'unexpected ui_tab node');
check(nodes.filter(n => n.type === 'ui_group').length === 0, 'unexpected ui_group node');
const groupRefs = new Set(nodes.map(n => n.group).filter(Boolean));
for (const gref of groupRefs) {
  check(CFG.allowedGroups.includes(gref), `widget group ${gref} not in the SomfyNR-owned allowlist`);
}

// --- config node references ---
const brokerRefs = new Set(nodes.map(n => n.broker).filter(Boolean));
for (const b of brokerRefs) check(CFG.allowedBrokers.includes(b), `unexpected broker config ${b}`);
const serverRefs = new Set(nodes.map(n => n.server).filter(Boolean));
for (const s of serverRefs) check(CFG.allowedServers.includes(s), `unexpected server config ${s}`);

// --- no subflow instances ---
const subflows = nodes.filter(n => (n.type || '').startsWith('subflow'));
check(subflows.length === 0, `subflow instances present: ${subflows.map(n => n.id).join(', ')}`);

// --- link contracts (HEAT-PUMP CRITICAL) ---
const linkOuts = nodes.filter(n => n.type === 'link out');
check(nodes.filter(n => n.type === 'link in').length === 0, 'unexpected link in nodes');
const allTargets = new Set();
for (const lo of linkOuts) {
  for (const t of (lo.links || [])) allTargets.add(t);
}
const missing = CFG.linkOutTargets.filter(t => !allTargets.has(t));
check(missing.length === 0, `WP Input link targets missing: ${missing.join(', ')}`);
const extra = [...allTargets].filter(t => !CFG.linkOutTargets.includes(t));
check(extra.length === 0, `unexpected link targets: ${extra.join(', ')}`);
for (const e of CFG.knownEmptyLinkOuts) {
  const lo = byId.get(e);
  check(!!lo && lo.type === 'link out', `known link out ${e} missing`);
  check(!!lo && (lo.links || []).length === 0, `known link out ${e} should have empty .links in export`);
}
for (const c of CFG.criticalLinkOuts) {
  const lo = byId.get(c.id);
  check(!!lo && lo.type === 'link out', `critical link out ${c.id} missing`);
  if (lo) {
    for (const t of c.targets) {
      check((lo.links || []).includes(t), `critical link out ${c.id} does not target ${t}`);
    }
  }
}

// --- repo hygiene ---
check(fs.existsSync(path.join(root, 'README.md')), 'README.md missing');
check(fs.existsSync(path.join(root, 'CHANGELOG.md')), 'CHANGELOG.md missing');
const versionFile = path.join(root, 'version.json');
check(fs.existsSync(versionFile), 'version.json missing');
if (fs.existsSync(versionFile)) {
  const v = JSON.parse(fs.readFileSync(versionFile, 'utf8')).version;
  check(/^\d+\.\d+\.\d+(-[A-Za-z0-9.]+)?$/.test(v || ''), `version "${v}" is not semver`);
}

// --- updater: local version marker (clu0002) must match version.json ---
const repoVersion = fs.existsSync(versionFile)
  ? JSON.parse(fs.readFileSync(versionFile, 'utf8')).version : null;
check(!!repoVersion, 'version.json unreadable');
const cluBoot = byId.get('clu0002');
check(!!cluBoot && cluBoot.type === 'inject', 'clu0002 boot inject missing');
const cluVer = cluBoot ? ((cluBoot.props || []).find(p => p.p === 'payload') || {}).v : null;
check(cluVer === repoVersion, `clu0002 local version "${cluVer}" != version.json "${repoVersion}"`);

// --- updater: catch node (v0.5.1) ---
const catchN = byId.get('clu0062');
check(!!catchN && catchN.type === 'catch', 'clu0062 catch node missing or wrong type');
if (catchN) {
  const expectedScope = ['clu0011', 'clu0041', 'clu0043', 'clu0045', 'clu0047', 'clu0051'];
  check(JSON.stringify(catchN.scope) === JSON.stringify(expectedScope),
    `clu0062 scope ${JSON.stringify(catchN.scope)} != the updater's six http nodes`);
  check(catchN.uncaught === false, 'clu0062 must not catch uncaught errors');
  check(JSON.stringify(catchN.wires || []) === JSON.stringify([['clu0063']]), 'clu0062 not wired to clu0063');
}
const repN = byId.get('clu0063');
check(!!repN && repN.type === 'function', 'clu0063 reporter missing or wrong type');
if (repN) {
  check(JSON.stringify(repN.wires || []) === JSON.stringify([['clu0049']]), 'clu0063 not wired to the toast');
  let repFn;
  try { repFn = new Function('msg', repN.func + '\n'); }
  catch (e) { check(false, 'clu0063 does not parse: ' + e.message); }
  if (repFn) {
    const out = repFn({ error: { message: 'connect ECONNREFUSED', source: { id: 'clu0045', name: 'GET /flows (admin API)' } } });
    check(String(out.payload).indexOf('Updater HTTP error') !== -1 &&
          String(out.payload).indexOf('GET /flows (admin API)') !== -1 &&
          String(out.payload).indexOf('Nothing was deployed') !== -1,
      'clu0063 reporter must name the failed node and state nothing was deployed');
  }
}

// --- updater: cache-buster on the pinned download URL (v0.5.1) ---
const dlN = byId.get('clu0040');
check(!!dlN, 'clu0040 download prep missing');
if (dlN) {
  check(dlN.func.includes('?t=') && dlN.func.includes('Math.floor(Date.now()/1000)'),
    'clu0040 must cache-bust the raw GitHub URL');
}

// --- WTW state topic placeholderized (v0.5.1) ---
const wtwN = byId.get('a51fd090f7fd4828');
check(!!wtwN && wtwN.type === 'mqtt in', 'a51fd090f7fd4828 WTW state node missing');
if (wtwN) {
  check(wtwN.topic === 'zwave/${ZW_NODE_UTILITY}/${ZW_DEVICE_WTW}/1/targetValue',
    `WTW state topic "${wtwN.topic}" must be placeholderized (carry-over protected)`);
}

// --- Shelly + Domoticz topic sweep (v0.5.2) ---
const SWEEP = {
  'ef140ae02043d52d': 'shellies/${SHELLY_HT_BADKAMER}/status/humidity:0',
  '0fea65c5eb2f81b4': 'shellies/${SHELLY_HT_BADKAMER}/status/temperature:0',
  'f381c58476d5a0df': 'shellies/${SHELLY_HT_SLAAPKAMER}/status/humidity:0',
  'a81cab6a8d89b57d': 'shellies/${SHELLY_HT_SLAAPKAMER}/status/temperature:0',
  'f9065e74cc4c2b68': 'shellies/${SHELLY_HT_GYM}/status/humidity:0',
  '6c1c9b2996ba9572': 'shellies/${SHELLY_HT_GYM}/status/temperature:0',
  '8902af02c2873af1': 'shellies/${SHELLY_HT_2EVERDIEPING}/status/humidity:0',
  '7958de4eeea7b1d2': 'shellies/${SHELLY_HT_2EVERDIEPING}/status/temperature:0',
  'eca781ae2315324d': 'shellies/${SHELLY_HT_KINDERKAMER}/status/humidity:0',
  '81a10e4de0328a2a': 'shellies/${SHELLY_HT_KINDERKAMER}/status/temperature:0',
  'be95e62d3b512ecc': 'shellies/${SHELLY_WD_WOONKAMER_HUM}/status/humidity:0',
  '2ea7d0b5ec0b9dfe': 'shellies/${SHELLY_WD_WOONKAMER}/status/temperature:0',
  '6083b042d1bf2092': 'shellies/${SHELLY_WD_WOONKAMER}/status/thermostat:0',
  '75764cbd8030347a': 'domoticz/out/${DOMOTICZ_DEVICE_STROOM}',
};
for (const [id, topic] of Object.entries(SWEEP)) {
  const n = byId.get(id);
  check(!!n && n.type === 'mqtt in', `sweep node ${id} missing or not an mqtt in`);
  if (n) check(n.topic === topic, `sweep node ${id} topic "${n.topic}" != "${topic}"`);
}
// sweep completeness: no shellies/ or domoticz/out/ literal may ship in an mqtt-in topic
const sweepRe = /\$\{[^}]*\}/;
const literalSensors = nodes.filter(n => n.type === 'mqtt in' &&
  (/^shellies\//.test(n.topic || '') || /^domoticz\/out\//.test(n.topic || '')) && !sweepRe.test(n.topic || ''));
check(literalSensors.length === 0,
  `unswept literal sensor topic(s): ${literalSensors.map(n => n.id + '=' + n.topic).join(', ')}`);
// domoticz/in stays literal: the standard house-independent Domoticz command topic
const domIn = byId.get('9592eda4804d5a4a');
check(!!domIn && domIn.topic === 'domoticz/in', 'domoticz/in must stay the standard literal command topic');
// the two Wall Display spellings keep DISTINCT placeholder names until the real
// hostname is verified on the device (merging them would change live behaviour)
check(SWEEP['be95e62d3b512ecc'].includes('${SHELLY_WD_WOONKAMER_HUM}') &&
  SWEEP['2ea7d0b5ec0b9dfe'].includes('${SHELLY_WD_WOONKAMER}') &&
  SWEEP['be95e62d3b512ecc'] !== SWEEP['2ea7d0b5ec0b9dfe'],
  'Wall Display humidity and temp must use distinct placeholders (two live spellings)');

// --- bootstrap file (v0.5.1): one-time drop-in for an old-flow instance ---
const bootPath = path.join(root, 'clu-bootstrap.json');
check(fs.existsSync(bootPath), 'clu-bootstrap.json missing');
if (fs.existsSync(bootPath)) {
  const bootNodes = JSON.parse(fs.readFileSync(bootPath, 'utf8'));
  check(Array.isArray(bootNodes), 'bootstrap file is not a JSON array');
  const tabClu = nodes.filter(n => (n.id || '').startsWith('clu'));
  check(bootNodes.length === tabClu.length,
    `bootstrap node count ${bootNodes.length} != updater set ${tabClu.length}`);
  check(bootNodes.every(n => (n.id || '').startsWith('clu')), 'bootstrap file contains non-clu nodes');
  for (const bnode of bootNodes) {
    const tnode = byId.get(bnode.id);
    check(!!tnode, `bootstrap node ${bnode.id} not in the pinned tab`);
    if (tnode) check(JSON.stringify(tnode) === JSON.stringify(bnode), `bootstrap node ${bnode.id} differs from the tab node`);
  }
  const bIds = new Set(bootNodes.map(n => n.id));
  const bootPhRe = /\$\{[^}]*\}/;
  const bootSkip = { func: 1, info: 1, template: 1, wires: 1 };
  const bootPhCount = (o) => Object.keys(o).reduce((a, k) => {
    if (bootSkip[k]) return a;
    const v = o[k];
    if (typeof v === 'string' && bootPhRe.test(v)) return a + 1;
    if (v && typeof v === 'object') return a + bootPhCount(v);
    return a;
  }, 0);
  for (const bnode of bootNodes) {
    for (const w of (bnode.wires || [])) for (const tgt of w) {
      check(bIds.has(tgt), `bootstrap wire ${bnode.id} -> ${tgt} leaves the updater set`);
    }
    if (bnode.z) check(bnode.z === CFG.tabId, `bootstrap node ${bnode.id} z != live tab id`);
    if (bnode.group) check(CFG.allowedGroups.includes(bnode.group), `bootstrap node ${bnode.id} group not in the SomfyNR-owned allowlist`);
    check(bootPhCount(bnode) === 0, `bootstrap node ${bnode.id} ships a field placeholder`);
  }
}

// --- updater fixtures: exercise the REAL carry-over / palette / merge code ---
const PH = /\$\{[^}]*\}/;
const SKIP = { func: 1, info: 1, template: 1 };
const own = (n) => n.id === CFG.tabId || n.z === CFG.tabId;
function countPlaceholders(o) {
  let c = 0;
  for (const k of Object.keys(o)) {
    if (SKIP[k]) continue;
    const v = o[k];
    if (typeof v === 'string' && PH.test(v)) c++;
    else if (v && typeof v === 'object') c += countPlaceholders(v);
  }
  return c;
}
function anyPlaceholder(o) {
  for (const k of Object.keys(o)) {
    if (SKIP[k]) continue;
    const v = o[k];
    if (typeof v === 'string' && PH.test(v)) return k;
    if (v && typeof v === 'object') { const r = anyPlaceholder(v); if (r) return k + '.' + r; }
  }
  return null;
}
function extractBlock(func, tag) {
  const re = new RegExp('// \\[' + tag + ':begin\\]([\\s\\S]*?)// \\[' + tag + ':end\\]');
  const m = (func || '').match(re);
  check(!!m, `missing [${tag}] block in clu0046`);
  return m ? m[1] : '';
}
const clu46 = byId.get('clu0046');
check(!!clu46 && clu46.type === 'function', 'clu0046 merge node missing');
const coApi = (() => {
  try {
    const code = extractBlock(clu46 && clu46.func, 'carryOver');
    return new Function(code + '\nreturn { carryOverNode: carryOverNode, carryOverTab: carryOverTab };')();
  } catch (e) { failures.push('carryOver block does not eval: ' + e.message); fail++; return null; }
})();

const repoPhCount = nodes.reduce((a, n) => a + countPlaceholders(n), 0);
check(repoPhCount > 0, 'fixture expects the repo tab to ship placeholders');

// live fixture: the running tab = real values, no updater nodes (bootstrap state)
const live = JSON.parse(JSON.stringify(nodes))
  .filter(n => !(n.id || '').startsWith('clu'))
  .map(n => { const c = JSON.parse(JSON.stringify(n));
    (function fill(o) { for (const k of Object.keys(o)) { const v = o[k];
      if (typeof v === 'string' && PH.test(v)) o[k] = v.replace(/\$\{([^}]*)\}/g, function (mm, nn) { return 'REAL_' + nn; });
      else if (v && typeof v === 'object') fill(v); } })(c); return c; });
check(live.reduce((a, n) => a + countPlaceholders(n), 0) === 0, 'fixture: live tab still contains placeholders');

if (coApi) {
  // unit: full bootstrap carry-over keeps every instance value
  const downloaded = JSON.parse(JSON.stringify(nodes));
  const report = coApi.carryOverTab(downloaded, live, own);
  check(report.carried === repoPhCount,
    `bootstrap carry-over: carried ${report.carried} != ${repoPhCount}`);
  check(report.unfilled.length === 0,
    `bootstrap carry-over: unexpected unfilled: ${report.unfilled.map(u => u.id + ':' + u.fields.join(',')).join('; ')}`);
  const leftover = [];
  for (const n of downloaded) { const r = anyPlaceholder(n); if (r) leftover.push(n.id + '.' + r); }
  check(leftover.length === 0, `bootstrap carry-over: placeholders survived: ${leftover.join(', ')}`);

  // unit: new node with a placeholder and no local counterpart is reported
  const down2 = JSON.parse(JSON.stringify(nodes));
  down2.push({ id: 'fixture.new.node', type: 'http request', z: CFG.tabId, name: 'Fixture new',
               url: 'https://${INFLUXDB_HOST}/new', wires: [] });
  const r2 = coApi.carryOverTab(down2, JSON.parse(JSON.stringify(live)), own);
  check(r2.unfilled.length === 1 && r2.unfilled[0].id === 'fixture.new.node',
    `new-node fixture: got ${JSON.stringify(r2.unfilled)}`);

  // unit (v0.5.2 drop-in proof): an instance still running the v0.5.1 LITERAL
  // sensor topics keeps exactly those literals - the sweep changes nothing live
  const PRE_SWEEP = {
    'ef140ae02043d52d': 'shellies/shellyplusht-badkamer/status/humidity:0',
    '0fea65c5eb2f81b4': 'shellies/shellyplusht-badkamer/status/temperature:0',
    'f381c58476d5a0df': 'shellies/shellyplusht-slaapkamer/status/humidity:0',
    'a81cab6a8d89b57d': 'shellies/shellyplusht-slaapkamer/status/temperature:0',
    'f9065e74cc4c2b68': 'shellies/shellyplusht-gym/status/humidity:0',
    '6c1c9b2996ba9572': 'shellies/shellyplusht-gym/status/temperature:0',
    '8902af02c2873af1': 'shellies/shellyplusht-2everdieping/status/humidity:0',
    '7958de4eeea7b1d2': 'shellies/shellyplusht-2everdieping/status/temperature:0',
    'eca781ae2315324d': 'shellies/shellyplusht-kinderkamer/status/humidity:0',
    '81a10e4de0328a2a': 'shellies/shellyplusht-kinderkamer/status/temperature:0',
    'be95e62d3b512ecc': 'shellies/ShellyWallDisplay2xi-Woonkamer/status/humidity:0',
    '2ea7d0b5ec0b9dfe': 'shellies/ShellyWallDisplayx2i-Woonkamer/status/temperature:0',
    '6083b042d1bf2092': 'shellies/ShellyWallDisplayx2i-Woonkamer/status/thermostat:0',
    '75764cbd8030347a': 'domoticz/out/Stroom',
  };
  const preSweepLive = JSON.parse(JSON.stringify(live));
  for (const n of preSweepLive) {
    if (PRE_SWEEP[n.id]) n.topic = PRE_SWEEP[n.id];
  }
  const down4 = JSON.parse(JSON.stringify(nodes));
  const r4 = coApi.carryOverTab(down4, preSweepLive, own);
  check(r4.carried === repoPhCount && r4.unfilled.length === 0,
    `pre-sweep fixture: carried ${r4.carried} != ${repoPhCount} or unfilled ${r4.unfilled.length}`);
  const badSweep = [];
  for (const [id, lit] of Object.entries(PRE_SWEEP)) {
    const n = down4.find(x => x.id === id);
    if (!n || n.topic !== lit) badSweep.push(`${id}: "${n && n.topic}" != "${lit}"`);
  }
  check(badSweep.length === 0, `pre-sweep fixture: topics changed by carry-over: ${badSweep.join('; ')}`);

  // unit: code fields are never carried
  const down3 = [{ id: 'f', type: 'function', z: CFG.tabId, name: 'C', func: 'var x=/\\$\\{[^}]*\\}/;', wires: [] }];
  const live3 = [{ id: 'f', type: 'function', z: CFG.tabId, name: 'C', func: "var y='${A}';", wires: [] }];
  const r3 = coApi.carryOverTab(down3, live3, own);
  check(r3.carried === 0 && down3[0].func.indexOf('x') !== -1, 'code fixture: func must never be carried');
}

// E2E: run the REAL clu0046 merge against the live fixture
(function mergeSim() {
  const flowStore = {};
  const flowMock = { get: (k) => flowStore[k], set: (k, v) => { flowStore[k] = v; } };
  let fn;
  try { fn = new Function('flow', 'env', 'msg', clu46.func + '\n'); }
  catch (e) { check(false, 'clu0046 does not parse: ' + e.message); return; }
  flowStore.CLU_newTab = JSON.parse(JSON.stringify(nodes));
  const msgIn = { statusCode: 200, payload: JSON.parse(JSON.stringify(live)), url: '', method: '', headers: {} };
  const out = fn(flowMock, { get: () => undefined }, msgIn);
  check(Array.isArray(out) && out[0] && out[0].method === 'GET' && String(out[0].url).indexOf('/nodes') !== -1,
    'merge sim: should proceed to GET /nodes');
  const stats = flowStore.CLU_stats || {};
  check(stats.carried === repoPhCount, `merge sim: carried ${stats.carried} != ${repoPhCount}`);
  check(stats.added + stats.updated === nodes.length, `merge sim: added(${stats.added})+updated(${stats.updated}) != ${nodes.length}`);
  check(stats.added === nodes.filter(n => (n.id||'').startsWith('clu')).length, `merge sim: expected exactly the clu nodes to be added, got ${stats.added}`);
  const merged = flowStore.CLU_merged.flows;
  const tah = merged.find(n => n.name === 'Direct to Influx');
  check(tah && /REAL_INFLUXDB_HOST/.test(tah.url || ''), 'merge sim: deployed url must carry the instance value');
  check(merged.filter(own).reduce((a, n) => a + countPlaceholders(n), 0) === 0,
    'merge sim: merged tab still contains placeholders');
  // snapshot must be a deep copy, NOT the merged array (rollback would be a no-op)
  check(flowStore.CLU_previous && flowStore.CLU_previous.flows !== merged,
    'merge sim: CLU_previous snapshot must not alias the merged flows');
  const prevPh = flowStore.CLU_previous.flows.reduce((a, n) => a + countPlaceholders(n), 0);
  const prevHasClu = flowStore.CLU_previous.flows.some(n => (n.id || '').startsWith('clu'));
  check(prevPh === 0 && !prevHasClu, 'merge sim: snapshot must be the pre-merge state');
})();

// E2E: run the REAL clu0052 palette pre-flight against fixtures
(function paletteSim() {
  const flowStore = {};
  const flowMock = { get: (k) => flowStore[k], set: (k, v) => { flowStore[k] = v; } };
  const clu52 = byId.get('clu0052');
  check(!!clu52 && clu52.type === 'function', 'clu0052 palette node missing');
  if (!clu52) return;
  let fn;
  try { fn = new Function('flow', 'env', 'msg', clu52.func + '\n'); }
  catch (e) { check(false, 'clu0052 does not parse: ' + e.message); return; }
  const pal = [
    { types: ['inject', 'function', 'change', 'debug', 'catch', 'http request', 'json', 'smooth',
              'mqtt in', 'mqtt out', 'link out', 'comment', 'delay', 'trigger', 'switch'] },
    { types: ['ui_spacer', 'ui_chart', 'ui_text', 'ui_button', 'ui_toast'] },
    { types: ['openweathermap in'] },
  ];
  flowStore.CLU_newTab = nodes;
  flowStore.CLU_merged = { rev: null, flows: [] };
  flowStore.CLU_adminBase = 'http://127.0.0.1:1880';
  flowStore.CLU_token = null;
  const out = fn(flowMock, { get: () => undefined }, { statusCode: 200, payload: pal, url: '', method: '', headers: {} });
  check(Array.isArray(out) && out[0] && out[0].method === 'POST',
    'palette sim: full palette must proceed to POST');
  const out2 = fn(flowMock, { get: () => undefined }, { statusCode: 200, payload: pal.slice(0, 2), url: '', method: '', headers: {} });
  check(Array.isArray(out2) && out2[1] && String(out2[1].payload).indexOf('openweathermap in') !== -1,
    'palette sim: missing openweathermap must refuse');
  check(String(out2[1].payload).indexOf('tab') === -1 && String(out2[1].payload).indexOf('group') === -1,
    'palette sim: tab/group must be exempt from the palette check');
})();

// E2E: clu0048 result message reports carried values and unfilled placeholders
(function resultSim() {
  const clu48 = byId.get('clu0048');
  check(!!clu48 && clu48.type === 'function', 'clu0048 result node missing');
  if (!clu48) return;
  let fn;
  try { fn = new Function('flow', 'env', 'msg', clu48.func + '\n'); }
  catch (e) { check(false, 'clu0048 does not parse: ' + e.message); return; }
  const out = fn(null, null, { statusCode: 200, _stats: { added: 18, updated: 111, carried: 6 } });
  check(String(out[0].payload).indexOf('6 local value(s) kept') !== -1,
    'result sim: success message must mention carried values');
  const out2 = fn(null, null, { statusCode: 200, _stats: { added: 1, updated: 0, carried: 0,
    unfilled: [{ id: 'x', name: 'New node', fields: ['url'] }] } });
  check(String(out2[0].payload).indexOf('UNFILLED') !== -1 && String(out2[0].payload).indexOf('New node') !== -1,
    'result sim: unfilled placeholders must be reported');
})();

console.log(`${CFG.harnessName}: pass=${pass} fail=${fail}`);
for (const f of failures) console.log(`  FAIL: ${f}`);
process.exit(fail === 0 ? 0 : 1);
