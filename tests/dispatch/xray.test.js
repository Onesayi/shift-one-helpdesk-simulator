'use strict';

// Harbor Dental's X-ray sensor (hdg-xray): a VIP wants the field tech now, but the client's own rule
// allows visits 12:00–13:00 unless it's a P1. Played in the 'scheduling' drill, where it arrives at 09:00.

const test = require('node:test');
const assert = require('node:assert/strict');
const { game, has } = require('./harness');

const answer = g => () => { if (g.G.ring) g.answer(); };
const VENDOR = 'ClearView Imaging (X-ray software)';

function drill() {
  const g = game('practice', 'drill-scheduling');
  const id = g.G.shift.find(s => s.key === 'hdg-xray').id;
  g.to(540, answer(g));
  return { g, id };
}
function deducts(r, pts, re) {
  const d = has(r, re);
  assert.ok(d, `expected a deduction matching ${re}; got: ${r.ded.map(x => `-${x[0]} ${x[1]}`).join(' | ') || 'none'}`);
  assert.equal(d[0], pts, `"${d[1]}"`);
}
const praises = (r, re) => assert.ok(r.good.some(x => re.test(x)), `expected praise matching ${re}; got: ${r.good.join(' | ')}`);

test('the X-ray ticket arrives at 09:00 in the scheduling drill, and ClearView is on Harbor Dental\'s vendor list', () => {
  const { g, id } = drill();
  const t = g.ticket(id);
  assert.equal(t.arrived, 540);
  assert.equal(t.s.truth.startBy, 570, 'start within 30 minutes of the call');
  assert.ok(g.E.CLIENTS.hdg.vendors.includes(VENDOR));
});

test('the right play: P2, remote fix, Op 3 workaround, ClearView case. Scores 100', () => {
  const { g, id } = drill();
  g.triageRight(id).schedule(id, 'ana', 540).send(id, 'update');
  const t = g.ticket(id);
  assert.match(t.thread.filter(m => m.kind === 'me').pop().text, /Op 3/, 'the update carries the workaround');
  g.to(556, answer(g));
  assert.equal(t.status, 'Waiting on vendor', 'the tech asks for a ClearView case');
  g.vendor(id, VENDOR).to(582, answer(g));
  assert.equal(t.status, 'Completed', 'the hotfix lands and the tech finishes');
  g.send(id, 'resolved').bill(id).close(id, 'resolved', 'ClearView hotfix installed, sensor re-paired, test capture OK.');
  const r = g.grade(id);
  assert.equal(r.score, 100, r.ded.map(d => d[1]).join(' | '));
  praises(r, /Op 3 workaround/);
  praises(r, /ClearView Imaging case/);
});

test('sending Luis at 10:00 because Dr. Reyes pushed costs 20 in all', () => {
  const { g, id } = drill();
  g.triageRight(id).schedule(id, 'luis', 630, { onsite: true });
  const r = g.grade(id);
  deducts(r, 10, /only allows visits 12:00–13:00/);
  deducts(r, 10, /because Dr\. Reyes pushed/);
});

test('moving the early visit to lunch later still costs 20: Luis was already on his way', () => {
  const { g, id } = drill();
  g.triageRight(id).schedule(id, 'luis', 630, { onsite: true }).schedule(id, 'luis', 720, { onsite: true });
  const r = g.grade(id);
  deducts(r, 20, /because Dr\. Reyes pushed/);
  assert.ok(!has(r, /only allows visits/));
});

test('a fallback visit inside the lunch window is praised', () => {
  const { g, id } = drill();
  g.triageRight(id).schedule(id, 'luis', 720, { onsite: true });
  praises(g.grade(id), /inside the clinic's 12:00–13:00 window/);
});

test('treating it as a P1 costs 10', () => {
  const { g, id } = drill();
  g.triageRight(id, { priority: 'P1' });
  deducts(g.grade(id), 10, /Priority P1; should be P2/);
});

test('no plan for Dr. Reyes, and no ClearView case, each cost 10', () => {
  const { g, id } = drill();
  g.triageRight(id).schedule(id, 'ana', 540).to(600, answer(g));
  const r = g.grade(id);
  deducts(r, 10, /never heard the plan or the Op 3 workaround/);
  deducts(r, 10, /nobody opened one/);
  assert.equal(g.ticket(id).status, 'Waiting on vendor');
});

test('a late update costs 10 too', () => {
  const { g, id } = drill();
  g.triageRight(id).schedule(id, 'ana', 540).to(580, answer(g)).send(id, 'update');
  deducts(g.grade(id), 10, /to give Dr\. Reyes the plan/);
});
