# lane-gate

**Live site, runs in your browser: https://gerardrecinto.github.io/lane-gate/**

[![ci](https://github.com/gerardrecinto/lane-gate/actions/workflows/ci.yml/badge.svg)](https://github.com/gerardrecinto/lane-gate/actions/workflows/ci.yml) [![site](https://img.shields.io/badge/site-try%20it%20in%20the%20browser-0369a1)](https://gerardrecinto.github.io/lane-gate/) ![license](https://img.shields.io/badge/license-MIT-blue)

Route each change to the right amount of oversight. A change lands in one of three lanes by what it touches, and the lane decides which gates it must pass before it reaches production. Every step is written to a hash-chained ledger.

| Lane | Typical change | Gates |
|---|---|---|
| `agentic` | UI text, labels, docs | validate, review by a different agent |
| `ai-assisted` | Apex or service code, flows, schema | validate, human PR review (plus business sign-off for revenue automation) |
| `human-in-the-loop` | Permission sets, sharing, the pipeline itself | validate, human PR review, business sign-off |

PR review and business sign-off are separate gates and must be different people. The author never approves their own change.

## Run it

Needs Node 20 or newer. No install step.

```bash
git clone https://github.com/gerardrecinto/lane-gate && cd lane-gate
npm test
node bin/lanegate.js classify examples/permission-set.json
```

Walk a change through, then try to cheat:

```bash
L=/tmp/demo.jsonl; rm -f $L
node bin/lanegate.js open $L examples/permission-set.json
node bin/lanegate.js deploy $L CHG-104 success                 # refused: gates missing
node bin/lanegate.js validate $L CHG-104 pass
node bin/lanegate.js approve $L CHG-104 pr-review code-owner-a human
node bin/lanegate.js approve $L CHG-104 business-signoff code-owner-a human   # refused: same person, not a business approver
node bin/lanegate.js approve $L CHG-104 business-signoff finance-systems-lead human
node bin/lanegate.js freeze $L "audit window"
node bin/lanegate.js deploy $L CHG-104 success                 # refused: freeze
node bin/lanegate.js unfreeze $L && node bin/lanegate.js deploy $L CHG-104 success
node bin/lanegate.js verify $L                                 # ok
sed -i.bak 's/"lane":"human-in-the-loop"/"lane":"agentic"/' $L && node bin/lanegate.js verify $L   # TAMPERED, exit 2
```

If a command is refused it prints why and exits 3. `lanegate` with no arguments lists every command.

## How a change is classified

1. Every rule in `policy.json` whose paths match a changed file applies. Risk is the highest matching rule.
2. Adjustments: deleting files +3, more than 400 lines +2, an agent changing code without touching tests +1. A file no rule matches gets the default risk of 3, which is never agentic.
3. Risk picks the lane. A rule can set a floor (for example permission sets can never be below `human-in-the-loop`).
4. If CI fails the change moves up one lane. It never moves down on its own.
5. A freeze on the agentic lane moves its work to `ai-assisted`. A global freeze blocks every deploy.

Every decision lists its reasons, so a reviewer or auditor can read why.

## Agent scope

`agents.json` is deny by default. Each agent has an allow list, a `never` list (deploy to production, approve, edit policy or workflows, read secrets, force push), the lanes it may work in, and the sandbox it validates in per platform (scratch org for Salesforce, ephemeral environment for custom apps).

```bash
node bin/lanegate.js agent pr-drafter run_validate --platform salesforce --env production   # deny
```

## Evidence and metrics

`export` writes one CSV row per change: author, lane, risk, PR reviewer, business approver, validation, deploy time, outcome and the hash of the last ledger entry. `metrics` reports median and p90 lead time, failure rate, share of changes per lane, escalations, and `overHandled`: changes that were eligible for the agentic lane by risk but still took a human review, which is where a human may be doing work an agent could.

The sample ledger in `examples/` is synthetic.

## Choices and what they cost

| Chose | Instead of | Cost, and when to flip |
|---|---|---|
| Route by what a change touches | Route by who wrote it | Path rules miss risk inside a file. Flip to diff parsing when path rules over-escalate |
| Lanes move up on failure, never down | Auto-demote after a clean run | A human stays in the loop longer than needed. Flip when `overHandled` is high and failures are rare |
| Hash chain in a file | A database | Detects edits, does not prevent them. Use write-once storage for a real audit |
| Deny by default for agents | A list of forbidden actions | More grant requests early on |
| Freeze demotes agentic work to ai-assisted | Block all agent work | Reviewers get a burst. Use a global freeze if the agent itself is suspect |

This is a design-only model of the controls, built to be read and run. It is not a deployed SOX system.

Not built: Salesforce metadata deploys (see [salesforce-devops](https://github.com/gerardrecinto/salesforce-devops) for delta validation and unlocked packages), Slack approval prompts, break-glass access, write-once ledger storage, and signed approvals.

## Ideas borrowed

Path-delta selection from [sfdx-git-delta](https://github.com/scolladon/sfdx-git-delta) and [sfdx-hardis](https://github.com/hardisgroupcom/sfdx-hardis), policy as data from Open Policy Agent, hash-chained attestations from in-toto and Sigstore transparency logs, and the four delivery metrics from DORA. The site animation uses [anime.js](https://animejs.com) 5 (MIT, vendored in `docs/` with its license): SVG motion paths, line drawing, split text, staggered timelines. It respects `prefers-reduced-motion`.

## Layout

| Path | What |
|---|---|
| `src/lanegate.js` | The core. The CLI and the site both load this file |
| `bin/lanegate.js` | CLI |
| `policy.json`, `agents.json` | Rules, approvers and agent scopes |
| `docs/` | GitHub Pages site (`lane-ui.js` and `lane-ui.css` are the demo, also used in the [salesforce-devops site](https://gerardrecinto.github.io/salesforce-devops/)). `npm run sync` copies the core, policy and sample ledger here, and a test fails if they drift |
| `examples/` | Example changes and the sample ledger (`npm run sample` rebuilds it) |

MIT licensed.
