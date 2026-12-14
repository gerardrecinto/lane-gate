// lane-gate demo UI. Needs lanegate.js and anime.umd.min.js (anime.js v5, MIT) loaded first.
// LaneUI.mount(el, { base: '' }) renders the whole demo into el and fetches policy.json and sample.ledger.jsonl from base.
(function () {
  'use strict';
  const A = window.anime;
  const { createTimeline, stagger, svg, utils } = A;
  const animate = (t, o) => { if (t && t.length === 0) return null; return A.animate(t, o); };
  const LG = window.LaneGate;
  const NS = 'http://www.w3.org/2000/svg';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const COLORS = { agentic: '#4ade80', 'ai-assisted': '#fbbf24', 'human-in-the-loop': '#f87171' };
  const LANES = ['agentic', 'ai-assisted', 'human-in-the-loop'];
  const LANE_Y = [60, 160, 260];
  const GATES = [2, 2, 3];
  const GATE_X = (j) => 540 + j * 78;
  const SPEED = [2600, 4600, 8200]; // more oversight, slower lane
  const WEIGHTS = [0.5, 0.35, 0.15];

  const PRESETS = {
    'UI label tweak (agent)': { files: ['force-app/main/lwc/dealDesk/dealDesk.html', 'force-app/main/labels/CustomLabels.labels-meta.xml'], atype: 'agent', lines: 18 },
    'Apex service (agent)': { files: ['force-app/main/classes/AccountHealthService.cls', 'force-app/main/classes/AccountHealthServiceTest.cls'], atype: 'agent', lines: 96 },
    'Quote flow (human)': { files: ['force-app/main/flows/Quote_Approval.flow-meta.xml'], atype: 'human', lines: 140 },
    'Permission set (agent)': { files: ['force-app/main/permissionsets/Deal_Desk.permissionset-meta.xml'], atype: 'agent', lines: 40 },
    'Edit the pipeline (agent)': { files: ['.github/workflows/deploy.yml'], atype: 'agent', lines: 22 },
  };

  const HTML = `
<div class="lg-stage" data-stage>
  <svg viewBox="0 0 960 320" class="lg-scene" role="img" aria-label="Changes stream out of a classifier into three lanes. The more oversight a lane has, the slower it moves.">
    <defs>
      <filter id="lgGlow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <linearGradient id="lgLane" x1="0" x2="1"><stop offset="0" stop-color="#1f2d4a"/><stop offset="1" stop-color="#3b5486"/></linearGradient>
    </defs>
    <g id="lgPaths"></g>
    <g id="lgGates"></g>
    <g id="lgParticles"></g>
    <g id="lgHero" opacity="0"></g>
    <g class="lg-node">
      <circle class="lg-ring" cx="110" cy="160" r="46" fill="none" stroke="#7dd3fc" stroke-opacity=".5" stroke-dasharray="6 8"/>
      <circle class="lg-ring2" cx="110" cy="160" r="34" fill="#101a2e" stroke="#7dd3fc" stroke-width="1.5"/>
      <text x="110" y="156" text-anchor="middle" fill="#e6ebf5" font-size="13" font-weight="600">classify</text>
      <text id="lgLabel" x="110" y="173" text-anchor="middle" fill="#93a1ba" font-size="9"></text>
    </g>
    <g font-size="13">
      <text x="822" y="56" fill="#4ade80" font-weight="700">agentic</text><text x="822" y="73" fill="#93a1ba" font-size="11">agent reviews agent</text>
      <text x="822" y="156" fill="#fbbf24" font-weight="700">ai-assisted</text><text x="822" y="173" fill="#93a1ba" font-size="11">human PR review</text>
      <text x="822" y="256" fill="#f87171" font-weight="700">human-in-the-loop</text><text x="822" y="273" fill="#93a1ba" font-size="11">PR review + sign-off</text>
    </g>
    <text id="lgFrozenTag" x="480" y="20" text-anchor="middle" fill="#fca5a5" font-size="13" font-weight="700" opacity="0"></text>
  </svg>
</div>

<div class="lg-grid" id="lgTry">
  <div class="lg-panel" data-reveal>
    <h3>1. Open a change</h3>
    <div class="lg-chips" id="lgPresets"></div>
    <label for="lgFiles">Files changed (one per line)</label>
    <textarea id="lgFiles" spellcheck="false"></textarea>
    <div class="lg-two">
      <div><label for="lgAtype">Author</label><select id="lgAtype"><option value="agent">agent</option><option value="human">human</option></select></div>
      <div><label for="lgLines">Lines changed</label><input id="lgLines" type="number" min="0" value="20"></div>
    </div>
    <div class="lg-row"><button class="lg-btn primary" id="lgOpen">Open change</button></div>
  </div>
  <div class="lg-panel" data-reveal aria-live="polite">
    <h3>2. Push it through the gates</h3>
    <div id="lgDecision"><span class="lg-mute">Open a change to see its lane.</span></div>
    <div class="lg-gates" id="lgGateList"></div>
    <ul class="lg-why" id="lgWhy"></ul>
    <div class="lg-row">
      <button class="lg-btn" id="lgPass">CI passes</button><button class="lg-btn" id="lgFail">CI fails</button>
      <button class="lg-btn" id="lgApprove">Approve next gate</button><button class="lg-btn warn" id="lgSelf">Author approves own change</button>
      <button class="lg-btn" id="lgDeploy">Deploy</button>
    </div>
    <div class="lg-row">
      <button class="lg-btn" id="lgFreezeA">Freeze agentic lane</button><button class="lg-btn warn" id="lgFreezeAll">Freeze everything</button><button class="lg-btn" id="lgUnfreeze">Unfreeze</button>
    </div>
    <div id="lgMsg" role="status" class="lg-msg"></div>
  </div>
</div>

<div class="lg-block" id="lgLedgerBlock" data-reveal>
  <h3>The ledger is the evidence</h3>
  <p class="lg-mute">Each entry holds the SHA-256 of its own body and the hash of the entry before it. The colored blocks are a fingerprint of the hash. Edit one entry and every block after it changes.</p>
  <div class="lg-panel">
    <div class="lg-row" style="margin:0 0 10px"><button class="lg-btn warn" id="lgTamper">Edit entry 2</button><button class="lg-btn primary" id="lgVerify">Verify chain</button><button class="lg-btn" id="lgReset">Reload sample ledger</button></div>
    <div class="lg-scroll"><table><thead><tr><th>#</th><th>time</th><th>event</th><th>change</th><th>detail</th><th>prev</th><th>hash</th></tr></thead><tbody id="lgRows"></tbody></table></div>
    <div id="lgVmsg" role="status" class="lg-msg"></div>
  </div>
</div>

<div class="lg-block" id="lgMetricsBlock" data-reveal>
  <h3>The pipeline measures itself</h3>
  <p class="lg-mute">Computed in your browser from <code>examples/sample.ledger.jsonl</code>. The data is synthetic.</p>
  <div class="lg-panel">
    <div class="lg-stats" id="lgStats"></div>
    <div class="lg-bar" id="lgBar" aria-label="Share of changes per lane"></div>
    <p class="lg-mute" id="lgBarLegend" style="margin:8px 0 0;font-size:13px"></p>
  </div>
</div>

<div class="lg-block" data-reveal>
  <h3>Choices and what they cost</h3>
  <div class="lg-panel"><div class="lg-scroll lg-tall"><table class="lg-tbl">
    <thead><tr><th>Chose</th><th>Instead of</th><th>Why</th><th>Cost, and when I would flip</th></tr></thead>
    <tbody>
      <tr><td>Route by what the change touches</td><td>Route by who wrote it</td><td>A human edit to a permission set is as risky as an agent's</td><td>Path rules miss risk inside a file. Flip to diff parsing when path rules over-escalate</td></tr>
      <tr><td>Lanes only move up on failure</td><td>Auto-demote after a clean run</td><td>Fewer ways for a flaky check to lower oversight</td><td>Humans stay in the loop longer than needed. Flip when the over-handled count is high and failures are rare</td></tr>
      <tr><td>Hash chain in a file</td><td>A database with row locks</td><td>Anyone can verify it with no service running</td><td>Detects edits, does not prevent them. Pair with write-once storage for a real audit</td></tr>
      <tr><td>Deny by default for agents</td><td>Block list of bad actions</td><td>A new tool is blocked until someone grants it</td><td>More grant requests early on</td></tr>
      <tr><td>Freeze moves agentic work to ai-assisted</td><td>Block all agent work</td><td>Agents keep drafting while a human holds the merge</td><td>Reviewers get a burst of work. Use global freeze if the agent itself is suspect</td></tr>
    </tbody></table></div>
    <p class="lg-mute" style="margin:12px 0 0">Design-only: a small tool and a model of the controls, not a deployed SOX system. Not built: Salesforce metadata deploys here (see the delta planner above), Slack approvals, break-glass access, write-once storage.</p>
  </div>
</div>`;

  function mount(root, opts) {
    const base = (opts && opts.base) || '';
    root.classList.add('lg');
    root.innerHTML = HTML;
    const $ = (id) => root.querySelector('#' + id);
    const el = (tag, attrs) => { const e = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach((k) => e.setAttribute(k, attrs[k])); return e; };
    let policy, led = [], change = null, freeze = { global: false, lanes: [], reason: '' }, n = 100, sample = [];
    const ts = () => new Date().toISOString();
    const say = (t, cls) => { const m = $('lgMsg'); m.textContent = t; m.className = 'lg-msg ' + (cls || ''); };

    // ---------- scene ----------
    const paths = [], gateEls = [], particles = [];
    const pathD = (y) => 'M156 160 C 270 160, 300 ' + y + ', 420 ' + y + ' L 800 ' + y;
    function buildScene() {
      const gp = $('lgPaths'), gg = $('lgGates');
      LANE_Y.forEach((y, i) => {
        const p = el('path', { d: pathD(y), fill: 'none', stroke: 'url(#lgLane)', 'stroke-width': 3, 'stroke-linecap': 'round', class: 'lg-lane lg-lane' + i });
        gp.appendChild(p); paths.push(p);
        gateEls[i] = [];
        for (let j = 0; j < GATES[i]; j++) {
          const g = el('g', { transform: 'translate(' + GATE_X(j) + ' ' + y + ')' });
          const halo = el('circle', { r: 11, fill: COLORS[LANES[i]], opacity: 0 });
          const c = el('circle', { r: 7, fill: '#101a2e', stroke: '#3b5486', 'stroke-width': 2 });
          g.appendChild(halo); g.appendChild(c); gg.appendChild(g); gateEls[i].push({ halo, c });
        }
      });
      const gpart = $('lgParticles');
      for (let k = 0; k < 34; k++) {
        const c = el('circle', { r: 4 + (k % 3), cx: 0, cy: 0, opacity: 0 });
        gpart.appendChild(c);
        particles.push({ node: c, lane: 0, anim: null });
      }
      const hero = $('lgHero');
      for (let k = 5; k >= 0; k--) hero.appendChild(el('circle', { r: k === 0 ? 9 : 8 - k, cx: 0, cy: 0, opacity: k === 0 ? 1 : 0.5 - k * 0.07, filter: k === 0 ? 'url(#lgGlow)' : '' }));
    }
    const pickLane = () => { const r = Math.random(); return r < WEIGHTS[0] ? 0 : r < WEIGHTS[0] + WEIGHTS[1] ? 1 : 2; };
    function launch(p, lane, delay) {
      if (p.anim) p.anim.pause();
      p.lane = lane; p.node.setAttribute('fill', COLORS[LANES[lane]]);
      const mp = svg.createMotionPath(paths[lane]);
      p.node.setAttribute('opacity', 0.9);
      p.anim = animate(p.node, Object.assign({}, mp, { duration: SPEED[lane], delay: delay, ease: 'linear', loop: true, loopDelay: utils.random(0, 900, 0) }));
    }
    function startParticles() { particles.forEach((p, k) => launch(p, pickLane(), utils.random(0, 6000, 0))); }
    function pulseGates() {
      gateEls.forEach((row, i) => row.forEach((g, j) => {
        animate(g.halo, { opacity: [0, 0.55, 0], r: [8, 16], duration: 1800 + i * 600, delay: j * 240 + i * 300, loop: true, ease: 'outQuad' });
      }));
    }
    function introScene() {
      if (reduce) return;
      const dr = svg.createDrawable(Array.from($('lgPaths').querySelectorAll('path')));
      animate(dr, { draw: ['0 0', '0 1'], duration: 1500, delay: stagger(200), ease: 'outExpo' });
      animate(root.querySelector('.lg-ring'), { rotate: 360, duration: 14000, ease: 'linear', loop: true });
      animate(root.querySelector('.lg-ring2'), { scale: [1, 1.06], duration: 1600, ease: 'inOutSine', loop: true, alternate: true });
    }

    // hero packet for the user's change
    function flyHero(lane, label, done) {
      $('lgLabel').textContent = label;
      const hero = $('lgHero'), nodes = Array.from(hero.children), path = paths[lane];
      const col = COLORS[LANES[lane]];
      nodes.forEach((c) => c.setAttribute('fill', col));
      gateEls.forEach((row) => row.forEach((g) => { g.c.setAttribute('fill', '#101a2e'); g.c.setAttribute('stroke', '#3b5486'); }));
      hero.setAttribute('opacity', 1);
      const len = path.getTotalLength();
      const lit = (x) => gateEls[lane].forEach((g, j) => { if (x >= GATE_X(j) - 2) { g.c.setAttribute('fill', col); g.c.setAttribute('stroke', col); } });
      const end = len * 0.93;
      if (reduce) { const pt = path.getPointAtLength(end); nodes.forEach((c) => { c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y); }); lit(9999); done && done(); return; }
      const probe = { t: 0 };
      nodes.forEach((c, k) => { c.removeAttribute('transform'); });
      animate(probe, {
        t: [0, 1], duration: 2400 + lane * 700, ease: 'inOutCubic',
        onUpdate: (a) => {
          nodes.forEach((c, k) => {
            const tt = Math.max(0, probe.t - k * 0.035);
            const pt = path.getPointAtLength(end * tt);
            c.setAttribute('cx', pt.x); c.setAttribute('cy', pt.y);
          });
          lit(path.getPointAtLength(end * probe.t).x);
        },
        onComplete: () => { burst(path.getPointAtLength(end), col); done && done(); },
      });
    }
    function burst(pt, col) {
      if (reduce) return;
      const g = $('lgHero');
      for (let k = 0; k < 10; k++) {
        const c = el('circle', { r: 3, cx: pt.x, cy: pt.y, fill: col });
        g.parentNode.appendChild(c);
        const a = (k / 10) * Math.PI * 2;
        animate(c, { cx: pt.x + Math.cos(a) * 38, cy: pt.y + Math.sin(a) * 38, opacity: [1, 0], r: [4, 0.5], duration: 700, ease: 'outExpo', onComplete: () => c.remove() });
      }
    }
    function applyFreeze() {
      const stage = root.querySelector('[data-stage]');
      stage.classList.toggle('is-frozen', !!freeze.global);
      stage.classList.toggle('agentic-frozen', freeze.lanes.includes('agentic'));
      const tag = $('lgFrozenTag');
      tag.textContent = freeze.global ? 'GLOBAL FREEZE: ' + freeze.reason : freeze.lanes.includes('agentic') ? 'AGENTIC LANE FROZEN: work moves to ai-assisted' : '';
      tag.setAttribute('opacity', freeze.global || freeze.lanes.length ? 1 : 0);
      particles.forEach((p) => {
        if (!p.anim) return;
        if (freeze.global) p.anim.pause();
        else {
          if (freeze.lanes.includes('agentic') && p.lane === 0) launch(p, 1, 0);
          else if (!freeze.lanes.length && p.home === 0 && p.lane === 1) launch(p, 0, 0);
          else p.anim.play();
        }
      });
    }

    // ---------- playground ----------
    function render() {
      if (!change) return;
      const st = LG.stateOf(led, change.id);
      const d = LG.classify(Object.assign({}, change, st.validation ? { validation: st.validation } : {}), policy, freeze);
      const miss = LG.missingGates(d, st);
      $('lgDecision').innerHTML = '<span class="lg-badge b-' + d.lane + '">' + d.lane + '</span> <span class="lg-mute">risk ' + d.risk + '</span>' + (d.blocked ? ' <span class="lg-badge b-blocked">frozen</span>' : '');
      const prev = Array.from($('lgGateList').children).map((x) => x.className.includes('ok'));
      $('lgGateList').innerHTML = d.gates.map((g, i) => '<span class="lg-gate ' + (miss.includes(g) ? '' : 'ok') + '">' + (miss.includes(g) ? '' : '&#10003; ') + g + '</span>').join('');
      if (!reduce) animate($('lgGateList').querySelectorAll('.ok'), { scale: [0.8, 1], duration: 500, ease: 'outBack' });
      $('lgWhy').innerHTML = d.reasons.map((r) => '<li>' + r.replace(/</g, '&lt;') + '</li>').join('');
      return { st, d, miss };
    }
    function logDecision(reason) {
      const st = LG.stateOf(led, change.id);
      const d = LG.classify(Object.assign({}, change, st.validation ? { validation: st.validation } : {}), policy, freeze);
      if (!st.decision || st.decision.lane !== d.lane) LG.append(led, 'classified', change.id, { decision: d, reason }, ts());
    }
    function detail(e) {
      return e.type === 'classified' ? e.data.decision.lane + ' (' + e.data.reason + ')' : e.type === 'approved' ? e.data.gate + ' by ' + e.data.by : e.type === 'validated' ? (e.data.passed ? 'pass' : 'fail') : e.type === 'deployed' ? e.data.outcome : e.type === 'freeze' ? (e.data.global ? 'global' : e.data.lanes.join(',') || 'off') : '';
    }
    const fp = (h) => [0, 1, 2, 3].map((k) => '<i style="background:#' + h.slice(k * 6, k * 6 + 6) + '"></i>').join('');
    function drawLedger(badAt, onlyNew) {
      const tb = $('lgRows'); const had = tb.children.length;
      tb.innerHTML = '';
      led.forEach((e) => {
        const tr = document.createElement('tr'); tr.dataset.seq = e.seq; if (badAt && e.seq >= badAt) tr.className = 'bad';
        const cells = [e.seq, e.ts.slice(5, 16).replace('T', ' '), e.type, e.change || '-', detail(e), '<span class="lg-fp">' + fp(e.prev) + '</span>', '<span class="lg-fp">' + fp(e.hash) + '</span> ' + e.hash.slice(0, 8)];
        cells.forEach((v) => { const td = document.createElement('td'); if (/^</.test(String(v))) td.innerHTML = v; else td.textContent = v; tr.appendChild(td); });
        tb.appendChild(tr);
      });
      const s = tb.parentNode.parentNode; s.scrollTop = s.scrollHeight;
      if (!reduce && onlyNew && led.length > had) animate(tb.lastElementChild, { opacity: [0, 1], translateX: [-24, 0], duration: 600, ease: 'outExpo' });
      $('lgVmsg').textContent = '';
    }
    function openChange() {
      const files = $('lgFiles').value.split('\n').map((s) => s.trim()).filter(Boolean);
      if (!files.length) { say('Add at least one file path.', 'bad'); return; }
      change = { id: 'CHG-' + (++n), author: $('lgAtype').value === 'agent' ? 'pr-drafter' : 'dev-1', authorType: $('lgAtype').value, files, lines: +$('lgLines').value || 0 };
      led = []; freeze = { global: false, lanes: [], reason: '' }; applyFreeze();
      LG.append(led, 'opened', change.id, { change }, ts());
      const d = LG.classify(change, policy, freeze);
      LG.append(led, 'classified', change.id, { decision: d, reason: 'opened' }, ts());
      render(); drawLedger(0, false); say('Opened ' + change.id + '.', 'good');
      flyHero(LANES.indexOf(d.lane), change.id);
    }
    const need = () => { if (!change) { say('Open a change first.', 'bad'); return false; } return true; };
    function setFreeze(f, label) { freeze = f; LG.append(led, 'freeze', null, f, ts()); logDecision('freeze'); render(); drawLedger(0, true); applyFreeze(); say(label, 'good'); }
    $('lgOpen').onclick = openChange;
    $('lgPass').onclick = () => { if (!need()) return; LG.append(led, 'validated', change.id, { passed: true }, ts()); logDecision('validated'); render(); drawLedger(0, true); say('CI passed.', 'good'); };
    $('lgFail').onclick = () => {
      if (!need()) return; const before = render().d.lane;
      LG.append(led, 'validated', change.id, { passed: false }, ts());
      const st = LG.stateOf(led, change.id);
      const d = LG.classify(Object.assign({}, change, { validation: st.validation }), policy, freeze);
      if (d.lane !== before) LG.append(led, 'classified', change.id, { decision: d, reason: 'escalated' }, ts());
      render(); drawLedger(0, true);
      say(d.lane !== before ? 'CI failed. Escalated from ' + before + ' to ' + d.lane + '.' : 'CI failed. Already in the highest lane.', 'bad');
      if (d.lane !== before) flyHero(LANES.indexOf(d.lane), change.id);
    };
    $('lgApprove').onclick = () => {
      if (!need()) return; const r = render();
      if (r.miss.includes('validate')) { say('Run CI first.', 'bad'); return; }
      const gate = r.miss.find((g) => g !== 'validate');
      if (!gate) { say('Every gate is met. Deploy.', 'good'); return; }
      const who = { 'agent-review': ['reviewer', 'agent'], 'pr-review': [policy.approvers.code[0], 'human'], 'business-signoff': [policy.approvers.business[0], 'human'] }[gate];
      const a = { gate, by: who[0], role: who[1] };
      const err = LG.checkApproval(change, r.d, r.st.approvals, a, policy);
      if (err) { say('Refused: ' + err, 'bad'); return; }
      LG.append(led, 'approved', change.id, a, ts()); render(); drawLedger(0, true); say(gate + ' recorded for ' + a.by + '.', 'good');
    };
    $('lgSelf').onclick = () => {
      if (!need()) return; const r = render();
      const err = LG.checkApproval(change, r.d, r.st.approvals, { gate: r.d.gates.includes('pr-review') ? 'pr-review' : 'agent-review', by: change.author, role: change.authorType }, policy);
      say(err ? 'Refused: ' + err : 'Accepted.', err ? 'bad' : 'good');
      if (err && !reduce) animate($('lgMsg'), { translateX: [0, -8, 8, -5, 5, 0], duration: 420, ease: 'outQuad' });
    };
    $('lgDeploy').onclick = () => {
      if (!need()) return; const r = render();
      if (r.d.blocked) { say('Refused: ' + r.d.reasons[r.d.reasons.length - 1], 'bad'); return; }
      if (r.miss.length) { say('Refused: missing ' + r.miss.join(', ') + '.', 'bad'); if (!reduce) animate($('lgGateList').querySelectorAll('.lg-gate:not(.ok)'), { translateX: [0, -6, 6, -4, 4, 0], duration: 420, ease: 'outQuad' }); return; }
      LG.append(led, 'deployed', change.id, { outcome: 'success', env: 'production' }, ts()); drawLedger(0, true); say('Deployed ' + change.id + '. Evidence is in the ledger.', 'good');
      const lane = LANES.indexOf(r.d.lane); burst(paths[lane].getPointAtLength(paths[lane].getTotalLength()), COLORS[r.d.lane]);
    };
    $('lgFreezeA').onclick = () => { if (need()) setFreeze({ global: freeze.global, lanes: ['agentic'], reason: 'agent misbehaved' }, 'Agentic lane frozen. Agent work now needs a human PR review.'); };
    $('lgFreezeAll').onclick = () => { if (need()) setFreeze({ global: true, lanes: freeze.lanes, reason: 'audit window' }, 'Global freeze. Nothing deploys.'); };
    $('lgUnfreeze').onclick = () => { if (need()) setFreeze({ global: false, lanes: [], reason: '' }, 'Unfrozen.'); };

    // ---------- ledger ----------
    $('lgVerify').onclick = () => {
      if (!led.length) { $('lgVmsg').textContent = 'Nothing to verify yet.'; return; }
      const r = LG.verify(led);
      drawLedger(r.ok ? 0 : r.at, false);
      const m = $('lgVmsg'); m.className = 'lg-msg ' + (r.ok ? 'good' : 'bad');
      m.textContent = r.ok ? 'Chain intact: ' + r.entries + ' entries, head ' + r.head.slice(0, 16) + '...' : 'TAMPERED at entry ' + r.at + ': ' + r.error + '. Entries from #' + r.at + ' on cannot be trusted.';
      if (reduce) return;
      const rows = Array.from($('lgRows').children);
      if (r.ok) animate(rows, { backgroundColor: ['rgba(74,222,128,.28)', 'rgba(74,222,128,0)'], duration: 900, delay: stagger(45), ease: 'outQuad' });
      else animate(rows.slice(r.at - 1), { translateX: [0, -10, 10, -6, 6, 0], duration: 500, delay: stagger(70), ease: 'outQuad' });
    };
    $('lgTamper').onclick = () => {
      if (led.length < 2) { $('lgVmsg').textContent = 'Open a change first.'; return; }
      const e = led[1]; const d = JSON.stringify(e.data);
      e.data = JSON.parse(d.replace(/"lane":"[a-z-]+"/, '"lane":"agentic"').replace(/"passed":false/, '"passed":true'));
      if (JSON.stringify(e.data) === d) e.data.note = 'edited';
      const m = $('lgVmsg'); m.className = 'lg-msg'; m.textContent = 'Entry 2 edited in memory. Now verify.';
      if (!reduce) animate($('lgRows').children[1], { backgroundColor: ['rgba(251,191,36,.5)', 'rgba(251,191,36,0)'], duration: 1200, ease: 'outQuad' });
    };
    async function loadSample() { return (await (await fetch(base + 'sample.ledger.jsonl')).text()).split('\n').filter(Boolean).map(JSON.parse); }
    $('lgReset').onclick = async () => { led = (await loadSample()).slice(); change = null; drawLedger(0, false); const m = $('lgVmsg'); m.className = 'lg-msg'; m.textContent = 'Loaded the ' + led.length + '-entry sample ledger.'; };

    // ---------- metrics ----------
    function drawMetrics() {
      const m = LG.metrics(sample, policy);
      const fmt = (v) => (v === null ? 'n/a' : v >= 60 ? (v / 60).toFixed(1) + ' h' : Math.round(v) + ' min');
      const cells = [[m.changes, 'changes seen', (v) => Math.round(v)], [m.leadTimeMinutes.p50 / 60, 'median lead time (hours)', (v) => v.toFixed(1)], [m.failureRate * 100, '% of deploys failed or rolled back', (v) => Math.round(v) + '%'], [m.overHandled, 'agent-eligible changes a human also reviewed', (v) => Math.round(v)]];
      $('lgStats').innerHTML = cells.map((c, i) => '<div class="lg-stat"><b data-i="' + i + '">' + c[2](c[0]) + '</b><span>' + c[1] + '</span></div>').join('');
      const total = m.changes || 1;
      $('lgBar').innerHTML = LANES.map((l) => '<i data-w="' + (m.laneShare[l] / total * 100) + '" style="width:' + (m.laneShare[l] / total * 100) + '%;background:' + COLORS[l] + '"></i>').join('');
      $('lgBarLegend').textContent = LANES.map((l) => l + ' ' + m.laneShare[l]).join('   ');
      return { cells, m };
    }
    function playMetrics(info) {
      if (reduce) return;
      info.cells.forEach((c, i) => { const o = { v: 0 }; const b = $('lgStats').querySelector('[data-i="' + i + '"]'); animate(o, { v: c[0], duration: 1400, ease: 'outExpo', onUpdate: () => (b.textContent = c[2](o.v)) }); });
      animate($('lgBar').children, { scaleX: [0, 1], transformOrigin: '0% 50%', duration: 1100, delay: stagger(160), ease: 'outExpo' });
    }

    // ---------- scroll reveal ----------
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return; io.unobserve(e.target);
      if (reduce) { e.target.style.opacity = 1; return; }
      animate(e.target, { opacity: [0, 1], translateY: [36, 0], duration: 900, ease: 'outExpo' });
      if (e.target.id === 'lgMetricsBlock' && root._metrics) playMetrics(root._metrics);
    }), { threshold: 0.15 });
    root.querySelectorAll('[data-reveal]').forEach((x) => { if (!reduce) x.style.opacity = 0; io.observe(x); });

    (async function init() {
      policy = await (await fetch(base + 'policy.json')).json();
      const box = $('lgPresets');
      Object.keys(PRESETS).forEach((name) => {
        const b = document.createElement('button'); b.className = 'lg-btn chip'; b.textContent = name;
        b.onclick = () => { const p = PRESETS[name]; $('lgFiles').value = p.files.join('\n'); $('lgAtype').value = p.atype; $('lgLines').value = p.lines; openChange(); };
        box.appendChild(b);
      });
      $('lgFiles').value = PRESETS['Apex service (agent)'].files.join('\n');
      buildScene(); introScene();
      if (!reduce) { startParticles(); pulseGates(); particles.forEach((p) => (p.home = p.lane)); }
      sample = await loadSample(); led = sample.slice(); drawLedger(0, false);
      root._metrics = drawMetrics();
    })();
  }

  window.LaneUI = { mount };
})();
