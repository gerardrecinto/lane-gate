// lane-gate core. No dependencies. Runs in Node and in the browser (the site uses this same file).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LaneGate = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---- sha256 (sync, so Node and browser produce the same chain) ----
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  function utf8(str) {
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let c = str.charCodeAt(i);
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) {
        c = 0x10000 + ((c - 0xd800) << 10) + (str.charCodeAt(++i) - 0xdc00);
      }
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function sha256(str) {
    const bytes = utf8(str);
    const bitLen = bytes.length * 8;
    bytes.push(0x80);
    while (bytes.length % 64 !== 56) bytes.push(0);
    for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 255);
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    const w = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let off = 0; off < bytes.length; off += 64) {
      for (let i = 0; i < 16; i++) {
        const j = off + i * 4;
        w[i] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
      }
      for (let i = 16; i < 64; i++) {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      let [a, b, c, d, e, f, g, hh] = h;
      for (let i = 0; i < 64; i++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const t1 = (hh + S1 + ch + K[i] + w[i]) | 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const mj = (a & b) ^ (a & c) ^ (b & c);
        const t2 = (S0 + mj) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
    }
    return Array.from(h, (x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }

  // ---- paths ----
  const globCache = new Map();
  function globToRe(glob) {
    if (globCache.has(glob)) return globCache.get(glob);
    let re = '';
    for (let i = 0; i < glob.length; i++) {
      const c = glob[i];
      if (c === '*' && glob[i + 1] === '*') {
        if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; } else { re += '.*'; i += 1; }
      } else if (c === '*') re += '[^/]*';
      else re += c.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
    }
    const r = new RegExp('^' + re + '$');
    globCache.set(glob, r);
    return r;
  }
  const matches = (file, globs) => (globs || []).some((g) => globToRe(g).test(file));

  // ---- classification ----
  const rank = (policy, lane) => policy.lanes.indexOf(lane);
  const maxLane = (policy, a, b) => (rank(policy, a) >= rank(policy, b) ? a : b);

  function laneForRisk(policy, risk) {
    if (risk <= policy.thresholds.agentic) return policy.lanes[0];
    if (risk <= policy.thresholds['ai-assisted']) return policy.lanes[1];
    return policy.lanes[2];
  }

  function classify(change, policy, freeze) {
    const files = change.files || [];
    const deleted = new Set(change.deleted || []);
    const fileSet = new Set(files);
    const all = files.concat([...deleted].filter((f) => !fileSet.has(f)));
    const reasons = [];
    const hit = policy.rules.filter((r) => all.some((f) => matches(f, r.paths)));
    let risk = hit.length ? Math.max(...hit.map((r) => r.risk)) : policy.defaultRisk;
    if (hit.length) hit.forEach((r) => reasons.push(r.id + ': ' + r.why));
    else reasons.push('no rule matched, default risk ' + policy.defaultRisk);

    if (deleted.size) { risk += 3; reasons.push('deletes ' + deleted.size + ' file(s), +3'); }
    if ((change.lines || 0) > policy.largeChangeLines) { risk += 2; reasons.push('large change (' + change.lines + ' lines), +2'); }
    const touchesCode = all.some((f) => matches(f, policy.codePaths));
    const touchesTests = all.some((f) => matches(f, policy.testPaths));
    if (change.authorType === 'agent' && touchesCode && !touchesTests) {
      risk += 1; reasons.push('agent changed code without touching tests, +1');
    }

    const natural = laneForRisk(policy, risk);
    let lane = natural;
    hit.forEach((r) => { if (r.floor) lane = maxLane(policy, lane, r.floor); });
    if (lane !== natural) reasons.push('floor raises ' + natural + ' to ' + lane);
    let signoff = hit.some((r) => r.signoff) || lane === policy.lanes[2];

    if (change.validation && change.validation.passed === false && rank(policy, lane) < policy.lanes.length - 1) {
      const up = policy.lanes[rank(policy, lane) + 1];
      reasons.push('validation failed, escalate ' + lane + ' to ' + up);
      lane = up;
      if (lane === policy.lanes[2]) signoff = true;
    }

    let blocked = false;
    if (freeze && freeze.global) { blocked = true; reasons.push('global freeze: ' + (freeze.reason || 'no reason given')); }
    if (freeze && (freeze.lanes || []).includes(lane) && lane === policy.lanes[0]) {
      lane = policy.lanes[1];
      reasons.push('agentic lane frozen, moved to ai-assisted: ' + (freeze.reason || 'no reason given'));
    }

    const gates = ['validate'];
    if (lane === policy.lanes[0]) gates.push('agent-review');
    else gates.push('pr-review');
    if (signoff) gates.push('business-signoff');
    return { change: change.id, lane, natural, risk, reasons, gates, signoff, blocked };
  }

  // ---- approvals (separation of duties) ----
  function checkApproval(change, decision, approvals, a, policy) {
    const gate = a.gate;
    if (!decision.gates.includes(gate) && !(gate === 'pr-review' && a.role === 'human')) return 'gate ' + gate + ' is not required in lane ' + decision.lane;
    if (a.by === change.author) return 'author cannot approve their own change';
    if (gate === 'pr-review') {
      if (a.role !== 'human') return 'pr-review needs a human';
      if (!policy.approvers.code.includes(a.by)) return a.by + ' is not a code approver';
    }
    if (gate === 'business-signoff') {
      if (a.role !== 'human') return 'business-signoff needs a human';
      if (!policy.approvers.business.includes(a.by)) return a.by + ' is not a business approver';
      if (approvals.some((x) => x.gate === 'pr-review' && x.by === a.by)) return 'pr-review and business-signoff must be different people';
    }
    if (gate === 'agent-review' && a.by === change.author) return 'reviewer agent must differ from author';
    return null;
  }

  function missingGates(decision, state) {
    const miss = [];
    decision.gates.forEach((g) => {
      if (g === 'validate') { if (!state.validation || state.validation.passed !== true) miss.push(g); }
      else if (!state.approvals.some((a) => a.gate === g)) miss.push(g);
    });
    return miss;
  }

  // ---- ledger: append-only, hash chained ----
  const GENESIS = '0'.repeat(64);
  function stable(o) {
    if (Array.isArray(o)) return '[' + o.map(stable).join(',') + ']';
    if (o && typeof o === 'object') return '{' + Object.keys(o).sort().map((k) => JSON.stringify(k) + ':' + stable(o[k])).join(',') + '}';
    return JSON.stringify(o);
  }
  function append(ledger, type, change, data, ts) {
    const prev = ledger.length ? ledger[ledger.length - 1].hash : GENESIS;
    const body = { seq: ledger.length + 1, ts: ts || new Date().toISOString(), type, change: change || null, data: data || {}, prev };
    const entry = Object.assign({}, body, { hash: sha256(stable(body)) });
    ledger.push(entry);
    return entry;
  }
  function verify(ledger) {
    let prev = GENESIS;
    for (let i = 0; i < ledger.length; i++) {
      const e = ledger[i];
      const body = { seq: e.seq, ts: e.ts, type: e.type, change: e.change, data: e.data, prev: e.prev };
      if (e.seq !== i + 1) return { ok: false, at: i + 1, error: 'sequence gap' };
      if (e.prev !== prev) return { ok: false, at: e.seq, error: 'previous hash does not match' };
      if (sha256(stable(body)) !== e.hash) return { ok: false, at: e.seq, error: 'entry was changed after it was written' };
      prev = e.hash;
    }
    return { ok: true, entries: ledger.length, head: prev };
  }

  // ---- state from ledger ----
  function stateOf(ledger, id) {
    const st = { change: null, decision: null, validation: null, approvals: [], deploy: null, openedAt: null, events: [] };
    ledger.forEach((e) => {
      if (e.change !== id) return;
      st.events.push(e);
      if (e.type === 'opened') { st.change = e.data.change; st.openedAt = e.ts; }
      else if (e.type === 'classified') st.decision = e.data.decision;
      else if (e.type === 'validated') st.validation = e.data;
      else if (e.type === 'approved') st.approvals.push(e.data);
      else if (e.type === 'deployed') st.deploy = Object.assign({ ts: e.ts }, e.data);
    });
    return st;
  }
  const freezeOf = (ledger) => {
    let f = { global: false, lanes: [], reason: '' };
    ledger.forEach((e) => { if (e.type === 'freeze') f = e.data; });
    return f;
  };
  const changeIds = (ledger) => [...new Set(ledger.filter((e) => e.type === 'opened').map((e) => e.change))];

  // ---- agent scope: deny by default ----
  function checkAgent(agents, name, action, ctx) {
    const a = agents.agents[name];
    if (!a) return { allow: false, why: 'unknown agent ' + name };
    if (a.never.includes(action)) return { allow: false, why: action + ' is never allowed for ' + name };
    if (!a.can.includes(action)) return { allow: false, why: action + ' is not granted to ' + name };
    if (ctx && ctx.lane && !a.lanes.includes(ctx.lane)) return { allow: false, why: name + ' does not work in lane ' + ctx.lane };
    if (action === 'run_validate' && ctx && ctx.platform && a.sandbox[ctx.platform] !== ctx.env) {
      return { allow: false, why: name + ' may only validate in ' + a.sandbox[ctx.platform] + ' for ' + ctx.platform + ', not ' + ctx.env };
    }
    return { allow: true, why: 'granted' };
  }

  // ---- metrics ----
  function pct(sorted, p) {
    if (!sorted.length) return null;
    return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
  }
  function metrics(ledger, policy) {
    const ids = changeIds(ledger);
    const lead = [];
    const share = {};
    policy.lanes.forEach((l) => (share[l] = 0));
    let deploys = 0, bad = 0, escalated = 0, overHandled = 0, open = 0;
    ids.forEach((id) => {
      const s = stateOf(ledger, id);
      const lane = s.decision && s.decision.lane;
      if (lane) share[lane]++;
      if (s.events.some((e) => e.type === 'classified' && e.data.reason === 'escalated')) escalated++;
      if (s.decision && s.decision.natural === policy.lanes[0] && s.approvals.some((a) => a.role === 'human')) overHandled++;
      if (s.deploy) {
        deploys++;
        if (s.deploy.outcome !== 'success') bad++;
        lead.push((Date.parse(s.deploy.ts) - Date.parse(s.openedAt)) / 60000);
      } else open++;
    });
    lead.sort((a, b) => a - b);
    return {
      changes: ids.length, deployed: deploys, open,
      leadTimeMinutes: { p50: pct(lead, 50), p90: pct(lead, 90) },
      failureRate: deploys ? bad / deploys : null,
      laneShare: share, escalated, overHandled,
    };
  }

  function exportCsv(ledger) {
    const head = ['change', 'author', 'author_type', 'lane', 'risk', 'pr_reviewer', 'business_approver', 'validated', 'deployed_at', 'outcome', 'last_entry_hash'];
    const rows = changeIds(ledger).map((id) => {
      const s = stateOf(ledger, id);
      const pr = s.approvals.find((a) => a.gate === 'pr-review' || a.gate === 'agent-review');
      const bz = s.approvals.find((a) => a.gate === 'business-signoff');
      return [id, s.change.author, s.change.authorType, s.decision && s.decision.lane, s.decision && s.decision.risk,
        pr ? pr.by : '', bz ? bz.by : '', s.validation ? s.validation.passed : '', s.deploy ? s.deploy.ts : '',
        s.deploy ? s.deploy.outcome : '', s.events[s.events.length - 1].hash]
        .map((v) => '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"').join(',');
    });
    return [head.join(',')].concat(rows).join('\n') + '\n';
  }

  return { sha256, matches, classify, checkApproval, missingGates, append, verify, stateOf, freezeOf, changeIds, checkAgent, metrics, exportCsv, GENESIS };
});
