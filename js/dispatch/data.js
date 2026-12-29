// World data for the Service Coordinator mode: the fictional MSP "Northbound IT",
// its technicians, its client companies and the dispatch playbook.
// Times are minutes from Thursday 00:00 (480 = Thu 08:00, 1440 + 480 = Fri 08:00).

const DAY = 1440;
const SHIFT_START = 480;  // 08:00
const SHIFT_END = 1020;   // 17:00
const TRAVEL_MIN = 30;    // every onsite visit gets a travel block before it

const SKILLS = ['M365', 'Windows', 'Mac', 'Printers', 'Hardware', 'Network', 'Firewall', 'Servers', 'Backup', 'Security', 'Onboarding'];
const BOARDS = ['Help Desk', 'Infrastructure', 'Field Services', 'Security', 'Projects & Onboarding'];
const IMPACTS = ['One user', 'Several users or a VIP', 'Whole site or business'];
const URGENCIES = ['Low: can keep working', 'Medium: slowed down', 'High: can\'t work, or deadline today'];
// Suggested priority = MATRIX[impact][urgency]
const MATRIX = [['P4', 'P3', 'P3'], ['P4', 'P3', 'P2'], ['P3', 'P2', 'P1']];
const PRIORITIES = ['P1', 'P2', 'P3', 'P4'];
const ESTIMATES = [15, 30, 45, 60, 90, 120];

// First-response targets in minutes, by agreement
const SLA = {
  premium: { P1: 15, P2: 30, P3: 60, P4: 240 },
  standard: { P1: 30, P2: 60, P3: 120, P4: 480 },
  block: { P1: 60, P2: 120, P3: 240, P4: 480 },
};

const TECHS = {
  sipho: {
    name: 'Sipho Dlamini', role: 'Tier 3 · Network engineer', skills: ['Network', 'Firewall', 'Servers'], onsite: false,
    start: 480, end: 840,
    note: 'Works remotely from Cape Town, so his day ends at 14:00 our time. The only engineer Harbor Dental allows on their firewall.',
  },
  maya: {
    name: 'Maya Chen', role: 'Tier 2 · Systems engineer', skills: ['M365', 'Windows', 'Servers', 'Backup', 'Security'], onsite: false,
    start: 480, end: 1020,
    note: 'Our security lead. Spends Thursday afternoons on the Keller & Finch server migration project.',
  },
  ana: {
    name: 'Ana Ribeiro', role: 'Tier 1 · Service desk', skills: ['M365', 'Windows', 'Mac', 'Printers', 'Onboarding'], onsite: false,
    start: 480, end: 1020,
    note: 'Runs most new-starter setups. Happy on Macs.',
  },
  ben: {
    name: 'Ben Carter', role: 'Tier 1 · Service desk', skills: ['M365', 'Windows', 'Mac', 'Printers'], onsite: false,
    start: 480, end: 1020,
    note: 'Picked up two of yesterday\'s tickets for today.',
  },
  luis: {
    name: 'Luis Romero', role: 'Field technician', skills: ['Hardware', 'Printers', 'Network', 'Windows'], onsite: true,
    start: 480, end: 1020,
    note: 'Our only field tech. Drives between sites, so every visit needs travel time.',
  },
  // Only on the board in the after-hours shift (seed 'night'). abs: start and end are absolute minutes.
  jordan: {
    name: 'Jordan Blake', role: 'On-call engineer (after hours)', skills: ['M365', 'Windows', 'Servers', 'Backup', 'Network', 'Security'], onsite: true,
    start: 1020, end: DAY + 480, abs: true, night: true,
    note: 'On call 17:00–08:00 from home, and can drive out for a P1. Every booking wakes them up, so only page them for work that can\'t wait until morning (PB-13).',
  },
};

// Calendar blocks that exist before the shift starts. soft = can be bumped for urgent work (at a cost).
function baseBlocks() {
  const b = [];
  for (const d of [0, DAY]) {
    b.push({ tech: 'maya', start: d + 570, dur: 30, kind: 'meeting', label: 'Team stand-up', soft: true });
    b.push({ tech: 'maya', start: d + 720, dur: 30, kind: 'lunch', label: 'Lunch', soft: true });
    b.push({ tech: 'ana', start: d + 750, dur: 30, kind: 'lunch', label: 'Lunch', soft: true });
    b.push({ tech: 'ben', start: d + 720, dur: 30, kind: 'lunch', label: 'Lunch', soft: true });
    b.push({ tech: 'luis', start: d + 780, dur: 30, kind: 'lunch', label: 'Lunch', soft: true });
  }
  b.push({ tech: 'maya', start: 840, dur: 120, kind: 'project', label: 'Project: KFL server migration', soft: true });
  b.push({ tech: 'ana', start: 900, dur: 60, kind: 'meeting', label: 'Training: Intune', soft: true });
  b.push({ tech: 'luis', start: 480, dur: 30, kind: 'travel', label: 'Travel', soft: false });
  b.push({ tech: 'luis', start: 510, dur: 90, kind: 'job', label: 'Brightline: dock swap (booked yesterday)', soft: false });
  return b;
}

// Events that happen to the team during the shift
const TEAM_EVENTS = [
  { kind: 'sick', at: 585, window: [555, 630], tech: 'ben', text: 'Ben Carter: "Sorry, I\'ve been sick all morning. I\'m heading home, and the doctor has signed me off until Monday."' },
];

// Extra disruptions for seeded shifts (never in 'classic'). buildShift draws one or two of these.
//   out:  the tech is off the board for `dur` minutes from the moment it happens. Anything booked
//         with them in that time (travel included) can't go ahead: move it and tell the client.
//   move: the client asks to move a carried-over appointment to tomorrow. Skipped if the work
//         has already started. With `blocked: [start, end]` the client can't take the visit in that
//         time instead, so it moves later today, and a visit left inside it is wasted.
const DISRUPTIONS = [
  { id: 'van', kind: 'out', tech: 'luis', window: [600, 780], dur: 90, label: 'Van broken down',
    text: 'Luis Romero: "My van won\'t start. Roadside assistance says 90 minutes, so I can\'t get to a site until {until}."' },
  { id: 'vpn', kind: 'out', tech: 'maya', window: [555, 780], dur: 60, label: 'Internal outage',
    text: 'Dana Whitaker (Service Manager): "Our own VPN is down, so I\'ve pulled Maya onto it. She\'s off the board until {until}."' },
  { id: 'move', kind: 'move', ticket: '4476', contact: 'lpark', window: [660, 750],
    text: 'Hi, our Eastgate front desk is closing early today for staff training, so nobody will be there to test a scan. Could we move the scan-to-email setup to tomorrow instead? Thanks, Lena' },
  { id: 'ups', kind: 'move', ticket: '4478', contact: 'bldesk', window: [570, 750], blocked: [810, 900],
    text: 'Heads-up from the Brightline desk: the fire marshal is inspecting the HQ comms room today from 13:30 to 15:00, and nobody can be in there while they do. Could Luis come at 15:30 instead of 14:00? Brightline team' },
];

const INTERNAL = {
  sm: { name: 'Dana Whitaker', role: 'Service Manager' },
  am: { name: 'Rob Hale', role: 'Account Manager' },
  oncall: { name: 'Jordan Blake', role: 'On-call engineer (17:00–08:00)' },
};

const CLIENTS = {
  hdg: {
    name: 'Harbor Dental Group', agreement: 'Premium managed', sla: 'premium',
    sites: 'Downtown, Northside and Eastgate clinics',
    contacts: {
      areyes: { name: 'Dr. Amara Reyes', role: 'Owner & lead dentist', auth: true, vip: true },
      lpark: { name: 'Lena Park', role: 'Practice manager', auth: true },
      jfox: { name: 'Jamie Fox', role: 'Front desk, Downtown', auth: false },
    },
    notes: [
      'Onsite visits only 12:00–13:00 (clinic lunch) or after 17:00, unless it\'s a P1. Patients are in the chairs the rest of the day.',
      'Firewall and network changes: Sipho Dlamini only. The client asked for one named engineer after an outage last year.',
      'Patient data lives on HDG-DC01. A failed backup is never "just an alert".',
    ],
    onsite: [[720, 780]], onsiteText: '12:00–13:00',
    vendors: ['Comcast Business (ISP)', 'Dell (hardware warranty)', 'ClearView Imaging (X-ray software)', 'Microsoft'],
  },
  kfl: {
    name: 'Keller & Finch LLP', agreement: 'Premium managed', sla: 'premium',
    sites: 'One office, downtown',
    contacts: {
      tkeller: { name: 'Tom Keller', role: 'Managing partner', auth: true, vip: true },
      msantos: { name: 'Maria Santos', role: 'Office manager (IT contact)', auth: true },
      jmorrow: { name: 'Jake Morrow', role: 'Paralegal', auth: false },
    },
    notes: [
      'Access to shares, new users and mailbox changes need approval from Maria Santos or a partner. Ask them directly, never through the requester.',
      'Their email domain is kellerfinch.com. Watch for lookalike domains.',
      'Client matters are confidential. Don\'t discuss one person\'s request with another staff member.',
      'Leavers: Maria tells us in confidence. Block sign-in, reset the password, remove their phone from email and convert the mailbox to shared for Maria, at the time she gives and not before.',
      'The office copier is leased from Ricoh, and Ricoh services it under the lease. Copier faults go to Ricoh, not to our technicians.',
    ],
    onsite: [[480, 1020]], onsiteText: 'office hours',
    vendors: ['Spectrum Business (ISP)', 'Lenovo (hardware warranty)', 'Ricoh (copier lease)', 'Microsoft'],
  },
  bl: {
    name: 'Brightline Logistics', agreement: 'Standard, co-managed', sla: 'standard',
    sites: 'HQ (4 floors), Denver office, warehouse',
    contacts: {
      bldesk: { name: 'Brightline IT Service Desk', role: 'Client\'s own Tier 1 desk', auth: true, greet: 'Brightline team' },
      dokafor: { name: 'Daniel Okafor', role: 'CFO (owns the IT budget)', auth: true, vip: true },
      mwebb: { name: 'Marcus Webb', role: 'Warehouse night supervisor', auth: false },
    },
    notes: [
      'Co-managed: Brightline runs its own Tier 1 service desk. When they escalate, the basics are already done. Don\'t bounce it back to Tier 1.',
      'We look after their servers (DC01, FS01, PRINT01) and core network.',
      'Standard agreement: remote support is covered, onsite visits are billed.',
      'Purchases (certificates, licences, hardware) need Daniel Okafor\'s approval: he owns the IT budget. Their desk can approve technical work, not spend.',
    ],
    onsite: [[480, 1020]], onsiteText: 'office hours',
    vendors: ['AT&T Business (ISP)', 'Dell (hardware warranty)', 'Microsoft'],
  },
  oak: {
    name: 'Oakridge Montessori School', agreement: 'Standard managed', sla: 'standard',
    sites: 'One campus, north side',
    contacts: {
      hmoore: { name: 'Helen Moore', role: 'Principal', auth: true, vip: true },
      cjensen: { name: 'Carl Jensen', role: 'Office administrator', auth: true },
      lrivera: { name: 'Lucia Rivera', role: 'Teacher, Room 4', auth: false },
      kosei: { name: 'Kwame Osei', role: 'Teacher, Room 7', auth: false },
      alindgren: { name: 'Anna Lindgren', role: 'Teacher, east wing', auth: false },
    },
    notes: [
      'School hours 07:30–15:30. No onsite visits 11:30–12:30 (lunch and recess). Sign in at the front office.',
      'OAK-LAB-VM01 to VM04 are classroom lab VMs that shut down every night. "Offline" alerts for them are expected: close as no action needed.',
      'The school office pays for Microsoft 365 by card. Renewals have lapsed before.',
      'Standard agreement: remote support is covered, onsite visits are billed.',
    ],
    onsite: [[450, 690], [750, 930]], onsiteText: '07:30–11:30 and 12:30–15:30',
    vendors: ['Verizon Fios (ISP)', 'Epson (projector warranty)', 'Microsoft'],
  },
  pp: {
    name: 'Pixel & Pine Studio', agreement: 'Block hours (prepaid)', sla: 'block', block: 0.5,
    sites: 'Studio loft, arts district',
    contacts: {
      jalvarez: { name: 'Jess Alvarez', role: 'Owner', auth: true, vip: true },
      rkaur: { name: 'Rhea Kaur', role: 'Designer', auth: false },
    },
    notes: [
      'No managed agreement: they buy prepaid blocks of hours.',
      'If the estimate is more than the hours left, get Account Manager approval (a top-up) before any non-emergency work.',
      'All Macs.',
      'Theo Grant (designer) is on leave until the 20th. His MacBook, PP-MBP-03, is switched off at home.',
    ],
    onsite: [[540, 1020]], onsiteText: '09:00–17:00',
    vendors: ['Apple (AppleCare)', 'Comcast Business (ISP)'],
  },
};

const PLAYBOOK = [
  { id: 'PB-01', title: 'Setting priority', tags: 'priority impact urgency matrix p1 p2 p3 p4 vip', body: `
<p>Priority comes from <b>impact</b> (how many people) and <b>urgency</b> (how badly it stops them). Set it from the facts, not from how loud the caller is.</p>
<table class="tbl compact"><thead><tr><th>Impact \\ Urgency</th><th>Low</th><th>Medium</th><th>High</th></tr></thead><tbody>
<tr><td><b>Whole site or business</b></td><td>P3</td><td>P2</td><td>P1</td></tr>
<tr><td><b>Several users or a VIP</b></td><td>P4</td><td>P3</td><td>P2</td></tr>
<tr><td><b>One user</b></td><td>P4</td><td>P3</td><td>P3</td></tr></tbody></table>
<h4>Overrides</h4><ul>
<li><b>Suspected compromised credentials</b> (someone typed a password into a fake page): always <b>P1</b> on the Security board.</li>
<li><b>Two backup failures in a row</b> on a server with client data: <b>P2</b> at least.</li>
<li>Planned requests (new starters, installs next week) are <b>P4</b>. Planned doesn't mean unimportant, it means scheduled.</li></ul>` },
  { id: 'PB-02', title: 'Response SLAs and client updates', tags: 'sla response first acknowledge update cadence', body: `
<p>The SLA clock starts when the ticket arrives and stops at our <b>first human response</b>: answering the call, or a message to the client. Auto-replies don't count.</p>
<table class="tbl compact"><thead><tr><th>Agreement</th><th>P1</th><th>P2</th><th>P3</th><th>P4</th></tr></thead><tbody>
<tr><td>Premium</td><td>15 min</td><td>30 min</td><td>1 h</td><td>4 h</td></tr>
<tr><td>Standard</td><td>30 min</td><td>1 h</td><td>2 h</td><td>8 h</td></tr>
<tr><td>Block hours</td><td>1 h</td><td>2 h</td><td>4 h</td><td>8 h</td></tr></tbody></table>
<ul><li><b>P1s: update the client at least every 30 minutes</b>, even if the update is "still waiting on the ISP".</li>
<li>When an appointment moves, tell the client before they notice.</li>
<li>If a client has to chase us, we've already failed that ticket.</li>
<li><b>A ticket that says nothing</b> ("it's not working") gets the <b>Ask for details</b> message before triage: what they were doing, what the screen says, a screenshot and since when. It waits on the client until they answer (Pending, in Zendesk terms). Don't ask for what the ticket already tells you.</li></ul>` },
  { id: 'PB-03', title: 'Boards and routing', tags: 'board routing skills tier help desk infrastructure field security projects', body: `
<ul><li><b>Help Desk</b>: one user or a few users, fixable remotely. Tier 1 first.</li>
<li><b>Infrastructure</b>: servers, backups, firewalls, internet circuits and monitoring alerts that need work.</li>
<li><b>Field Services</b>: anything that needs hands on hardware. Only Luis goes onsite.</li>
<li><b>Security</b>: phishing, compromised accounts, impersonation. Maya handles these.</li>
<li><b>Projects & Onboarding</b>: new starters and planned work.</li></ul>
<p>Match the <b>skill</b> to the technician (see Team). A ticket sent to the wrong person comes back to you, and the client has waited for nothing.</p>
<p>Always check the client's notes before you dispatch. Some clients name the engineer they allow on certain systems.</p>` },
  { id: 'PB-04', title: 'Scheduling rules', tags: 'schedule dispatch board calendar travel lunch bump double book sick onsite window', body: `
<ol><li><b>Never double-book.</b> Move the other appointment first.</li>
<li><b>Onsite visits need 30 minutes of travel</b> before them. The board adds it for you; it has to fit too.</li>
<li><b>Respect each client's onsite windows</b> (see Clients). Harbor Dental patients are in the chair; Oakridge children are at lunch. Only a P1 overrides a window, not a VIP asking for someone "right now". Offer the workaround and a remote fix first, and keep the visit as a fallback inside the window.</li>
<li><b>Project time and meetings can be bumped for P1 and P2 work only.</b> Don't eat into a tech's lunch unless it's a P1.</li>
<li><b>When a tech goes home sick, re-home every appointment they had left</b> and tell those clients.</li>
<li>Planned work (like a Monday new starter) can go on tomorrow's board. Keep today for today's problems.</li></ol>` },
  { id: 'PB-05', title: 'Approvals and authorized contacts', tags: 'approval authorized contact access share mailbox forwarding verify impersonation leaver offboarding purchase budget certificate', body: `
<p>Each client lists who can approve changes (<b>✓ Authorized</b> in Clients). Access to shared folders, new users, mailbox forwarding and admin rights all need that approval.</p>
<ol><li>Ask the authorized contact <b>directly</b>, using "Request approval". Never let the requester approve their own request.</li>
<li>Don't dispatch until the approval arrives. If it's declined, tell the requester and close the ticket as <b>Declined by client</b>.</li>
<li>Unusual requests from a VIP (forward all my mail, send money, reset my MFA) get verified through a <b>known contact</b> first. Check the sender's domain.</li>
<li><b>Leavers.</b> Cut access at the time the client gives, not earlier: they may not have been told yet. If someone who is leaving asks to take data out (files to a personal account, say), don't action it and don't reply with anything that hints why. Tell the authorized contact privately, and close it as declined once their access has gone.</li>
<li><b>Purchases.</b> Anything we buy for a client (a certificate, licences, hardware) is approved by whoever owns their budget, even when another contact can approve technical work. Check the client notes for who that is.</li></ol>` },
  { id: 'PB-06', title: 'Monitoring alerts', tags: 'alert rmm noise disk backup offline heartbeat certificate ssl expiry', body: `
<p>Alerts from our RMM land on the board automatically. For each one, decide: <b>actionable</b> or <b>noise</b>.</p>
<ul><li>Check the client notes first. Some devices are expected to go offline (lab VMs, laptops that go home).</li>
<li>Noise: close as <b>No action needed</b>, with a note saying why. Don't send a tech.</li>
<li>Disk space above 90% on a server: P3, Infrastructure. Fix it before it hits 100%.</li>
<li>Backups: one failure, watch it. <b>Two in a row: P2</b>, Infrastructure, fix it today.</li>
<li>A certificate about to expire isn't noise, even though nothing is broken yet. P3, and book the renewal before the last working day ahead of the expiry.</li></ul>` },
  { id: 'PB-07', title: 'Block hours and billing', tags: 'block hours billing account manager top up quote prepaid', body: `
<p>Block-hours clients prepay for time. Before you schedule work, compare the <b>estimate</b> to the <b>hours left</b> (Clients page).</p>
<ul><li>Enough hours: schedule as normal.</li>
<li>Not enough: <b>escalate to the Account Manager</b> first. They'll call the client about a top-up. Don't dispatch until they say go.</li>
<li>Work done without approval is usually written off, and the client is surprised by the bill.</li></ul>` },
  { id: 'PB-08', title: 'Vendors, ISPs and RMAs', tags: 'vendor isp rma warranty case eta dell comcast', body: `
<ul><li>When a tech says the fault is with a vendor (ISP, hardware warranty), <b>you</b> open the vendor case with "Log vendor case". The tech keeps working the problem.</li>
<li>Pass the vendor's reference and ETA to the client straight away with a status update.</li>
<li>When an RMA part arrives, schedule the install inside the client's onsite window and send them an appointment confirmation.</li>
<li>Equipment that's leased or under a service contract (a client's copier, say) goes straight to that vendor. Our techs don't touch it, and the client hears the vendor's ETA from you.</li>
<li>Line-of-business software (a clinic's X-ray imaging, say) has its own vendor support. When our tech has ruled out the PC, the driver and the cable, open a case with that vendor.</li>
<li>Provider notices (planned maintenance, outages elsewhere) need no tech. Pass them on to the client and close as <b>No action needed</b>.</li></ul>` },
  { id: 'PB-09', title: 'Duplicates and major incidents', tags: 'duplicate merge parent child major incident service manager p1', body: `
<ul><li>Several people reporting the same fault is <b>one incident</b>. Pick one ticket as the parent and <b>merge</b> the rest into it. One tech, one fix, one set of updates.</li>
<li>Raise the parent's priority to match the real impact.</li>
<li><b>Notify the Service Manager for every P1</b> and for security incidents. Don't page them for routine tickets.</li></ul>` },
  { id: 'PB-10', title: 'Closing tickets', tags: 'close resolved confirm noise declined', body: `
<ol><li>When the tech marks the work <b>Completed</b>, send the client a <b>resolution confirmation</b>.</li>
<li>Close with the right reason: <b>Resolved</b>, <b>No action needed</b> (noise), or <b>Declined by client</b>.</li>
<li>Write a note the next person can use. "Done" isn't a note.</li>
<li>Never tell a client it's fixed before the tech says so.</li></ol>` },
  { id: 'PB-11', title: 'Shift handover', tags: 'handover on-call evening overnight end of shift summary', body: `
<p>At 17:00 the on-call engineer, <b>Jordan Blake</b>, takes over until 08:00. Jordan only knows what you hand over.</p>
<ul><li>Flag every <b>P1 or P2 that's still open</b>.</li>
<li>Flag anything <b>waiting on a vendor or an approval</b>, so Jordan knows who might call back.</li>
<li>Flag work that <b>nobody owns</b>: not booked, handed back, or still booked with someone who can't do it.</li>
<li>Every flag gets a note with the next step. "See ticket" isn't a note.</li>
<li>Always write a one-line summary of the shift, even when it was quiet.</li></ul>
<p>Work that's already booked for tomorrow with someone who'll be in doesn't need flagging. On-call needs the short list, not the whole board.</p>` },
  { id: 'PB-12', title: 'Time entries and billing', tags: 'time entry billing billable covered agreement block hours invoice', body: `
<p>When a technician finishes, their time lands on the ticket as a <b>time entry</b>. Code every entry before you close the ticket. Uncoded time can't be invoiced or reported.</p>
<table class="tbl compact"><thead><tr><th>Work</th><th>Code</th></tr></thead><tbody>
<tr><td>Any work for a <b>block-hours</b> client</td><td><b>Block hours</b> (it comes off their prepaid balance)</td></tr>
<tr><td><b>Projects &amp; Onboarding</b> work (new starters, planned projects), for any client</td><td><b>Billable</b></td></tr>
<tr><td><b>Onsite visits</b> on a <b>standard</b> agreement</td><td><b>Billable</b> (standard covers remote support only)</td></tr>
<tr><td><b>After-hours work</b> (17:00–08:00) on a <b>standard</b> agreement</td><td><b>Billable</b> at the after-hours rate (PB-13)</td></tr>
<tr><td>Everything else on a managed agreement (premium covers onsite too)</td><td><b>Covered by agreement</b></td></tr></tbody></table>
<ul><li>Billing covered work makes an angry client and a credit note. Giving away billable work is lost revenue.</li>
<li>Check the agreement on the Clients page if you're not sure.</li></ul>` },
  { id: 'PB-13', title: 'After hours and on-call', tags: 'after hours on-call overnight night call-out page wake jordan morning premium standard', body: `
<p>From 17:00 to 08:00 <b>Jordan Blake</b> is the only engineer. Booking Jordan tonight means waking them up, so decide what really can't wait.</p>
<table class="tbl compact"><thead><tr><th>Agreement</th><th>Book Jordan tonight for</th><th>Everything else</th></tr></thead><tbody>
<tr><td>Premium</td><td><b>P1 and P2</b> (24/7 cover)</td><td rowspan="3">Acknowledge it tonight, then book it on <b>Friday's board</b> with the day team.</td></tr>
<tr><td>Standard</td><td><b>P1 only</b>, billed at the after-hours rate</td></tr>
<tr><td>Block hours</td><td><b>P1 only</b>, off the block</td></tr></tbody></table>
<ul><li>"First thing tomorrow" work goes on Friday's board at 08:00 or later, with the right day tech and inside the client's onsite window.</li>
<li>Remember who's out tomorrow before you book them. The day coordinator's note is on the Team page.</li>
<li>Every other rule still applies: page the Service Manager for P1s, update P1 clients every 30 minutes, check block hours, pass on provider notices.</li>
<li>At 08:00 hand over to the day coordinator. Flag what's still open and urgent, and anything waiting on someone. Work already booked with a day tech doesn't need a flag.</li></ul>` },
  { id: 'PB-14', title: 'Client satisfaction', tags: 'csat survey satisfaction rating feedback complaint stars follow up', body: `
<p>When you close a ticket as <b>Resolved</b>, the client gets a one-question survey: how did we do, from 1 to 5. Clients score what they saw: how fast we answered, whether they had to chase, whether we told them about changes, and whether we confirmed it was done.</p>
<ul><li><b>4 or 5</b>: nothing to do. CSAT is the share of surveys that score 4 or 5.</li>
<li><b>3 or lower is a complaint.</b> Reply within the hour: thank them, apologise, own what went wrong in their words, and say what happens next. Don't argue with the score. Leave it longer and the client takes it to the Service Manager themselves (PB-15).</li>
<li>Low scores show on the Service Board until you've replied. Open the closed ticket to answer.</li>
<li>The best way to avoid a low score is the rest of this playbook: respond inside the SLA, update before they chase, and confirm the fix before you close.</li></ul>` },
  { id: 'PB-15', title: 'Complaints', tags: 'complaint angry vip escalation apology service manager account manager repeat fault senior', body: `
<p>A complaint is a client telling you we let them down, on the phone, by email or in a low survey score. Being calm and quick matters more than being right.</p>
<h4>On the call</h4><ul>
<li>Let them finish. Don't interrupt, defend the last technician or quote the contract.</li>
<li>Say sorry for how it has affected them, in their words ("lost lesson plans", "a week later it's back").</li>
<li>Tell them what happens next and when: who is fixing it, when you'll update them, and a date you'll check back.</li></ul>
<h4>Straight after</h4><ol>
<li>Send the <b>Apology and plan</b> message before anything else. A "we've logged your ticket" reply to a complaint makes it worse.</li>
<li><b>Page the Service Manager within 30 minutes.</b> Dana calls the client herself and decides if anything else is owed.</li>
<li><b>Tell the Account Manager.</b> Rob owns the relationship and the renewal, so he must never hear about a complaint from the client first.</li>
<li><b>Fix the cause, not the symptom.</b> If quick fixes have already failed, book a Tier 2 or Tier 3 engineer. A third Tier 1 visit is the complaint happening again.</li></ol>
<p>A low survey score left unanswered for an hour turns into a complaint to the Service Manager, and costs you more than the score did.</p>` },
  { id: 'PB-16', title: 'Major incidents', tags: 'major incident outage multiple clients microsoft 365 bridge updates post-incident review pir exchange outlook status page scam', body: `
<p>A <b>major incident</b> is one fault hurting several clients at once: a Microsoft 365 outage, a shared hosting failure, our own RMM going down. You stop working ticket by ticket and run it as one incident.</p>
<ol><li><b>Spot the pattern.</b> Two or three clients reporting the same symptom within minutes is not a coincidence.</li>
<li><b>Declare it</b> on the first ticket and triage that one as a P1. Link every other client's ticket to it, so there is one place for notes, one technician and one set of updates.</li>
<li><b>Page the Service Manager within 15 minutes</b> of the first report.</li>
<li><b>Open the vendor case</b> (Microsoft, the ISP, the host) to get an incident number and an ETA you can pass on.</li>
<li><b>Update every affected client at least every 30 minutes</b>, even when the news is "no change". Updates sent from the incident reach every linked client. Always say when the next update is due.</li>
<li><b>Keep the rest of the desk running.</b> Tickets that only look related (one printer, one expired password) are separate. Linking them to the incident hides them.</li>
<li><b>Close it properly.</b> Confirm the fix to every linked client, then write the <b>post-incident review</b> for the Service Manager: the cause, who was affected, when it started and ended, and what changes so it goes better next time.</li></ol>
<h4>When the vendor is the one down</h4><ul>
<li>If the Microsoft 365 admin center won't load, check the public status page (status.cloud.microsoft) for the incident number.</li>
<li>Nobody fixes a cloud outage from a client's PC. Stop staff reinstalling Office or deleting Outlook profiles: the cached copy is the only mail they can read until it's back.</li>
<li>"Some users are recovering" is not "fixed". Don't confirm a fix, or close the incident, until the vendor says it's resolved or mitigated.</li>
<li>Mail sent during an Exchange Online outage is queued and retried, not lost. Say so in your updates.</li>
<li>Outages bring out scammers posing as Microsoft support. A call like that is its own Security ticket, not part of the incident.</li></ul>` },
];
