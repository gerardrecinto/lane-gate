'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const L = require('../src/lanegate.js');
const policy = require('../policy.json');
const agents = require('../agents.json');
const root = path.join(__dirname, '..');
const cli = (args, opts) => spawnSync('node', [path.join(root, 'bin/lanegate.js'), ...args], Object.assign({ encoding: 'utf8' }, opts));

test('sha256 matches known vectors and Node crypto', () => {
  assert.strictEqual(L.sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.strictEqual(L.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const long = 'x'.repeat(1000) + 'é漢😀';
  assert.strictEqual(L.sha256(long), require('crypto').createHash('sha256').update(long).digest('hex'));
});

test('glob: ** crosses folders, * does not', () => {
  assert.ok(L.matches('force-app/main/flows/a.xml', ['force-app/**/flows/**']));
  assert.ok(!L.matches('force-app/main/flows/sub/a.xml', ['force-app/*/flows/*']));
  assert.ok(L.matches('a/b/c.md', ['**/*.md']));
});

test('ui change by an agent goes agentic', () => {
  const d = L.classify({ id: 'x', author: 'pr-drafter', authorType: 'agent', files: ['force-app/main/lwc/a/a.js'], lines: 5 }, policy);
  assert.strictEqual(d.lane, 'agentic');
  assert.deepStrictEqual(d.gates, ['validate', 'agent-review']);
});

test('unknown file is not trusted to the agentic lane', () => {
  const d = L.classify({ id: 'x', author: 'a', authorType: 'human', files: ['random.bin'] }, policy);
  assert.strictEqual(d.lane, 'ai-assisted');
});

test('permission sets and the pipeline itself need a human and sign-off', () => {
  for (const f of ['force-app/main/permissionsets/p.xml', '.github/workflows/d.yml', 'policy.json']) {
    const d = L.classify({ id: 'x', author: 'pr-drafter', authorType: 'agent', files: [f] }, policy);
    assert.strictEqual(d.lane, 'human-in-the-loop', f);
    assert.ok(d.gates.includes('business-signoff'), f);
  }
});

test('a delete raises risk', () => {
  const d = L.classify({ id: 'x', author: 'a', authorType: 'human', files: [], deleted: ['force-app/main/lwc/a/a.js'] }, policy);
  assert.strictEqual(d.risk, 4);
  assert.strictEqual(d.lane, 'ai-assisted');
});

test('agent code change without tests adds risk', () => {
  const noTest = L.classify({ id: 'x', author: 'p', authorType: 'agent', files: ['force-app/main/classes/A.cls'] }, policy);
  const withTest = L.classify({ id: 'x', author: 'p', authorType: 'agent', files: ['force-app/main/classes/A.cls', 'force-app/main/classes/ATest.cls'] }, policy);
  assert.strictEqual(noTest.risk, withTest.risk + 1);
});

test('failed validation moves the change up one lane, never down', () => {
  const ch = { id: 'x', author: 'p', authorType: 'agent', files: ['force-app/main/lwc/a/a.js'] };
  assert.strictEqual(L.classify(ch, policy).lane, 'agentic');
  const bad = L.classify(Object.assign({ validation: { passed: false } }, ch), policy);
  assert.strictEqual(bad.lane, 'ai-assisted');
  const ok = L.classify(Object.assign({ validation: { passed: true } }, ch), policy);
  assert.strictEqual(ok.lane, 'agentic');
});

test('freezing the agentic lane moves work to ai-assisted, global freeze blocks', () => {
  const ch = { id: 'x', author: 'p', authorType: 'agent', files: ['force-app/main/lwc/a/a.js'] };
  assert.strictEqual(L.classify(ch, policy, { global: false, lanes: ['agentic'], reason: 'bad run' }).lane, 'ai-assisted');
  assert.strictEqual(L.classify(ch, policy, { global: true, lanes: [], reason: 'audit' }).blocked, true);
});

test('separation of duties', () => {
  const ch = { id: 'x', author: 'code-owner-a', authorType: 'human', files: ['force-app/main/permissionsets/p.xml'] };
  const d = L.classify(ch, policy);
  const chk = (a, prior) => L.checkApproval(ch, d, prior || [], a, policy);
  assert.match(chk({ gate: 'pr-review', by: 'code-owner-a', role: 'human' }), /own change/);
  assert.match(chk({ gate: 'pr-review', by: 'code-owner-b', role: 'agent' }), /needs a human/);
  assert.match(chk({ gate: 'pr-review', by: 'nobody', role: 'human' }), /not a code approver/);
  assert.strictEqual(chk({ gate: 'pr-review', by: 'code-owner-b', role: 'human' }), null);
  assert.match(chk({ gate: 'business-signoff', by: 'code-owner-b', role: 'human' }), /not a business approver/);
  assert.match(chk({ gate: 'business-signoff', by: 'finance-systems-lead', role: 'agent' }), /needs a human/);
});

test('ledger chain detects an edit, a deletion and a reorder', () => {
  const led = [];
  for (let i = 0; i < 5; i++) L.append(led, 'opened', 'c' + i, { n: i }, '2026-01-01T00:00:0' + i + 'Z');
  assert.ok(L.verify(led).ok);
  const edited = JSON.parse(JSON.stringify(led)); edited[2].data.n = 99;
  assert.deepStrictEqual([L.verify(edited).ok, L.verify(edited).at], [false, 3]);
  const cut = led.filter((_, i) => i !== 2);
  assert.strictEqual(L.verify(cut).ok, false);
  const swap = [led[1], led[0], ...led.slice(2)];
  assert.strictEqual(L.verify(swap).ok, false);
});

test('agent scope is deny by default and sandboxed', () => {
  assert.strictEqual(L.checkAgent(agents, 'pr-drafter', 'open_pr').allow, true);
  assert.strictEqual(L.checkAgent(agents, 'pr-drafter', 'deploy_prod').allow, false);
  assert.strictEqual(L.checkAgent(agents, 'pr-drafter', 'drop_database').allow, false);
  assert.strictEqual(L.checkAgent(agents, 'ghost', 'open_pr').allow, false);
  assert.strictEqual(L.checkAgent(agents, 'pr-drafter', 'run_validate', { platform: 'salesforce', env: 'production' }).allow, false);
  assert.strictEqual(L.checkAgent(agents, 'pr-drafter', 'run_validate', { platform: 'salesforce', env: 'scratch-org' }).allow, true);
  assert.strictEqual(L.checkAgent(agents, 'reviewer', 'open_pr').allow, false);
});

test('sample ledger is intact and metrics are what the README says', () => {
  const led = fs.readFileSync(path.join(root, 'examples/sample.ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map(JSON.parse);
  assert.ok(L.verify(led).ok);
  const m = L.metrics(led, policy);
  assert.strictEqual(m.changes, 6);
  assert.strictEqual(m.deployed, 5);
  assert.strictEqual(m.failureRate, 0.2);
  assert.strictEqual(m.escalated, 1);
});

test('site copies of the core and policy match the source', () => {
  for (const [a, b] of [['src/lanegate.js', 'docs/lanegate.js'], ['policy.json', 'docs/policy.json'], ['examples/sample.ledger.jsonl', 'docs/sample.ledger.jsonl']]) {
    assert.strictEqual(fs.readFileSync(path.join(root, a), 'utf8'), fs.readFileSync(path.join(root, b), 'utf8'), a + ' differs from ' + b + ', run npm run sync');
  }
});

test('CLI: a full change from open to deploy, and what it refuses', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lg-'));
  const led = path.join(dir, 'l.jsonl');
  const ex = (n) => path.join(root, 'examples', n);
  assert.strictEqual(cli(['open', led, ex('permission-set.json')]).status, 0);
  assert.strictEqual(cli(['deploy', led, 'CHG-104', 'success']).status, 3, 'no gates met yet');
  cli(['validate', led, 'CHG-104', 'pass']);
  assert.strictEqual(cli(['approve', led, 'CHG-104', 'pr-review', 'code-owner-a', 'human']).status, 0);
  assert.strictEqual(cli(['approve', led, 'CHG-104', 'business-signoff', 'code-owner-a', 'human']).status, 3, 'not a business approver');
  assert.strictEqual(cli(['deploy', led, 'CHG-104', 'success']).status, 3, 'sign-off missing');
  assert.strictEqual(cli(['approve', led, 'CHG-104', 'business-signoff', 'finance-systems-lead', 'human']).status, 0);
  cli(['freeze', led, 'audit window']);
  const frozen = cli(['deploy', led, 'CHG-104', 'success']);
  assert.strictEqual(frozen.status, 3);
  assert.match(frozen.stderr, /freeze/);
  cli(['unfreeze', led]);
  assert.strictEqual(cli(['deploy', led, 'CHG-104', 'success']).status, 0);
  assert.strictEqual(cli(['verify', led]).status, 0);
  const lines = fs.readFileSync(led, 'utf8').split('\n');
  lines[1] = lines[1].replace('"lane":"human-in-the-loop"', '"lane":"agentic"');
  fs.writeFileSync(led, lines.join('\n'));
  const t = cli(['verify', led]);
  assert.strictEqual(t.status, 2);
  assert.match(t.stderr, /TAMPERED/);
});

test('CLI: validation failure escalates and is recorded', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lg-'));
  const led = path.join(dir, 'l.jsonl');
  cli(['open', led, path.join(root, 'examples/agent-label-fix.json')]);
  const r = cli(['validate', led, 'CHG-101', 'fail']);
  assert.match(r.stdout, /escalated to ai-assisted/);
  assert.match(r.stdout, /gates=validate > pr-review/);
});
