#!/usr/bin/env node
'use strict';
/* ClimateNR structural harness.
 * Asserts the invariants of the climate-tab.json flow export before release.
 * HEAT-PUMP CRITICAL: the link outs into the HeishaMoNR [WP Input] tab (incl. the
 * RTC room-temperature feed from "Woonkamer Shelly HT Temp") are asserted here.
 * Run from the repo root: node test/harness.js
 */
const fs = require('fs');
const path = require('path');

const CFG = {
  harnessName: 'ClimateNR harness',
  tabFile: 'climate-tab.json',
  totalNodes: 114,
  tabNodes: 113,               // flow nodes with z == tabId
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

console.log(`${CFG.harnessName}: pass=${pass} fail=${fail}`);
for (const f of failures) console.log(`  FAIL: ${f}`);
process.exit(fail === 0 ? 0 : 1);
