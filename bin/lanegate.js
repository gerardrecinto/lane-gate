#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const L = require('../src/lanegate.js');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf('--' + n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
const policyPath = flag('policy', path.join(root, 'policy.json'));
const agentsPath = flag('agents', path.join(root, 'agents.json'));
const at = flag('at');
const [cmd, ...rest] = args;
const policy = () => JSON.parse(fs.readFileSync(policyPath, 'utf8'));
const readLedger = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const saveLedger = (f, l) => fs.writeFileSync(f, l.map((e) => JSON.stringify(e)).join('\n') + '\n');
const die = (msg, code) => { console.error(msg); process.exit(code || 1); };
const show = (d) => {
  console.log(`${d.change}  lane=${d.lane}  risk=${d.risk}  gates=${d.gates.join(' > ')}${d.blocked ? '  BLOCKED' : ''}`);
  d.reasons.forEach((r) => console.log('  - ' + r));
};

const usage = `lanegate <command>
  classify <change.json>                          print the lane, risk, gates and reasons
  open <ledger> <change.json>                     record the change and its lane
  validate <ledger> <id> pass|fail                record CI; a failure moves the change up a lane
  approve <ledger> <id> <gate> <by> human|agent   record an approval, refused if it breaks a rule
  deploy <ledger> <id> success|failed|rolled-back refused unless every gate is met and no freeze
  freeze <ledger> <reason> [--lane agentic]       global freeze, or freeze one lane
  unfreeze <ledger>
  verify <ledger>                                 check the hash chain, exit 2 if it was edited
  metrics <ledger>                                lead time, failure rate, lane share
  export <ledger>                                 CSV for the change-management control
  agent <name> <action> [--lane L --platform P --env E]   check an agent action, exit 3 if denied`;

try {
  if (cmd === 'classify') {
    const d = L.classify(JSON.parse(fs.readFileSync(rest[0], 'utf8')), policy());
    show(d);
  } else if (cmd === 'open') {
    const [f, cf] = rest; const led = readLedger(f); const ch = JSON.parse(fs.readFileSync(cf, 'utf8'));
    if (L.changeIds(led).includes(ch.id)) die('change ' + ch.id + ' is already open');
    L.append(led, 'opened', ch.id, { change: ch }, at);
    const d = L.classify(ch, policy(), L.freezeOf(led));
    L.append(led, 'classified', ch.id, { decision: d, reason: 'opened' }, at);
    saveLedger(f, led); show(d);
  } else if (cmd === 'validate') {
    const [f, id, res] = rest; const led = readLedger(f); const st = L.stateOf(led, id);
    if (!st.change) die('unknown change ' + id);
    L.append(led, 'validated', id, { passed: res === 'pass' }, at);
    const ch = Object.assign({}, st.change, { validation: { passed: res === 'pass' } });
    const d = L.classify(ch, policy(), L.freezeOf(led));
    if (d.lane !== st.decision.lane) { L.append(led, 'classified', id, { decision: d, reason: 'escalated' }, at); console.log('escalated to ' + d.lane); }
    saveLedger(f, led); show(d);
  } else if (cmd === 'approve') {
    const [f, id, gate, by, role] = rest; const led = readLedger(f); const st = L.stateOf(led, id);
    if (!st.change) die('unknown change ' + id);
    const err = L.checkApproval(st.change, st.decision, st.approvals, { gate, by, role }, policy());
    if (err) die('refused: ' + err, 3);
    L.append(led, 'approved', id, { gate, by, role }, at); saveLedger(f, led); console.log('recorded ' + gate + ' by ' + by);
  } else if (cmd === 'deploy') {
    const [f, id, outcome] = rest; const led = readLedger(f); const st = L.stateOf(led, id);
    if (!st.change) die('unknown change ' + id);
    const d = L.classify(st.change, policy(), L.freezeOf(led));
    if (d.blocked) die('refused: ' + d.reasons[d.reasons.length - 1], 3);
    const miss = L.missingGates(st.decision, st);
    if (miss.length) die('refused: missing ' + miss.join(', '), 3);
    L.append(led, 'deployed', id, { outcome, env: 'production' }, at); saveLedger(f, led); console.log('deployed ' + id + ' ' + outcome);
  } else if (cmd === 'freeze') {
    const [f, reason] = rest; const lane = flag('lane'); const led = readLedger(f);
    const cur = L.freezeOf(led);
    const next = lane ? { global: cur.global, lanes: [...new Set(cur.lanes.concat(lane))], reason } : { global: true, lanes: cur.lanes, reason };
    L.append(led, 'freeze', null, next, at); saveLedger(f, led); console.log(JSON.stringify(next));
  } else if (cmd === 'unfreeze') {
    const led = readLedger(rest[0]); L.append(led, 'freeze', null, { global: false, lanes: [], reason: '' }, at); saveLedger(rest[0], led); console.log('unfrozen');
  } else if (cmd === 'verify') {
    const r = L.verify(readLedger(rest[0]));
    if (!r.ok) die('TAMPERED at entry ' + r.at + ': ' + r.error, 2);
    console.log('ok ' + r.entries + ' entries, head ' + r.head);
  } else if (cmd === 'metrics') {
    console.log(JSON.stringify(L.metrics(readLedger(rest[0]), policy()), null, 2));
  } else if (cmd === 'export') {
    process.stdout.write(L.exportCsv(readLedger(rest[0])));
  } else if (cmd === 'agent') {
    const [name, action] = rest;
    const r = L.checkAgent(JSON.parse(fs.readFileSync(agentsPath, 'utf8')), name, action, { lane: flag('lane'), platform: flag('platform'), env: flag('env') });
    console.log((r.allow ? 'allow: ' : 'deny: ') + r.why);
    if (!r.allow) process.exit(3);
  } else {
    console.log(usage);
    process.exit(cmd ? 64 : 0);
  }
} catch (e) {
  die(e.message);
}
