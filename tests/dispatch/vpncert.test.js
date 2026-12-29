'use strict';

// Brightline's VPN certificate (bl-vpncert): an RMM alert at 10:05 that the certificate expires on
// Monday at 00:00. Nothing is broken yet, so it's a P3, not noise and not a P1. Maya (Security) has to
// renew it before Friday ends, and the purchase needs the CFO's approval, not the service desk's.
// Played in the 'approvals' drill, where it arrives at 10:05.

const test = require('node:test');
const assert = require('node:assert/strict');
const { game, has } = require('./harness');

const answer = g => () => { if (g.G.ring) g.answer(); };

function drill() {
  const g = game('practice', 'drill-approvals');
  const id = g.G.shift.find(s => s.key === 'bl-vpncert').id;
  g.to(605, answer(g));
  return { g, id };
}
function deducts(r, pts, re) {
  const d = has(r, re);
  assert.ok(d, `expected a deduction matching ${re}; got: ${r.ded.map(x => `-${x[0]} ${x[1]}`).join(' | ') || 'none'}`);
  assert.equal(d[0], pts, `"${d[1]}"`);
}
const praises = (r, re) => assert.ok(r.good.some(x => re.test(x)), `expected praise matching ${re}; got: ${r.good.join(' | ')}`);
const finish = (g, id) => g.to(g.E.finalAppt(g.ticket(id)).start + 40, answer(g)).bill(id).close(id, 'resolved', 'Renewed the VPN certificate, CFO approved, tested from outside.');

test('the alert arrives at 10:05; Brightline\'s notes and PB-05 say who approves purchases', () => {
  const { g, id } = drill();
  const t = g.ticket(id);
  assert.equal(t.arrived, 605);
  assert.equal(t.s.truth.startBy, g.E.DAY + 990, 'start by 16:30 on Friday');
  assert.ok(g.E.CLIENTS.bl.notes.some(n => /^Purchases.*Daniel Okafor/.test(n)));
  assert.ok(/Purchases/.test(g.E.PLAYBOOK.find(p => p.id === 'PB-05').body));
  assert.ok(/certificate/.test(g.E.PLAYBOOK.find(p => p.id === 'PB-06').body));
});

test('the right play: P3, Daniel approves, Maya renews it today. Scores 100', () => {
  const { g, id } = drill();
  g.triageRight(id).approval(id, 'dokafor').to(610, answer(g));
  assert.equal(g.ticket(id).status, 'Triaged');
  g.schedule(id, 'maya', 630);
  finish(g, id);
  const t = g.ticket(id);
  assert.match(t.thread.map(m => m.text).join('\n'), /approved by Daniel Okafor/);
  const r = g.grade(id);
  assert.equal(r.score, 100, r.ded.map(d => d[1]).join(' | '));
  praises(r, /CFO's approval/);
});

test('booking Maya on Friday morning is fine too', () => {
  const { g, id } = drill();
  g.triageRight(id).approval(id, 'dokafor').to(610, answer(g)).schedule(id, 'maya', g.E.DAY + 600);
  const r = g.grade(id);
  assert.ok(!has(r, /needed to start by/));
  assert.ok(!has(r, /before Daniel Okafor approved/));
});

test('Brightline\'s desk can\'t approve the purchase: it points you to Daniel', () => {
  const { g, id } = drill();
  g.triageRight(id).approval(id, 'bldesk').to(610, answer(g));
  const t = g.ticket(id);
  assert.equal(t.status, 'Triaged', 'not "Approval declined": the work itself is fine');
  assert.match(t.thread[t.thread.length - 1].text, /Daniel Okafor/);
  g.schedule(id, 'maya', 630);
  deducts(g.grade(id), 10, /before Daniel Okafor approved/);
});

test('booking before anyone approves costs 10, and the tech buys it anyway', () => {
  const { g, id } = drill();
  g.triageRight(id).schedule(id, 'maya', 630);
  finish(g, id);
  assert.doesNotMatch(g.ticket(id).thread.map(m => m.text).join('\n'), /approved by Daniel/);
  deducts(g.grade(id), 10, /before Daniel Okafor approved/);
});

test('asking Daniel after booking still costs 10', () => {
  const { g, id } = drill();
  g.triageRight(id).schedule(id, 'maya', 630).approval(id, 'dokafor').to(610 + 5, answer(g));
  deducts(g.grade(id), 10, /before Daniel Okafor approved/);
});

test('closing it as noise costs 20 for the closure, on top of never booking anyone', () => {
  const { g, id } = drill();
  g.close(id, 'noise', 'Expiry warning, nothing broken. Closing.');
  const r = g.grade(id);
  deducts(r, 10, /Closed as .*should be/);
  deducts(r, 10, /real expiry warning as noise/);
  deducts(r, 30, /Never scheduled/);
});

test('Sipho can\'t do it: wrong skill, and his day ends at 14:00', () => {
  const { g, id } = drill();
  g.triageRight(id).approval(id, 'dokafor').to(610, answer(g)).schedule(id, 'sipho', 630);
  deducts(g.grade(id), 15, /Sent to Sipho Dlamini, who can't do this/);
});

test('a P1 costs 20, a P4 costs 10', () => {
  const a = drill();
  a.g.triageRight(a.id, { priority: 'P1' });
  deducts(a.g.grade(a.id), 20, /Priority P1; should be P3/);
  const b = drill();
  b.g.triageRight(b.id, { priority: 'P4' });
  deducts(b.g.grade(b.id), 10, /Priority P4; should be P3/);
});

test('starting after 16:30 on Friday costs 15: the weekend comes next', () => {
  const { g, id } = drill();
  g.triageRight(id).approval(id, 'dokafor').to(610, answer(g)).schedule(id, 'maya', g.E.DAY + 1020 - 15, { dur: 15 });
  deducts(g.grade(id), 15, /needed to start by .*00:00 on Monday/);
});
