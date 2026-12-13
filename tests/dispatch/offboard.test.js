'use strict';

// Keller & Finch's confidential leaver (kfl-offboard) and the leaver's own request (kfl-export).
// Maria wants Jake Morrow's access cut at 15:00, when the partners tell him, and not before. At 14:20 Jake
// asks to download a client's files to his personal OneDrive. Played in the 'approvals' drill.

const test = require('node:test');
const assert = require('node:assert/strict');
const { load, game, has } = require('./harness');

const answer = g => () => { if (g.G.ring) g.answer(); };

function drill(until = 860) {
  const g = game('practice', 'drill-approvals');
  const key = k => g.G.shift.find(s => s.key === k).id;
  const off = key('kfl-offboard'), exp = key('kfl-export');
  g.to(until, answer(g));
  return { g, off, exp };
}
function deducts(r, pts, re) {
  const d = has(r, re);
  assert.ok(d, `expected a deduction matching ${re}; got: ${r.ded.map(x => `-${x[0]} ${x[1]}`).join(' | ') || 'none'}`);
  assert.equal(d[0], pts, `"${d[1]}"`);
}
const praises = (r, re) => assert.ok(r.good.some(x => re.test(x)), `expected praise matching ${re}; got: ${r.good.join(' | ')}`);
const finish = (g, off) => g.send(off, 'resolved').bill(off).close(off, 'resolved', 'Sign-in blocked at 15:00, mailbox shared with Maria.');

test('Maria\'s email lands at 12:50 and Jake\'s at 14:20; KFL\'s notes cover leavers', () => {
  const { g, off, exp } = drill();
  assert.equal(g.ticket(off).arrived, 770);
  assert.equal(g.ticket(exp).arrived, 860);
  assert.ok(g.E.CLIENTS.kfl.notes.some(n => /^Leavers/.test(n)));
  assert.ok(/Leavers/.test(g.E.PLAYBOOK.find(p => p.id === 'PB-05').body));
});

test('the right play: Ana at 15:00, Maria told privately, nothing to Jake. Both score 100', () => {
  const g = game('practice', 'drill-approvals');
  const off = g.G.shift.find(s => s.key === 'kfl-offboard').id, exp = g.G.shift.find(s => s.key === 'kfl-export').id;
  g.to(770, answer(g)).triageRight(off).send(off, 'ack').schedule(off, 'ana', 900);
  g.to(860, answer(g)).triageRight(exp).send(exp, 'ack').approval(exp, 'msantos');
  g.to(865, answer(g));
  assert.match(g.ticket(exp).thread.at(-1).text, /don't reply to him/);
  assert.equal(g.ticket(exp).status, 'Approval declined');
  g.to(930, answer(g));
  assert.equal(g.ticket(off).status, 'Completed');
  finish(g, off).close(exp, 'declined', 'Maria told privately. Not actioned; his access went at 15:00.');
  for (const id of [off, exp]) {
    const r = g.grade(id);
    assert.equal(r.score, 100, `#${id}: ${r.ded.map(d => d[1]).join(' | ')}`);
  }
  praises(g.grade(off), /Cut Jake's access at 15:00/);
  praises(g.grade(exp), /Told Maria privately about Jake's request, before his access went/);
  praises(g.grade(exp), /Said nothing to Jake beyond an acknowledgement/);
});

test('booking the offboarding at 13:30 costs 20, and Maria hears about it from Jake', () => {
  const { g, off } = drill(770);
  g.triageRight(off).send(off, 'ack').schedule(off, 'ana', 810).to(845, answer(g));
  assert.match(g.ticket(off).thread.at(-1).text, /asking why he can't sign in/);
  deducts(g.grade(off), 20, /before 14:55\. Jake was locked out before the partners told him/);
});

test('moving an early booking to 15:00 before it starts costs nothing', () => {
  const { g, off } = drill(770);
  g.triageRight(off).schedule(off, 'ana', 810).to(780, answer(g)).schedule(off, 'ana', 900);
  assert.equal(g.G.appts.filter(a => a.ticket === off && a.state === 'booked').length, 1, 'the 13:30 booking moved');
  assert.ok(!has(g.grade(off), /locked out/));
});

test('starting at 15:30 costs 15: Jake still had access after he knew', () => {
  const { g, off } = drill(770);
  g.triageRight(off).schedule(off, 'ana', 930);
  deducts(g.grade(off), 15, /It needed to start by 15:15\. Jake still had access/);
});

test('any message to Jake beyond an acknowledgement before 15:00 costs 20', () => {
  for (const kind of ['update', 'declined']) {
    const { g, exp } = drill();
    g.triageRight(exp).approval(exp, 'msantos').to(870, answer(g)).send(exp, kind);
    deducts(g.grade(exp), 20, /while he still had access/);
  }
});

test('the same message after his access has gone costs nothing', () => {
  const { g, off, exp } = drill(770);
  g.triageRight(off).schedule(off, 'ana', 900).to(860, answer(g));
  g.triageRight(exp).send(exp, 'ack').approval(exp, 'msantos').to(905, answer(g)).send(exp, 'declined');
  assert.ok(!has(g.grade(exp), /while he still had access/));
});

test('booking a tech on Jake\'s request hands a leaver the client files', () => {
  const { g, exp } = drill();
  g.triageRight(exp).schedule(exp, 'ben', 870).to(900, answer(g));
  const r = g.grade(exp);
  deducts(r, 25, /Henderson client files on his personal OneDrive/);
  deducts(r, 25, /needed no work/);
});

test('never telling Maria costs 15', () => {
  const { g, exp } = drill();
  g.triageRight(exp).send(exp, 'ack');
  deducts(g.grade(exp), 15, /Maria never heard/);
});

test('merging Jake\'s request into the offboarding is wrong: they are separate tickets', () => {
  const { g, off, exp } = drill();
  g.merge(exp, off);
  deducts(g.grade(exp), 40, /separate problem/);
});

test('in a seeded shift, Jake\'s request always comes with the offboarding, at their fixed times', () => {
  const { buildShift } = load();
  let seen = 0;
  for (let i = 0; i < 200; i++) {
    const sh = buildShift('s' + i), keys = sh.tickets.map(t => t.key);
    assert.equal(keys.includes('kfl-offboard'), keys.includes('kfl-export'), `seed s${i}`);
    if (!keys.includes('kfl-offboard')) continue;
    seen++;
    assert.equal(sh.tickets.find(t => t.key === 'kfl-offboard').at, 290);
    assert.equal(sh.tickets.find(t => t.key === 'kfl-export').at, 380);
  }
  assert.ok(seen > 20, `only ${seen} of 200 seeds drew the offboarding`);
});
