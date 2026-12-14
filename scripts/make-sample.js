'use strict';
// Builds examples/sample.ledger.jsonl with fixed timestamps. Synthetic data, not from a real org.
const fs = require('fs');
const path = require('path');
const L = require('../src/lanegate.js');
const policy = require('../policy.json');
const ex = (n) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'examples', n), 'utf8'));
const led = [];
const t = (day, hh, mm) => `2026-12-${String(day).padStart(2, '0')}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00Z`;
function open(ch, ts) {
  L.append(led, 'opened', ch.id, { change: ch }, ts);
  L.append(led, 'classified', ch.id, { decision: L.classify(ch, policy, L.freezeOf(led)), reason: 'opened' }, ts);
}
function validate(id, ok, ts) {
  const st = L.stateOf(led, id);
  L.append(led, 'validated', id, { passed: ok }, ts);
  const d = L.classify(Object.assign({}, st.change, { validation: { passed: ok } }), policy, L.freezeOf(led));
  if (d.lane !== st.decision.lane) L.append(led, 'classified', id, { decision: d, reason: 'escalated' }, ts);
}
const approve = (id, gate, by, role, ts) => L.append(led, 'approved', id, { gate, by, role }, ts);
const deploy = (id, outcome, ts) => L.append(led, 'deployed', id, { outcome, env: 'production' }, ts);

const a = ex('agent-label-fix.json'); open(a, t(1, 9, 0)); validate(a.id, true, t(1, 9, 6)); approve(a.id, 'agent-review', 'reviewer', 'agent', t(1, 9, 8)); deploy(a.id, 'success', t(1, 9, 15));
const b = ex('agent-apex-service.json'); open(b, t(2, 10, 0)); validate(b.id, true, t(2, 10, 9)); approve(b.id, 'pr-review', 'code-owner-a', 'human', t(2, 13, 30)); deploy(b.id, 'success', t(2, 14, 0));
const c = ex('quote-flow.json'); open(c, t(3, 9, 0)); validate(c.id, false, t(3, 9, 12)); validate(c.id, true, t(3, 11, 0));
approve(c.id, 'pr-review', 'code-owner-b', 'human', t(3, 15, 0)); approve(c.id, 'business-signoff', 'revenue-ops-lead', 'human', t(4, 10, 0)); deploy(c.id, 'rolled-back', t(4, 11, 0));
const d = ex('permission-set.json'); open(d, t(5, 9, 0)); validate(d.id, true, t(5, 9, 20)); approve(d.id, 'pr-review', 'code-owner-a', 'human', t(5, 16, 0)); approve(d.id, 'business-signoff', 'finance-systems-lead', 'human', t(6, 9, 30)); deploy(d.id, 'success', t(6, 10, 0));
const e = { id: 'CHG-106', author: 'pr-drafter', authorType: 'agent', files: ['force-app/main/lwc/dealDesk/dealDesk.html'], lines: 12 };
open(e, t(7, 9, 0)); validate(e.id, true, t(7, 9, 5)); approve(e.id, 'agent-review', 'reviewer', 'agent', t(7, 9, 6)); approve(e.id, 'pr-review', 'code-owner-b', 'human', t(7, 12, 0));
deploy(e.id, 'success', t(7, 12, 10));
open(ex('workflow-edit.json'), t(8, 9, 0));

fs.writeFileSync(path.join(__dirname, '..', 'examples', 'sample.ledger.jsonl'), led.map((x) => JSON.stringify(x)).join('\n') + '\n');
console.log('wrote ' + led.length + ' entries, head ' + led[led.length - 1].hash);
