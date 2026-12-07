// Help desk skills: every grader line (a point lost or a thing done well) belongs to one Tier 1 skill.
// The shift report scores each skill, offers a drill for the weak ones, and tickets you dropped points
// on come back on the start page until you clear them. Pure functions only, so the tests can load this
// file without a browser.

const HD_SKILLS = [
  { id: 'verify', label: 'Verify the requester', short: 'verification', sub: 'identity before any account change' },
  { id: 'diagnose', label: 'Diagnose before fixing', short: 'diagnosis', sub: 'scope, evidence, root cause' },
  { id: 'change', label: 'Safe, minimal changes', short: 'safe, minimal changes', sub: 'least privilege, approvals, no collateral damage' },
  { id: 'security', label: 'Contain security incidents', short: 'security containment', sub: 'passwords, sessions, MFA, isolation' },
  { id: 'escalate', label: 'Escalate and link', short: 'escalation', sub: 'right team, duplicates, Tier 1 scope' },
  { id: 'comms', label: 'Calls and customer care', short: 'calls and customer care', sub: 'answering, holds, callbacks, tone, SLA' },
  { id: 'notes', label: 'Write it up', short: 'write-ups', sub: 'resolution note and category' },
];

// First match wins, so the order matters: "Escalated to the right team (Security)" is about routing,
// and "You reset credentials before verifying the caller" is about verification, not containment.
const HD_SKILL_RULES = [
  ['change', /no security reason|nothing asked for that|no ticket asked|admin rights|shadow cop/i],
  ['escalate', /escalat|link(ed)? (to|duplicates)|duplicate|parent incident|tier 1 (scope|shouldn't)|within tier 1|belongs with|needed to go to/i],
  ['verify', /verif|identity|match the employee id|wrong kevin|caller you hadn|never verified|fake caller/i],
  ['notes', /resolution note|\bthe note\b|category/i],
  ['comms', /\bcall(ed|back|er'?s? (was )?still)?\b|on hold|voicemail|hung up|calm down|blamed the caller|acknowledged|pressure|\bsla\b|reopened|first-contact|test the fix|explained|instead of just saying no|tell \w+ what to do instead|offered a proper/i],
  ['security', /attacker|phishing|ransomware|isolat|encrypt|\bmfa\b|sessions|security|their password|must change at next sign-in|password the attacker|what she opened/i],
  ['diagnose', /scope|root cause|nslookup|\bprove\b|error message|line test|whole office|is it just you|time zone .* times|location in the directory|local spooler|flushed|found the invoice|bundler/i],
];

function skillOf(reason) {
  const text = String(reason || '');
  for (const [id, re] of HD_SKILL_RULES) if (re.test(text)) return id;
  return 'change';
}

// results: [{ id, score, ded: [[pts, reason]], good: [reason] }] for the tickets closed this run.
// penalties: [{ pts, msg }] for collateral damage that no ticket asked for.
// Each skill scores the average, over the tickets where it came up, of 100 minus the points lost on it.
// A skill that never came up is null ("not tested this shift").
function skillScores(results, penalties = []) {
  const per = Object.fromEntries(HD_SKILLS.map(s => [s.id, { seen: [], lost: [] }]));
  for (const r of results) {
    const lost = {};
    for (const g of r.good || []) lost[skillOf(g)] ??= 0;
    for (const [pts, why] of r.ded || []) {
      const k = skillOf(why);
      lost[k] = (lost[k] || 0) + pts;
      per[k].lost.push({ id: r.id, pts, why });
    }
    for (const k of Object.keys(lost)) { per[k].seen.push(Math.max(0, 100 - lost[k])); per[k].worst = Math.max(per[k].worst || 0, lost[k]); }
  }
  for (const p of penalties) {
    per.change.seen.push(Math.max(0, 100 - p.pts));
    per.change.worst = Math.max(per.change.worst || 0, p.pts);
    per.change.lost.push({ id: null, pts: p.pts, why: p.msg });
  }
  return HD_SKILLS.map(s => {
    const x = per[s.id];
    const score = x.seen.length ? Math.round(x.seen.reduce((a, b) => a + b, 0) / x.seen.length) : null;
    return { ...s, score, worst: x.worst || 0, lost: x.lost.sort((a, b) => b.pts - a.pts), tickets: [...new Set(x.lost.map(l => l.id).filter(Boolean))] };
  });
}

// Weak: a low average, or one ticket where the skill cost 25 points or more. One big miss matters even
// when the other tickets went fine (escalating a phish without signing the attacker out, say).
const WEAK_BELOW = 75;
const BIG_MISS = 25;
const weakSkills = scores => scores.filter(s => s.score != null && (s.score < WEAK_BELOW || s.worst >= BIG_MISS));

// Tickets come back until you clear them: the latest score you got on a ticket, in any kind of run,
// decides. Below CLEAR_AT it's still waiting.
const CLEAR_AT = 80;
function comebacks(history) {
  const last = new Map();
  for (const e of history) for (const [id, score] of Object.entries(e.tickets || {})) last.set(id, { id, score, shift: e.shift, at: e.at });
  return [...last.values()].filter(x => x.score < CLEAR_AT).sort((a, b) => a.score - b.score);
}

// Readiness on the start page: each skill averaged over the last `n` runs that tested it.
function readiness(history, n = 5) {
  return HD_SKILLS.map(s => {
    const vals = history.map(e => e.skills?.[s.id]).filter(v => typeof v === 'number').slice(-n);
    return { ...s, score: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null };
  });
}

// A drill replays only some tickets. Tickets in the same incident group come together, because the
// right move on a duplicate is to link it to the one you escalated.
function drillIds(ids, scenarios) {
  const want = new Set(ids);
  const groups = new Set(scenarios.filter(s => want.has(s.id) && s.group).map(s => s.group));
  return scenarios.filter(s => want.has(s.id) || (s.group && groups.has(s.group))).map(s => s.id);
}
