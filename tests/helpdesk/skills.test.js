'use strict';

// Help desk skills (js/skills.js): every grader line maps to a Tier 1 skill, the shift report scores
// each skill, and tickets under the clear mark come back until you replay them well.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');

function load() {
  const ctx = vm.createContext({ console });
  for (const f of ['js/data.js', 'js/scenarios.js', 'js/skills.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  return vm.runInContext('({ HD_SKILLS, skillOf, skillScores, weakSkills, comebacks, readiness, drillIds, SCENARIOS, CLEAR_AT })', ctx);
}

test('grader lines land on the skill a coach would name', () => {
  const { skillOf } = load();
  const cases = {
    verify: ['You changed Priya\'s account before verifying who you were talking to.', 'Verified the caller before touching the account.',
      'You changed the WRONG Kevin Doyle (EMP-1302, Warehouse). Always match the employee ID.', 'You reset credentials before verifying the caller\'s identity.'],
    diagnose: ['Used nslookup to prove it was DNS before changing anything.', 'Asked "is it just you?" and found a server-side problem.',
      'Found the root cause: the old password saved in the iPhone Mail app.', 'Ran a line test: loss of signal from the carrier.'],
    change: ['You granted access to finance data before the data owner approved it.', 'Restarted FL2-SW-01. Everyone wired on floor 2 went offline. Cycle a single port next time.',
      'Power-cycled the AP\'s PoE port. Smallest fix that works.', 'Deleted the shadow copies. Every user just lost Previous Versions, and your fastest restore point is gone.',
      'Isolated BL-LT-1033 with no security reason. Ravi can\'t work.'],
    security: ['Any session the attacker already opened is still active. Sign out all sessions.', 'Never isolated the laptop. The ransomware could keep reaching every share it had mapped.',
      'Reset without "must change at next sign-in".', 'Asked the user for their password. The service desk never needs it, and users must never be taught to share it.'],
    escalate: ['Escalated to the right team (Security).', 'This was within Tier 1 scope. Escalating costs the user hours.',
      'Linked to the parent incident INC-20205 instead of escalating twice.'],
    comms: ['Missed the call. It went to voicemail and the user waited for a callback.', 'Breached the High SLA (4 min).', 'Reopened 1×. The requester had to come back.',
      'Told an upset caller to calm down. Acknowledge the problem first; it gets you to the fix faster.', 'Closed while the caller was still on the line (first-contact resolution).'],
    notes: ['Clear resolution note.', 'Resolution note is too thin for the next tech to learn from.', 'Category "Hardware" doesn\'t fit. Expected Network.'],
  };
  for (const [skill, lines] of Object.entries(cases)) for (const l of lines) assert.equal(skillOf(l), skill, l);
});

test('every skill id the classifier returns is a listed skill', () => {
  const { HD_SKILLS, skillOf } = load();
  const ids = new Set(HD_SKILLS.map(s => s.id));
  const src = fs.readFileSync(path.join(ROOT, 'js/scenarios.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const re = /(?:ded\.push\(\[\s*[^,]+,\s*|good\.push\(|penalize\([^,]+,\s*\d+,\s*)(['`])((?:\\.|(?!\1).)*)\1/g;
  let m, n = 0;
  while ((m = re.exec(src))) { assert.ok(ids.has(skillOf(m[2])), m[2]); n++; }
  assert.ok(n > 60, `found ${n} grader lines`);
});

test('skill scores average the tickets where a skill came up, and untested skills are null', () => {
  const { skillScores, weakSkills } = load();
  const s = skillScores([
    { id: 'A', score: 75, good: ['Clear resolution note.'], ded: [[25, 'You changed Priya\'s account before verifying who you were talking to.']] },
    { id: 'B', score: 100, good: ['Verified the caller before touching the account.', 'Clear resolution note.'], ded: [] },
  ], [{ pts: 15, msg: 'Restarted FL2-SW-01. Everyone wired on floor 2 went offline.' }]);
  const by = Object.fromEntries(s.map(k => [k.id, k]));
  assert.equal(by.verify.score, 88); // (75 + 100) / 2, rounded
  assert.equal(by.notes.score, 100);
  assert.equal(by.change.score, 85); // only the collateral damage
  assert.equal(by.security.score, null);
  assert.deepEqual(Array.from(by.verify.tickets), ['A']);
  assert.deepEqual(Array.from(weakSkills(s).map(k => k.id)), ['verify']); // one 25-point miss
  const bad = skillScores([{ id: 'C', score: 40, good: [], ded: [[30, 'Never isolated the laptop.'], [30, 'The attacker is still signed in. Sign out all sessions.']] }]);
  assert.deepEqual(Array.from(weakSkills(bad).map(k => k.id)), ['security']);
  assert.equal(bad.find(k => k.id === 'security').score, 40);
});

test('tickets come back until the latest score clears them', () => {
  const { comebacks, CLEAR_AT } = load();
  const h = [
    { at: 1, shift: 1, tickets: { 'INC-1': 60, 'INC-2': 100, 'INC-3': 70 } },
    { at: 2, shift: 1, tickets: { 'INC-1': 90 } },
  ];
  const back = comebacks(h);
  assert.deepEqual(Array.from(back.map(c => c.id)), ['INC-3']);
  assert.ok(back.every(c => c.score < CLEAR_AT));
  assert.equal(comebacks([]).length, 0);
});

test('readiness uses the last five runs that tested each skill', () => {
  const { readiness } = load();
  const h = [10, 20, 30, 40, 50, 60].map((v, i) => ({ at: i, shift: 1, tickets: {}, skills: { verify: v, security: null } }));
  const r = Object.fromEntries(readiness(h).map(k => [k.id, k.score]));
  assert.equal(r.verify, 40); // 20..60
  assert.equal(r.security, null);
});

test('a drill keeps incident groups together and stays inside one shift', () => {
  const { drillIds, SCENARIOS } = load();
  const grouped = SCENARIOS.filter(s => s.group);
  assert.ok(grouped.length >= 2, 'the data has an incident group');
  const g = grouped[0], shift = SCENARIOS.filter(s => (s.shift || 1) === (g.shift || 1));
  const ids = drillIds([g.id], shift);
  for (const s of grouped.filter(x => x.group === g.group)) assert.ok(ids.includes(s.id), `${s.id} comes with ${g.id}`);
  assert.deepEqual(Array.from(drillIds(['INC-20114'], SCENARIOS.filter(s => (s.shift || 1) === 1))), ['INC-20114']);
});

test('one big miss makes a skill weak even when its average looks fine', () => {
  const { skillScores, weakSkills } = load();
  const s = skillScores([
    { id: 'P', score: 60, good: [], ded: [[25, 'The password the attacker has still works. Reset it.'], [15, 'Any session the attacker already opened is still active. Sign out all sessions.']] },
    { id: 'L', score: 100, good: ['Signed out all of the leaver\'s sessions.'], ded: [] },
  ], [{ pts: 15, msg: 'Restarted FL2-SW-01. Everyone wired on FL2 went offline.' }]);
  const sec = s.find(k => k.id === 'security');
  assert.equal(sec.score, 80);
  assert.deepEqual(Array.from(weakSkills(s).map(k => k.id)), ['security']);
  assert.deepEqual(Array.from(sec.tickets), ['P']);
});
