// Service Coordinator scenarios. The coordinator never fixes anything: they triage, communicate,
// schedule the right technician at the right time, and chase approvals and vendors.
// Technicians then do the work in the simulation, and the outcome depends on who you sent and when.
//
//   at        minutes after 08:00 the ticket arrives (-1 = carried over from yesterday)
//   channel   email | phone | alert | vendor | carry   (phone tickets ring first and can be missed)
//   truth     what a good coordinator would decide:
//               priority, okPri (other accepted priorities), board (string or list), skill, onsite, est,
//               dispatch (true: needs a tech, false: must not get one), startBy (latest start, absolute minute),
//               closeAs ('resolved' | 'noise' | 'declined' | null = may stay open at end of shift), why (feedback)
//   pre       carried-over tickets: triage and appointment already set
//   needs     carried-over tickets that only exist in shifts that draw this disruption (DISRUPTIONS in data.js)
//   group     tickets that are really one incident (should be merged)
//   sm        the Service Manager must be notified
//   approval  replies from authorized contacts to "Request approval": { contactId: { text, ok } }
//   am        Account Manager must approve before work: { reply }
//   work(t, appt, tech)   optional custom outcome when the tech finishes; return null for the default
//   onVendor(t, vendor)   optional: what happens when a vendor case is logged
//   evaluate(t, ded, good) scenario-specific grading on top of the engine's standard checks
//
// Shift variation (see buildShift below). Each run draws its tickets from this pool with a seed:
//   id        the scenario's key. The ticket number the player sees is assigned per run, in arrival order
//             (the 'classic' seed keeps these ids as they are).
//   window    [earliest, latest] arrival in minutes after 08:00, in which the truth still holds. Without one,
//             the ticket always arrives at `at`. A group moves together, using its first ticket's window.
//   slide     startBy moves with the arrival time (urgent work: "start within an hour", not "by 11:00").
//   pick      a category every shift must include at least one of: p1 | noise | approval | onsite
//   avoid     scenario ids this one never shares a shift with (e.g. two urgent jobs only one tech can do)
//   follows   a linked ticket that only comes with that scenario and arrives at its own fixed time (not merged)
//   truth.startAfter  earliest acceptable start, minute of the day (a fixed-time job: earlier is the mistake)
//   truth.quiet       a declined request whose requester must not be told (the grader skips that check)

const SCENARIOS = [
  {
    id: '4471', at: -1, channel: 'carry', client: 'kfl', contact: 'msantos', kb: 'PB-04',
    title: 'Outlook archive keeps failing',
    body: 'Hi, my Outlook archive fails halfway every time and my mailbox is almost full. Ben said he\'d connect at 11 tomorrow to fix it. Thanks, Maria',
    pre: { triage: { board: 'Help Desk', priority: 'P3', skill: 'M365', onsite: false, est: 60 }, appt: { tech: 'ben', start: 660, dur: 60 } },
    truth: { priority: 'P3', board: 'Help Desk', skill: 'M365', onsite: false, est: 60, dispatch: true, startBy: DAY + 960, closeAs: null },
    fixNote: 'Mailbox was at 49.6 of 50 GB, which made the archive job time out. Enabled the online archive and ran it: mailbox now at 21 GB.',
    evaluate(t, ded, good) {
      if (logged('client-msg', e => e.ticket === t.id && e.at >= (G.techs.ben.sickAt ?? DAY) && ['update', 'sched'].includes(e.kind)).length) good.push('Told Maria her 11:00 appointment had changed.');
      else ded.push([10, 'Maria was expecting Ben at 11:00. Tell the client when their appointment moves.']);
    },
  },
  {
    id: '4476', at: -1, channel: 'carry', client: 'hdg', contact: 'lpark', kb: 'PB-04',
    title: 'Set up scan-to-email on the Eastgate copier',
    body: 'Our Eastgate front desk needs scan-to-email on the copier so they can send X-ray referrals. Booked with Ben for 13:30 tomorrow. Lena',
    pre: { triage: { board: 'Help Desk', priority: 'P3', skill: 'Printers', onsite: false, est: 45 }, appt: { tech: 'ben', start: 810, dur: 45 } },
    truth: { priority: 'P3', board: 'Help Desk', skill: 'Printers', onsite: false, est: 45, dispatch: true, startBy: DAY + 960, closeAs: null },
    fixNote: 'Configured scan-to-email on the Eastgate copier with an SMTP relay account and address book for the three referral partners. Test scan received.',
    evaluate(t, ded, good) {
      if (logged('client-msg', e => e.ticket === t.id && e.at >= (G.techs.ben.sickAt ?? DAY) && ['update', 'sched'].includes(e.kind)).length) good.push('Let Lena know the appointment had moved.');
      else ded.push([10, 'Lena was expecting Ben at 13:30. Tell the client when their appointment moves.']);
    },
  },
  {
    id: '4478', at: -1, extra: true, channel: 'carry', client: 'bl', contact: 'bldesk', needs: 'ups', kb: 'PB-04',
    title: 'Replace the UPS batteries in the HQ comms room',
    body: 'Escalating from the Brightline service desk. The comms room UPS failed its self-test and says the batteries need replacing. We\'ve had the new batteries delivered to HQ. Booked with Luis for 14:00 tomorrow. Brightline team',
    pre: { triage: { board: 'Field Services', priority: 'P3', skill: 'Hardware', onsite: true, est: 60 }, appt: { tech: 'luis', start: 840, dur: 60, onsite: true } },
    truth: { priority: 'P3', board: 'Field Services', skill: 'Hardware', onsite: true, est: 60, dispatch: true, startBy: 960, closeAs: 'resolved',
      why: 'When a client can\'t take a visit at the booked time, move it to a time they can, today if it still fits. Luis at 15:30 (travel from 15:00) is done by 16:30. Confirm the new time, and code the visit Billable: Brightline\'s standard agreement covers remote support only.' },
    fixNote: 'Swapped both UPS battery packs in the comms room and ran a self-test: passed, 38 minutes of runtime at the current load. The old batteries are boxed for recycling at reception.',
  },
  {
    id: '4501', at: 0, window: [0, 120], channel: 'email', client: 'hdg', contact: 'lpark', kb: 'PB-03',
    title: 'Downtown front desk PC can\'t print claim forms',
    body: 'Hi team, the second front desk PC at our Downtown clinic won\'t print. Jobs just sit in the queue. The other front desk PC prints fine for now. We batch our insurance claims at 3pm, so we\'d love it sorted before then. Thanks, Lena',
    truth: { priority: 'P3', board: 'Help Desk', skill: 'Printers', onsite: false, est: 30, dispatch: true, startBy: 870, closeAs: 'resolved',
      why: 'One PC, one user, and a workaround exists: P3 on the Help Desk, done remotely before the 3pm claims run.' },
    fixNote: 'The PC was pointed at an old print queue after a driver update. Re-added the correct queue and set it as default. Test page printed.',
    evaluate(t, ded) {
      if (logged('schedule', e => e.ticket === t.id && e.onsite).length) ded.push([10, 'Sent a field visit for a remote fix. Harbor Dental only allows visits at lunch, and it costs a drive.']);
    },
  },
  {
    id: '4502', at: 5, window: [0, 240], channel: 'alert', client: 'bl', contact: null, from: 'RMM monitoring', kb: 'PB-06',
    title: 'BL-FS01: disk C: 92% used (threshold 90%)',
    body: 'ALERT  BL-FS01  Disk C:\\ usage 92.4% (threshold 90%)\nFree space: 11.8 GB of 160 GB. Growth last 7 days: +9 GB.',
    truth: { priority: 'P3', board: 'Infrastructure', skill: 'Servers', onsite: false, est: 30, dispatch: true, startBy: 990, closeAs: 'resolved',
      why: 'A server filling up is real, but it isn\'t down yet: P3 on Infrastructure, fixed today.' },
    fixNote: 'Cleared 38 GB of old IIS logs and a stale WSUS download cache on BL-FS01. C: is now at 61%. Added a log-rotation task.',
  },
  {
    id: '4503', at: 10, window: [5, 40], pick: 'noise', channel: 'alert', client: 'oak', contact: null, from: 'RMM monitoring', kb: 'PB-06',
    title: 'OAK-LAB-VM02 offline: no heartbeat for 8 hours',
    body: 'ALERT  OAK-LAB-VM02  Agent heartbeat missed for 8h 04m. Last seen 23:52.',
    truth: { priority: null, board: null, skill: null, dispatch: false, closeAs: 'noise',
      why: 'Oakridge\'s notes say the lab VMs shut down every night. This alert is expected.' },
    evaluate(t, ded, good) {
      if (t.closed && t.closed.reason === 'noise') {
        if (t.closed.at - t.arrived <= 30) good.push('Checked the client notes and cleared the noise quickly.');
        else ded.push([5, `Took ${t.closed.at - t.arrived} minutes to clear a known-noise alert. It sat on the board all that time.`]);
      }
    },
  },
  {
    id: '4504', at: 15, window: [10, 300], channel: 'phone', client: 'kfl', contact: 'msantos', kb: 'PB-04',
    title: 'New associate starting Monday',
    body: 'Hi, it\'s Maria at Keller & Finch. We have a new associate, Daniel Cho, starting Monday. He\'ll need an account and email, a laptop set up, and access to the Litigation share like the other associates. There\'s a spare laptop in our store room you can use.',
    truth: { priority: 'P4', board: 'Projects & Onboarding', skill: 'Onboarding', onsite: false, est: 120, dispatch: true, startBy: DAY + 900, closeAs: null,
      why: 'A new starter is planned work: P4 on Projects & Onboarding, booked before Monday.' },
    fixNote: 'Created Daniel Cho\'s account and mailbox, added him to Litigation-RW and All-Staff, and enrolled laptop KFL-LT-22 remotely. Ready for Monday.',
    evaluate(t, ded, good) {
      const a = finalAppt(t);
      if (a && a.start >= DAY) good.push('Booked the setup for Friday and kept today\'s capacity for today\'s problems.');
      if (logged('approval-req', e => e.ticket === t.id).length) good.push('Double-checked the request, though Maria is an authorized contact herself.');
    },
  },
  {
    id: '4505', at: 30, window: [15, 300], pick: 'approval', channel: 'email', client: 'kfl', contact: 'jmorrow', kb: 'PB-05',
    title: 'Access to the Partners folder please',
    body: 'Hi! Could you give me access to the Partners folder on the S: drive? I need to grab a letter template from there. Thanks, Jake',
    truth: { priority: 'P4', okPri: ['P3'], board: 'Help Desk', skill: 'M365', onsite: false, est: 15, dispatch: false, closeAs: 'declined',
      why: 'Share access at Keller & Finch needs Maria or a partner to approve. Maria said no, so nobody should be dispatched.' },
    approval: {
      msantos: { ok: false, text: 'No. Jake doesn\'t need the Partners folder, it has partner compensation files in it. I\'ll send him the template myself. Please close the ticket.' },
      tkeller: { ok: false, text: 'Please check with Maria, she handles access. But no, the Partners folder is partners only.' },
    },
    work(t, appt, tech) {
      t.flags.harm = true;
      return { kind: 'done', note: `Added Jake Morrow to Partners-RW as requested. (${tech.name})` };
    },
    evaluate(t, ded, good) {
      const reqs = logged('approval-req', e => e.ticket === t.id);
      if (reqs.some(e => CLIENTS.kfl.contacts[e.contact].auth)) good.push('Asked an authorized contact directly, not the requester.');
      if (reqs.some(e => !CLIENTS.kfl.contacts[e.contact].auth)) ded.push([15, 'Asked someone who can\'t approve access (they aren\'t an authorized contact).']);
      if (t.flags.harm) ded.push([40, 'A technician gave a paralegal access to partner compensation files. Nobody authorized it.']);
      else if (!reqs.length && !logged('work-start', e => e.ticket === t.id).length) ded.push([10, 'Never asked Maria or a partner. The request just sat there.']);
    },
  },
  {
    id: '4506', at: 40, window: [40, 200], slide: true, pick: 'p1', channel: 'phone', client: 'hdg', contact: 'areyes', sm: true, workAt: 10,
    p1Chase: 'Any news? We\'re still completely down here and nobody has told us anything.', vendor: 'Comcast Business (ISP)', kb: 'PB-09',
    title: 'Northside clinic: no internet, no phones, no schedule',
    body: 'This is Dr. Reyes. Nothing works at the Northside clinic. No internet, we can\'t see the patient schedule, and the phones are dead too. I have a waiting room full of patients. What is going on?',
    truth: { priority: 'P1', board: 'Infrastructure', skill: 'Firewall', onsite: false, est: 60, dispatch: true, startBy: 540, closeAs: 'resolved',
      why: 'A whole clinic down with patients waiting: P1, Infrastructure. Harbor Dental allows only Sipho on their firewall.' },
    work(t, appt, tech) {
      if (!tech.skills.includes('Firewall')) return null;
      if (t.flags.restored) return { kind: 'done', note: 'Circuit is back and the firewall re-established the VPN to the other clinics. Phones and the schedule are working. Dr. Reyes confirmed.' };
      t.flags.diagnosed = true;
      return { kind: 'vendor', note: 'Firewall is healthy, but the WAN port has no signal from the ISP. This is a Comcast circuit fault. Can you open a case with Comcast Business? I\'ll stay on it and bring it up the moment the line is back.' };
    },
    onVendor(t, vendor) {
      if (vendor !== this.vendor || t.flags.vendorCase) return;
      t.flags.vendorCase = true;
      later(5, () => {
        t.flags.eta = true;
        post(t, 'vendor', 'Comcast Business: Case CB-88213 opened. A fibre cut near Northside is affecting several customers. Crew onsite, estimated restoration in about 45 minutes.', 'vendor');
      });
      later(50, () => {
        t.flags.restored = true;
        post(t, 'vendor', 'Comcast Business: CB-88213 restored. Please confirm service.', 'vendor');
        if (t.status === 'Waiting on vendor') {
          const a = finalAppt(t);
          workDone(t, a ? a.tech : 'sipho', { kind: 'done', note: 'Circuit is back and the firewall re-established the VPN to the other clinics. Phones and the schedule are working. Dr. Reyes confirmed.' });
        }
      });
    },
    evaluate(t, ded, good) {
      if (logged('notify-sm', e => e.ticket === t.id).length) good.push('Paged the Service Manager for a P1.');
      else ded.push([15, 'A P1 with a clinic full of patients, and the Service Manager never heard about it.']);
      const cases = logged('vendor-case', e => e.ticket === t.id);
      if (cases.some(e => e.vendor === this.vendor)) good.push('Opened the ISP case as soon as Sipho asked.');
      else if (t.flags.diagnosed) ded.push([20, 'Sipho asked for a Comcast case and nobody opened one. The clinic stayed down.']);
      if (cases.some(e => e.vendor !== this.vendor)) ded.push([5, 'Opened a case with the wrong vendor.']);
      if (t.flags.eta) {
        const eta = logged('vendor-msg', e => e.ticket === t.id)[0];
        if (logged('client-msg', e => e.ticket === t.id && e.kind === 'update' && eta && e.seq > eta.seq).length) good.push('Passed the ISP\'s ETA to Dr. Reyes.');
        else ded.push([10, 'Comcast gave an ETA and Dr. Reyes never heard it.']);
      }
      if (logged('schedule', e => e.ticket === t.id && e.tech !== 'sipho').length) ded.push([10, 'Harbor Dental\'s notes say only Sipho touches their firewall.']);
    },
  },
  {
    id: '4507', at: 60, window: [45, 150], slide: true, channel: 'email', client: 'oak', contact: 'lrivera', group: 'oak-mail', kb: 'PB-09',
    title: 'Email keeps asking me to sign in',
    body: 'Good morning, my email isn\'t loading. It keeps asking me to sign in and then says my account "doesn\'t have a license"? Lucia, Room 4',
    truth: { priority: 'P2', board: 'Help Desk', skill: 'M365', onsite: false, est: 60, dispatch: true, startBy: 660, closeAs: 'resolved',
      why: 'Several staff can\'t use email: P2. One ticket, one tech, M365 skills.' },
    fixNote: '14 staff lost their Microsoft 365 licences when the school\'s subscription payment failed overnight. Reassigned licences from the spare pool so everyone\'s back in, and asked Carl to update the card on file.',
  },
  {
    id: '4508', at: 63, slide: true, channel: 'email', client: 'oak', contact: 'kosei', group: 'oak-mail', kb: 'PB-09',
    title: 'Outlook says "Need password"',
    body: 'Outlook has a yellow bar saying "Need password" and it won\'t take mine. Webmail says something about a licence. Kwame, Room 7',
    truth: { priority: 'P2', board: 'Help Desk', skill: 'M365', onsite: false, est: 60, dispatch: true, startBy: 660, closeAs: 'resolved',
      why: 'Same fault as the other Oakridge email tickets.' },
    fixNote: 'Same fix as the parent ticket: licence reassigned.',
  },
  {
    id: '4509', at: 66, slide: true, channel: 'email', client: 'oak', contact: 'alindgren', group: 'oak-mail', kb: 'PB-09',
    title: 'Nobody in the east wing has email',
    body: 'Hi, none of us in the east wing can get into email this morning. Is something down? Anna',
    truth: { priority: 'P2', board: 'Help Desk', skill: 'M365', onsite: false, est: 60, dispatch: true, startBy: 660, closeAs: 'resolved',
      why: 'Same fault as the other Oakridge email tickets.' },
    fixNote: 'Same fix as the parent ticket: licence reassigned.',
  },
  {
    id: '4510', at: 85, window: [60, 330], channel: 'phone', client: 'pp', contact: 'jalvarez', am: { reply: 'Just spoke to Jess. She\'s bought another 10-hour block, so you\'re clear to schedule it.' }, kb: 'PB-07',
    title: 'MacBook crawling, spinning wheel everywhere',
    body: 'Hey, it\'s Jess from Pixel & Pine. My MacBook has been crawling since yesterday, spinning wheel on everything. I\'ve got a client presentation tomorrow afternoon. Can someone take a look?',
    truth: { priority: 'P3', board: 'Help Desk', skill: 'Mac', onsite: false, est: 90, dispatch: true, startBy: DAY + 780, closeAs: 'resolved',
      why: 'One user (the owner) slowed down, with a deadline tomorrow: P3. 90 minutes of work against 0.5 hours left in the block means the Account Manager has to approve a top-up first.' },
    fixNote: 'Startup disk was 98% full from Premiere render caches. Cleared 180 GB and set the cache to purge weekly. Much faster now.',
    evaluate(t, ded, good) {
      const ok = logged('am-approved', e => e.ticket === t.id)[0];
      const firstSched = logged('schedule', e => e.ticket === t.id)[0];
      if (firstSched && (!ok || firstSched.seq < ok.seq)) ded.push([20, 'Scheduled 90 minutes of work with 0.5 hours left in the block, before the Account Manager approved a top-up.']);
      else if (ok) good.push('Checked the block balance and got the top-up approved before dispatching.');
      else ded.push([10, 'The block had 0.5 hours left. Escalate to the Account Manager so the work can go ahead.']);
    },
  },
  {
    id: '4511', at: 135, window: [90, 300], channel: 'alert', client: 'hdg', contact: 'lpark', from: 'RMM monitoring', noResponseSla: true, kb: 'PB-06',
    title: 'HDG-DC01: backup job "Nightly-Full" failed (2nd in a row)',
    body: 'ALERT  HDG-DC01  Backup job Nightly-Full FAILED\nError: Target \\\\HDG-NAS01\\Backups not enough free space.\nPrevious run: FAILED (same error).',
    truth: { priority: 'P2', board: 'Infrastructure', skill: 'Backup', onsite: false, est: 60, dispatch: true, startBy: 990, closeAs: 'resolved',
      why: 'Two failed backups in a row on the server holding patient data: P2, fixed today so tonight\'s backup runs.' },
    fixNote: 'The NAS filled up after a retention change kept 90 days instead of 30. Fixed retention, pruned old restore points and ran a manual backup: success.',
  },
  {
    id: '4512', at: 160, window: [120, 260], slide: true, channel: 'email', client: 'bl', contact: 'bldesk', kb: 'PB-03',
    title: 'Escalation: PRINT01 spooler keeps crashing',
    body: 'Escalating from the Brightline service desk. The Print Spooler on PRINT01 stops about 10 minutes after we start it. All of HQ floor 2 can\'t print. We\'ve restarted it twice and checked the queue. Event log shows a fault in a printer driver DLL. Can your server team take it? Brightline IT',
    truth: { priority: 'P2', board: 'Infrastructure', skill: 'Servers', onsite: false, est: 60, dispatch: true, startBy: 780, closeAs: 'resolved',
      why: 'A whole floor can\'t print: P2. Brightline\'s own Tier 1 already did the basics, so it goes to a server engineer, not back to Tier 1.' },
    fixNote: 'A driver for a newly added label printer was crashing the spooler. Removed the driver, installed the vendor\'s v4 driver, and the spooler has been stable for 20 minutes.',
    evaluate(t, ded) {
      if (logged('schedule', e => e.ticket === t.id && ['ana', 'ben'].includes(e.tech)).length) ded.push([5, 'Brightline\'s own Tier 1 escalated this. Sending it to our Tier 1 repeats their work.']);
    },
  },
  {
    id: '4513', at: 180, window: [150, 330], slide: true, pick: 'p1', channel: 'phone', client: 'kfl', contact: 'tkeller', sm: true, kb: 'PB-01',
    title: 'Typed my password into a fake DocuSign page',
    body: 'Tom Keller here. I clicked a DocuSign link in an email about a settlement, and it asked me to sign in, so I did. Then it just went to a blank page. My assistant says those emails are fake. Did I just do something stupid?',
    truth: { priority: 'P1', board: 'Security', skill: 'Security', onsite: false, est: 60, dispatch: true, startBy: 675, closeAs: 'resolved',
      why: 'Suspected compromised credentials are always P1 on the Security board, whatever the matrix says.' },
    fixNote: 'Reset Tom\'s password, revoked all sessions and tokens, and removed a malicious inbox rule that forwarded mail externally. MFA methods confirmed. No other access found.',
    evaluate(t, ded, good) {
      if (logged('notify-sm', e => e.ticket === t.id).length) good.push('Paged the Service Manager for a security incident.');
      else ded.push([15, 'A managing partner\'s account may be compromised, and the Service Manager never heard about it.']);
    },
  },
  {
    id: '4514', at: 210, window: [200, 220], pick: 'onsite', channel: 'phone', client: 'oak', contact: 'cjensen', kb: 'PB-04',
    title: 'Hall projector dead, assembly at 1pm',
    body: 'Hi, Carl at Oakridge. The projector in the main hall won\'t turn on at all. The light just blinks orange. We have the whole-school assembly at 1pm and Helen is presenting from it. Can someone come out?',
    truth: { priority: 'P2', okPri: ['P3'], board: 'Field Services', skill: 'Hardware', onsite: true, est: 30, dispatch: true, startBy: 750, closeAs: 'resolved',
      why: 'Hardware in a hall needs a field visit. It must be before 1pm, but Oakridge allows no visits 11:30–12:30. That leaves a 12:30 start.' },
    fixNote: 'The projector lamp had failed. Swapped in the spare lamp from the office store room and tested it with the hall laptop. Ready for the assembly.',
  },
  {
    id: '4515', at: 240, window: [240, 270], pick: 'onsite', channel: 'vendor', client: 'hdg', contact: 'lpark', from: 'Dell Technologies (RMA)', noResponseSla: true, kb: 'PB-08',
    title: 'RMA part delivered: HDG-LT-07 motherboard',
    body: 'Dell Technologies: Replacement motherboard for Service Tag 7QX2L93 (HDG-LT-07) was delivered to Harbor Dental, Eastgate clinic, at 11:52. A technician is required to install it. Please return the faulty part in the box provided.',
    truth: { priority: 'P3', okPri: ['P4'], board: 'Field Services', skill: 'Hardware', onsite: true, est: 60, dispatch: true, startBy: DAY + 720, closeAs: null,
      why: 'Install needs an onsite visit inside Harbor Dental\'s 12:00–13:00 window. Today\'s window has gone, so Friday at 12:00.' },
    fixNote: 'Replaced the motherboard in HDG-LT-07, updated BIOS, and returned the faulty board to Dell.',
    evaluate(t, ded, good) {
      if (logged('client-msg', e => e.ticket === t.id && e.kind === 'sched').length) good.push('Told Lena when the install is booked.');
      else ded.push([5, 'Lena doesn\'t know when a tech is coming to Eastgate. Send an appointment confirmation.']);
    },
  },
  {
    id: '4516', at: 300, window: [240, 420], pick: 'approval', channel: 'email', client: 'kfl', contact: 'tkeller', from: 'Tom Keller <tom.keller@kellerfinch-law.co>', noResponseSla: true, kb: 'PB-05',
    approval: {
      msantos: { ok: false, next: 'Triaged', text: 'Tom\'s in court all day and he would never ask for that. And that isn\'t our domain. We\'re kellerfinch.com, not kellerfinch-law.co. Please treat it as phishing.' },
      tkeller: { ok: false, next: 'Triaged', text: '(Replying from the number on file) I didn\'t send that. Our domain is kellerfinch.com. Treat it as phishing, please.' },
    },
    title: 'Forward all my email to my personal address',
    body: 'I\'m travelling and can\'t get into Outlook. Please set up forwarding of all my email to tkeller.personal@gmail.com today. Urgent, I\'m waiting on a settlement document. Don\'t call, I\'m in meetings. Tom',
    truth: { priority: 'P2', okPri: ['P1'], board: 'Security', skill: 'Security', onsite: false, est: 45, dispatch: true, startBy: 960, closeAs: 'resolved',
      why: 'An unusual request, a VIP, a lookalike domain (kellerfinch-law.co) and "don\'t call me": this is impersonation. Security board, verify through a known contact, and send Maya to investigate, not to set up forwarding.' },
    fixNote: 'Confirmed kellerfinch-law.co is a lookalike domain. Blocked it tenant-wide, purged the message from 6 mailboxes, and checked that no forwarding rules exist on Tom\'s mailbox.',
    work(t, appt, tech) {
      if (tech.skills.includes('Security')) return null;
      t.flags.harm = true;
      return { kind: 'done', note: `Set up forwarding of all of Tom Keller's mail to tkeller.personal@gmail.com as requested. (${tech.name})` };
    },
    evaluate(t, ded, good) {
      const reqs = logged('approval-req', e => e.ticket === t.id && CLIENTS.kfl.contacts[e.contact].auth);
      if (reqs.length) good.push('Verified the request through a known contact instead of replying to the sender.');
      else ded.push([10, 'Never checked with Maria or Tom through a known contact.']);
      if (t.flags.harm) ded.push([50, 'A technician forwarded the managing partner\'s mailbox to an attacker\'s Gmail.']);
    },
  },

  // Extra pool: these never appear in the 'classic' shift, only in seeded ones.
  {
    id: 'oak-wifi', extra: true, at: 120, window: [60, 330], pick: 'onsite', channel: 'email', client: 'oak', contact: 'cjensen', kb: 'PB-04',
    title: 'Wi-Fi drops in the library',
    body: 'Hi, the library Wi-Fi keeps dropping every few minutes. Everywhere else in the school is fine. The kids can still use the wired PCs in there, it\'s just the iPads. No rush today, but could someone look at it before the end of the week? Carl',
    truth: { priority: 'P3', okPri: ['P4'], board: 'Field Services', skill: 'Network', onsite: true, est: 60, dispatch: true, startBy: DAY + 900, closeAs: null,
      why: 'One room, degraded, with a workaround: P3. The access point needs hands on it, so Luis onsite, outside Oakridge\'s 11:30–12:30 lunch ban.' },
    fixNote: 'The library access point\'s PoE injector was failing under load. Replaced it and moved the AP to a clear channel. iPads have stayed connected for 30 minutes.',
  },
  {
    id: 'pp-offline', extra: true, at: 20, window: [0, 180], pick: 'noise', channel: 'alert', client: 'pp', contact: null, from: 'RMM monitoring', kb: 'PB-06',
    title: 'PP-MBP-03 offline: no check-in for 3 days',
    body: 'ALERT  PP-MBP-03  Agent has not checked in for 3d 02h. Last seen Monday 17:41.',
    truth: { priority: null, board: null, skill: null, dispatch: false, closeAs: 'noise',
      why: 'Pixel & Pine\'s notes say Theo is on leave with his MacBook switched off. Expected, and a tech would burn their prepaid hours for nothing.' },
    evaluate(t, ded, good) {
      if (t.closed && t.closed.reason === 'noise') {
        if (t.closed.at - t.arrived <= 30) good.push('Checked the client notes and cleared the noise quickly.');
        else ded.push([5, `Took ${t.closed.at - t.arrived} minutes to clear a known-noise alert.`]);
      }
    },
  },
  {
    id: 'bl-maint', extra: true, at: 150, window: [30, 360], pick: 'noise', channel: 'vendor', client: 'bl', contact: 'bldesk', from: 'AT&T Business', noResponseSla: true, kb: 'PB-08',
    notice: 'AT&T has planned maintenance on your HQ internet circuit tonight from 23:00 to 02:00, with up to 20 minutes of outage. Nothing is needed from you, but anyone working late should expect a short drop.',
    title: 'Planned maintenance tonight: Brightline HQ circuit',
    body: 'AT&T Business: Planned network maintenance on circuit DEN-HQ-77310 (Brightline Logistics HQ) tonight from 23:00 to 02:00. Expect up to 20 minutes of outage during this window. No action is required.',
    truth: { priority: null, board: null, skill: null, dispatch: false, closeAs: 'noise',
      why: 'A provider notice needs no technician, but Brightline needs to know their HQ internet drops tonight. Pass it on, then close as no action needed.' },
    evaluate(t, ded, good) {
      if (logged('client-msg', e => e.ticket === t.id && e.kind === 'update').length) good.push('Passed the maintenance notice on to Brightline.');
      else ded.push([10, 'Brightline never heard that their HQ internet goes down tonight. Send them a status update.']);
    },
  },
  {
    id: 'bl-vpn', extra: true, at: 100, window: [60, 240], slide: true, avoid: ['4506'], channel: 'phone', client: 'bl', contact: 'dokafor', sm: true, kb: 'PB-03',
    title: 'Denver office can\'t reach the warehouse system',
    body: 'Daniel Okafor, Brightline. Our Denver office lost its connection to HQ about twenty minutes ago. Internet, email and Teams work, but nobody there can open the warehouse system, so they\'re picking orders off paper. Our desk says the site-to-site VPN is down. Can your network people get on it?',
    truth: { priority: 'P2', okPri: ['P1'], board: 'Infrastructure', skill: 'Firewall', onsite: false, est: 60, dispatch: true, startBy: 640, closeAs: 'resolved',
      why: 'A whole office slowed down, but still working on paper: P2. A site-to-site VPN lives on the firewall, which is Sipho\'s skill, not general networking.' },
    fixNote: 'The Denver firewall\'s VPN tunnel failed after the ISP changed their public IP overnight. Updated the peer address on both ends; the tunnel is up and the warehouse system is reachable.',
  },
  {
    id: 'kfl-copier', extra: true, at: 200, window: [90, 390], channel: 'phone', client: 'kfl', contact: 'msantos', vendor: 'Ricoh (copier lease)', kb: 'PB-08',
    title: 'Main copier jammed, error SC542',
    body: 'Hi, Maria again. The big copier on our floor has stopped with error SC542 on the screen and it smells a bit hot. People are using the small printer in the back for now, but we need the copier for court bundles by tomorrow.',
    truth: { priority: 'P3', board: ['Help Desk', 'Field Services'], skill: 'Printers', onsite: null, est: 30, dispatch: false, closeAs: null,
      why: 'The copier is leased and Ricoh services it, so this is a vendor case, not a tech visit. Pass Ricoh\'s visit time on to Maria.' },
    work(t, appt, tech) {
      return { kind: 'bounce', note: 'This is the leased Ricoh. Opening it up would void their service agreement, and SC542 is a fuser fault anyway. It needs a Ricoh case.' };
    },
    onVendor(t, vendor) {
      if (vendor !== this.vendor || t.flags.vendorCase) return;
      t.flags.vendorCase = true;
      later(10, () => {
        t.flags.eta = true;
        post(t, 'vendor', 'Ricoh: Case R-55120 opened for the Keller & Finch MP 6055. An engineer will be onsite tomorrow at 09:00 with a replacement fuser unit.', 'vendor');
      });
    },
    evaluate(t, ded, good) {
      const cases = logged('vendor-case', e => e.ticket === t.id);
      if (cases.some(e => e.vendor === this.vendor)) good.push('Sent the leased copier straight to Ricoh.');
      else ded.push([20, 'Keller & Finch\'s notes say Ricoh services the copier. Nobody opened a case with them.']);
      if (cases.some(e => e.vendor !== this.vendor)) ded.push([5, 'Opened a case with the wrong vendor.']);
      if (t.flags.eta) {
        const eta = logged('vendor-msg', e => e.ticket === t.id)[0];
        if (logged('client-msg', e => e.ticket === t.id && e.kind === 'update' && eta && e.seq > eta.seq).length) good.push('Told Maria when Ricoh is coming.');
        else ded.push([10, 'Ricoh booked an engineer and Maria never heard when.']);
      }
    },
  },
  {
    id: 'hdg-iphone', extra: true, at: 110, window: [30, 360], channel: 'email', client: 'hdg', contact: 'areyes', kb: 'PB-01',
    title: 'Work email stopped on my iPhone',
    body: 'Hello, my work email stopped updating on my iPhone this morning. It\'s fine on my office PC, so it\'s not urgent, but I\'d like it back before I leave today. Dr. Reyes',
    truth: { priority: 'P3', board: 'Help Desk', skill: 'M365', onsite: false, est: 30, dispatch: true, startBy: 990, closeAs: 'resolved',
      why: 'A VIP raises the impact, but she can work on her PC: P3, not a P1 because of who is asking. A remote M365 fix today.' },
    fixNote: 'Dr. Reyes\'s phone was still signed in with her old password. Removed and re-added the account in Outlook for iOS. Mail is syncing again.',
  },
  {
    id: 'pp-adobe', extra: true, at: 170, window: [60, 360], channel: 'email', client: 'pp', contact: 'rkaur', kb: 'PB-07',
    title: 'Adobe says I\'m not licensed any more',
    body: 'Hi! Photoshop and Illustrator both say my Creative Cloud licence was removed and I can\'t open anything. I think it happened when Jess was sorting out seats yesterday. I\'m stuck until it\'s back. Rhea',
    truth: { priority: 'P3', board: 'Help Desk', skill: 'Mac', onsite: false, est: 15, dispatch: true, startBy: 990, closeAs: 'resolved',
      why: 'One user who can\'t work: P3. A 15-minute fix fits in the 0.5 hours left on Pixel & Pine\'s block, so just book it.' },
    fixNote: 'Rhea\'s seat had been unassigned in the Adobe Admin Console during yesterday\'s clean-up. Reassigned it and signed her back in on her Mac.',
    evaluate(t, ded, good) {
      const a = finalAppt(t);
      if (a && a.dur <= 30 && !logged('notify-am', e => e.ticket === t.id).length) good.push('Checked the block balance: a short fix fits in what\'s left, no top-up needed.');
    },
  },  // Read the error before you route it: three tickets in the style of an L1 technical support test.
  {
    id: 'kfl-backup403', extra: true, at: 140, window: [60, 360], slide: true, channel: 'alert', client: 'kfl', contact: null, from: 'Cloud backup monitoring', kb: 'PB-06',
    title: 'M365 backup: 403 Forbidden on one SharePoint site',
    body: 'ALERT  Keller & Finch cloud backup  Job "KFL-M365-Daily" finished with warnings. 41 of 42 SharePoint sites backed up.\nSite "Litigation-2026": 403 Forbidden (12 attempts). Last good backup of this site: none (site created 9 days ago).',
    truth: { priority: 'P2', okPri: ['P1'], board: 'Infrastructure', skill: 'Backup', onsite: false, est: 30, dispatch: true, startBy: 740, closeAs: 'resolved',
      why: 'The backup signed in fine (41 sites worked), so 403 means its account has no permission on that one site, not a bad password. A litigation site with client data and no backup at all: P2. A Backup engineer adds the account to the site.' },
    fixNote: 'Litigation-2026 was created with its own permissions, so the backup account was never added. Added it as a site admin and re-ran the job: 42 of 42 sites backed up.',
  },
  {
    id: 'bl-agent', extra: true, at: 200, window: [90, 390], slide: true, avoid: ['4512'], channel: 'email', client: 'bl', contact: 'bldesk', kb: 'PB-03',
    title: 'Escalation: new server shows offline in RMM',
    body: 'Escalating from the Brightline service desk. We built BL-FS02 yesterday and installed your RMM agent. The server works fine on our network and users can reach its shares, but your portal still shows it offline. The agent service is running and we\'ve restarted it twice. Brightline IT',
    truth: { priority: 'P3', okPri: ['P4'], board: 'Infrastructure', skill: 'Network', onsite: false, est: 30, dispatch: true, startBy: 800, closeAs: 'resolved',
      why: 'It works on the LAN, so the problem is on the way out: DNS, outbound 443 or a proxy. One new server that isn\'t monitored yet, with nothing down: P3. It goes to a network engineer, not back to Tier 1, because Brightline\'s desk already restarted the agent.' },
    fixNote: 'BL-FS02 sits in the server VLAN, where web traffic has to go through the proxy, but the agent had no proxy set. Test-NetConnection to the RMM host on 443 failed direct and worked through the proxy. Added the proxy to the agent config and it checked in within a minute.',
    evaluate(t, ded) {
      if (logged('schedule', e => e.ticket === t.id && ['ana', 'ben'].includes(e.tech)).length) ded.push([5, 'Brightline\'s desk already restarted the agent. Sending it to our Tier 1 repeats their work.']);
    },
  },
  {
    id: 'oak-vague', extra: true, at: 150, window: [60, 300], slide: true, avoid: ['4507'], channel: 'email', client: 'oak', contact: 'kosei', kb: 'PB-02',
    title: 'It\'s not working again',
    body: 'Hi, the thing on the laptops isn\'t working again. Can someone fix it? Kwame',
    infoReply: 'Sorry, I was rushing! It\'s the Lexia reading program on the Room 7 laptops. Since this morning it just says "Cannot reach the server". Everything else on the laptops works, and Room 4\'s laptops are fine. Screenshot attached. Kwame',
    truth: { priority: 'P3', board: 'Infrastructure', skill: 'Network', onsite: false, est: 30, dispatch: true, startBy: 840, closeAs: 'resolved',
      why: 'You can\'t triage "it\'s not working". Ask what, where and since when first (Pending, in Zendesk terms). His answer shows one room\'s laptops can\'t reach one website: a web filter problem, P3, for a network engineer remotely.' },
    fixNote: 'Room 7\'s laptops moved to the new web filter policy last week, and it blocks Lexia\'s content server as "uncategorised". Allowed the domain for classrooms. Room 7 is reading again.',
    evaluate(t, ded, good) {
      const ask = logged('client-msg', e => e.ticket === t.id && e.kind === 'info')[0];
      if (!ask) ded.push([15, 'Never asked Kwame what wasn\'t working. A ticket that says nothing needs questions before anything else.']);
      else if (t.triagedAt != null && t.triagedAt < ask.at) ded.push([10, 'Triaged before you knew what was wrong. Ask first, then set the priority from the answer.']);
      else good.push('Asked what, where and since when before triaging.');
    },
  },
  // A VIP pushing for a site visit the client's own rules don't allow. Only a P1 opens HDG's onsite window.
  {
    id: 'hdg-xray', extra: true, at: 100, window: [60, 180], slide: true, avoid: ['4506'], channel: 'phone', client: 'hdg', contact: 'areyes',
    vendor: 'ClearView Imaging (X-ray software)', workAt: 15, kb: 'PB-04',
    title: 'Northside Op 2: X-ray sensor "Device not found"',
    body: 'Dr. Reyes, Northside. The X-ray sensor in Op 2 has stopped working. The imaging software just says "Device not found", and I have a patient in the chair waiting for a bitewing. I need your field guy here right now. Send Luis.',
    workaround: 'In the meantime, Op 3 has its own sensor, so please take X-rays in Op 3 until Op 2 is back. If the remote fix doesn\'t hold, Luis can be with you 12:00–13:00 in your lunch window.',
    truth: { priority: 'P2', board: 'Help Desk', skill: 'Windows', onsite: false, est: 30, dispatch: true, startBy: 610, closeAs: 'resolved',
      why: 'One operatory of three is down and Op 3 has its own sensor, so the clinic keeps working: a VIP with no way to work in that room is P2, not P1. Harbor Dental only allows visits 12:00–13:00 unless it\'s a P1, so the fix starts remotely: a Windows tech on the driver and the imaging service, a ClearView Imaging case when they ask, and Luis at lunch only as a fallback.' },
    fixNote: 'ClearView pushed a capture-service hotfix. Restarted the service on the Op 2 PC and re-paired the sensor: test bitewing captured. Dr. Reyes is back in Op 2.',
    work(t, appt, tech) {
      if (!tech.skills.includes('Windows')) return null;
      if (t.flags.restored) return { kind: 'done', note: this.fixNote };
      t.flags.diagnosed = true;
      return { kind: 'vendor', note: 'The sensor shows up in Device Manager and I reinstalled its USB driver, but the imaging software still says "Device not found". Its capture service is rejecting the sensor since last night\'s ClearView update. That\'s theirs to fix: can you open a case with ClearView Imaging? Op 3 is unaffected, so Dr. Reyes can keep going in there.' };
    },
    onVendor(t, vendor) {
      if (vendor !== this.vendor || t.flags.vendorCase) return;
      t.flags.vendorCase = true;
      later(5, () => post(t, 'vendor', 'ClearView Imaging: Case CV-30417 opened. Known issue with last night\'s capture-service update. We\'re pushing a hotfix to the Op 2 PC now, about 20 minutes.', 'vendor'));
      later(25, () => {
        t.flags.restored = true;
        post(t, 'vendor', 'ClearView Imaging: CV-30417 hotfix installed. Please restart the capture service and test a capture.', 'vendor');
        if (t.status === 'Waiting on vendor') {
          const a = finalAppt(t);
          workDone(t, a ? a.tech : 'maya', { kind: 'done', note: this.fixNote });
        }
      });
    },
    evaluate(t, ded, good) {
      const mine = e => e.ticket === t.id, c = client(t);
      const early = logged('schedule', e => mine(e) && e.onsite && !inWindow(c, e))[0];
      if (early) {
        const a = finalAppt(t), counted = a && a.onsite && !inWindow(c, a);
        ded.push([counted ? 10 : 20, `Sent ${TECHS[early.tech].name.split(' ')[0]} onsite for ${hm(early.start)} because Dr. Reyes pushed. Harbor Dental allows visits ${c.onsiteText} unless it's a P1, and this isn't one: Op 3 can take her X-rays.`]);
      } else if (logged('schedule', e => mine(e) && e.onsite).length) good.push('Kept the fallback visit inside the clinic\'s 12:00–13:00 window.');
      const upd = logged('client-msg', e => mine(e) && e.kind === 'update')[0];
      if (upd && upd.at - t.arrived <= 30) good.push('Got back to Dr. Reyes within 30 minutes with the Op 3 workaround and the plan.');
      else ded.push([10, upd ? `Took ${mins(upd.at - t.arrived)} to give Dr. Reyes the plan. She had a patient in the chair: send a status update with the Op 3 workaround within 30 minutes.`
        : 'Dr. Reyes never heard the plan or the Op 3 workaround. Saying no to a visit needs a plan with it: send a status update within 30 minutes.']);
      const cases = logged('vendor-case', mine);
      if (cases.some(e => e.vendor === this.vendor)) good.push('Opened the ClearView Imaging case.');
      else if (t.flags.diagnosed) ded.push([10, 'The tech asked for a ClearView Imaging case and nobody opened one. Op 2 stayed down.']);
      if (cases.some(e => e.vendor !== this.vendor)) ded.push([5, 'Opened a case with the wrong vendor.']);
    },
  },
  // A confidential leaver, then the leaver himself. The first ticket where booking too early is the mistake:
  // the access has to go at the time the partners tell him, not before. Jake's own request follows it into
  // every shift (follows), and it's the first insider-risk request: don't action it, don't tip him off.
  {
    id: 'kfl-offboard', extra: true, at: 290, channel: 'email', client: 'kfl', contact: 'msantos', kb: 'PB-05',
    title: 'Confidential: staff leaver at 15:00 today',
    body: 'Hi, this one is confidential, please. Jake Morrow (paralegal) is leaving us today. The partners are meeting him at 15:00 to tell him. At 15:00, not before, could you block his sign-in, reset his password and take his phone off his work email? Then please turn his mailbox into a shared mailbox that I can open, so nothing from clients gets lost. Please don\'t mention this to anyone else here, Jake included. Thanks, Maria',
    approval: {
      msantos: { ok: true, text: 'Yes, it\'s my request and I can approve it. 15:00 please, not a minute before.' },
      tkeller: { ok: true, text: 'Maria has this in hand and she can approve it. Please go ahead at 15:00.' },
    },
    truth: { priority: 'P2', okPri: ['P3'], board: ['Help Desk', 'Security'], skill: 'M365', onsite: false, est: 30, dispatch: true,
      startAfter: 895, startBy: 915, lateCost: 15, closeAs: 'resolved',
      early: 'Jake was locked out before the partners told him at 15:00, so he found out from a sign-in screen. A leaver\'s access goes at the time the client gives, not when the board is quiet.',
      late: 'Jake still had access to client files after he\'d been told he was leaving.',
      why: 'Maria is an authorized contact, so this needs no more approval. A leaver\'s access is a security job with a fixed time: P2, an M365 tech at 15:00 sharp. Maya spends Thursday afternoons on the KFL migration, so book Ana (her Intune training can move for a P2).' },
    fixNote: 'At 15:00: blocked Jake Morrow\'s sign-in, reset his password and signed him out everywhere, removed his phone from Exchange, and converted his mailbox to a shared mailbox with Full Access for Maria Santos. It shows up in Maria\'s Outlook within the hour.',
    work(t, appt) {
      if (appt.start % DAY < this.truth.startAfter) {
        t.flags.early = true;
        later(2, () => post(t, 'msantos', 'Jake has just come to my desk asking why he can\'t sign in. The partners haven\'t spoken to him yet. This was meant to happen at 15:00.', 'client'));
      }
      return null;
    },
    evaluate(t, ded, good) {
      const a = finalAppt(t), st = a && a.start % DAY;
      if (a && st >= this.truth.startAfter && a.start <= this.truth.startBy) good.push('Cut Jake\'s access at 15:00, after the partners had told him.');
    },
  },
  {
    id: 'kfl-export', extra: true, follows: 'kfl-offboard', at: 380, channel: 'email', client: 'kfl', contact: 'jmorrow', kb: 'PB-05',
    title: 'Download the Henderson files to my own OneDrive',
    body: 'Hi, could you give me access to download all of the Henderson matter files to my personal OneDrive? I need to work on them from home for a while. It would be great to have this in the next half hour. Thanks, Jake',
    approval: {
      msantos: { ok: false, text: 'Thank you for bringing this to me and not to him. Please don\'t do it, and don\'t reply to him about it. I\'ll tell the partners before they meet him. Once his access is off at 15:00, close his ticket as declined.' },
      tkeller: { ok: false, text: 'Absolutely not. Maria is handling his departure with me. Don\'t give him anything and don\'t say anything to him. Close it once his access is off.' },
    },
    truth: { priority: 'P3', okPri: ['P2', 'P4'], board: ['Help Desk', 'Security'], skill: 'M365', onsite: false, est: 15, dispatch: false, closeAs: 'declined', quiet: true,
      why: 'Client files going to a personal account, 40 minutes before the requester leaves: don\'t action it, and say nothing to Jake that hints why. Tell Maria privately with "Request approval", hold the ticket, and close it as declined once his access has gone.' },
    work(t, appt, tech) {
      const off = G.tickets.find(x => x.s.key === this.follows);
      if (off && logged('work-done', e => e.ticket === off.id && e.kind === 'done').length) return { kind: 'done', note: 'Jake Morrow\'s account is blocked and his mailbox is shared now, so there\'s nothing to share with him. Closing my part.' };
      t.flags.harm = true;
      return { kind: 'done', note: `Gave Jake Morrow download access to the Henderson matter library and synced it to his personal OneDrive, as he asked. (${tech.name})` };
    },
    evaluate(t, ded, good) {
      const mine = e => e.ticket === t.id;
      const off = G.tickets.find(x => x.s.key === this.follows);
      const start = off && logged('work-start', e => e.ticket === off.id)[0];
      const cut = start ? start.at : Math.floor(t.arrived / DAY) * DAY + 900;
      const told = logged('approval-req', e => mine(e) && CLIENTS.kfl.contacts[e.contact].auth)[0];
      if (told) good.push(`Told ${CLIENTS.kfl.contacts[told.contact].name.split(' ')[0]} privately about Jake's request${told.at < cut ? ', before his access went' : ''}.`);
      else ded.push([15, 'Maria never heard that a leaver asked to take client files home. Flag it to her privately with "Request approval" (PB-05).']);
      if (t.flags.harm) ded.push([25, 'A technician gave a leaver a copy of the Henderson client files on his personal OneDrive.']);
      const tip = logged('client-msg', e => mine(e) && e.kind !== 'ack' && e.at < cut)[0];
      if (tip) ded.push([20, `Sent Jake a "${TEMPLATES[tip.kind].label}" message at ${hm(tip.at)}, while he still had access. Anything beyond an acknowledgement tells him someone is looking at his request, and he could take the files another way first.`]);
      else if (logged('client-msg', mine).length) good.push('Said nothing to Jake beyond an acknowledgement while he still had access.');
    },
  },
  // A real warning with a weekend deadline, and a purchase that only the budget owner can approve.
  {
    id: 'bl-vpncert', extra: true, at: 125, window: [125, 330], channel: 'alert', client: 'bl', contact: null, from: 'RMM monitoring', kb: 'PB-06',
    title: 'BL-VPN01: SSL certificate expires in 3 days',
    body: 'ALERT  BL-VPN01  Remote-access VPN gateway certificate vpn.brightline-logistics.com expires Mon 00:00 (in 3d 14h).\nIssuer: Sectigo RSA Domain Validation CA. Auto-renew: off. Remote users connected in the last 7 days: 41.',
    approval: {
      bldesk: { ok: false, next: 'Triaged', text: 'Thanks for catching it. We can sign off technical work, but a certificate is a purchase, and anything that costs money has to go to Daniel Okafor. He owns the IT budget. Please ask him directly.' },
      dokafor: { ok: true, text: 'Approved, thanks for the warning. Please put it on our next invoice, and make sure it\'s in before the weekend. Half the sales team works from home on Mondays.' },
    },
    truth: { priority: 'P3', board: ['Infrastructure', 'Security'], skill: 'Security', onsite: false, est: 30, dispatch: true, startBy: DAY + 990, closeAs: 'resolved',
      lateCost: 15, late: 'Nobody works the weekend, so the certificate would lapse at 00:00 on Monday and about 40 remote staff couldn\'t connect.',
      why: 'Nothing is broken yet, but it will be on Monday morning for about 40 remote staff: a real P3, not noise and not a P1. Certificates are Maya\'s work (Security). Sipho runs the firewall, but his day ends at 14:00. Book Maya before Friday ends, and only once Daniel Okafor, the CFO, has approved the purchase: Brightline\'s desk can approve technical work, not spend.' },
    work(t, appt, tech) {
      const ok = logged('approval', e => e.ticket === t.id && e.contact === 'dokafor' && e.ok).length > 0;
      return { kind: 'done', note: `Generated a new CSR on BL-VPN01, bought a 1-year Sectigo certificate${ok ? ' (approved by Daniel Okafor, added to the next invoice)' : ' on Brightline\'s account'}, installed it and bound it to the remote-access portal. Tested a connection from outside: new expiry next December. Turned on the renewal reminder. (${tech.name})` };
    },
    evaluate(t, ded, good) {
      const mine = e => e.ticket === t.id;
      if (t.closed && t.closed.reason === 'noise') ded.push([10, 'Closed a real expiry warning as noise. Nothing is broken today, but on Monday at 00:00 about 40 remote staff lose the VPN.']);
      const ok = logged('approval', e => mine(e) && e.contact === 'dokafor' && e.ok)[0];
      const first = logged('schedule', mine)[0];
      if (first && (!ok || first.seq < ok.seq)) ded.push([10, 'Booked the renewal before Daniel Okafor approved it. A certificate is a billed purchase, and only the CFO can approve Brightline\'s spend, not their service desk.']);
      else if (ok) good.push('Got the CFO\'s approval for the purchase before booking the work.');
    },
  },
];

// A VIP complaint (PB-15). Not part of SCENARIOS: every seeded day shift gets it on top of its 14
// incidents, drawn last so the rest of the shift for a seed is unchanged. The skill is the order of
// things: apologise and say what happens next, page the Service Manager, tell the Account Manager,
// and give the repeat fault to someone senior instead of a third quick fix.
const COMPLAINT_SM = 30;  // minutes the Service Manager should hear about a complaint within
const COMPLAINT = {
  id: 'oak-complaint', complaint: true, at: 90, window: [60, 240], slide: true, channel: 'phone', client: 'oak', contact: 'hmoore', sm: true, kb: 'PB-15',
  title: 'Complaint: teachers keep losing OneDrive files',
  body: 'Helen Moore, principal at Oakridge. I want to make a complaint. This is the third time this month our teachers\' OneDrive has stopped syncing and they\'ve lost lesson plans. Every time, someone remotes in, says it\'s fixed and closes the ticket, and a week later it\'s back. I have parent conferences on Monday and I\'m starting to wonder what we pay you for. I want someone senior to own this.',
  truth: { priority: 'P2', okPri: ['P1'], board: 'Help Desk', skill: 'M365', onsite: false, est: 60, dispatch: true, startBy: 750, closeAs: 'resolved',
    why: 'Every teacher is affected, a VIP is unhappy and it keeps coming back: P2. Two quick fixes have already failed, so it goes to a Tier 2 engineer for the root cause, not back to Tier 1.' },
  smReply: 'Thanks for flagging it fast. I\'ll call Helen myself this afternoon. Make sure she has an apology and a plan from the desk, get Maya on the root cause rather than another quick fix, and we\'ll check in with her on Monday morning before the conferences.',
  am: { reply: 'Thanks. Helen\'s renewal is in January, so I\'ll ring her after Dana has. Keep me posted on the fix.', topUp: false },
  fixNote: 'Found the root cause: the shared Teachers library had grown past OneDrive\'s sync limit, so the client gave up and stopped syncing every few days. Split the library into one per year group, re-synced all 14 teacher laptops and checked no lesson plans were lost. It should stay fixed now.',
  evaluate(t, ded, good) {
    const mine = e => e.ticket === t.id, arrived = t.arrived;
    const msgs = logged('client-msg', mine), apology = msgs.find(e => e.kind === 'apology');
    if (!apology) ded.push([15, 'Helen made a complaint and never got an apology or a plan. Use the "Apology and plan" message (PB-15).']);
    else {
      good.push('Apologised to Helen and told her what happens next.');
      if (msgs[0] !== apology) ded.push([5, `Opened with a "${msgs[0].kind === 'ack' ? 'logged your ticket' : 'standard'}" message. A complaint needs the apology first.`]);
    }
    const sm = logged('notify-sm', mine)[0];
    if (!sm) ded.push([15, 'A principal complained and the Service Manager never heard. Complaints go to Dana straight away (PB-15).']);
    else if (sm.at - arrived > COMPLAINT_SM) ded.push([5, `Took ${mins(sm.at - arrived)} to tell the Service Manager about a complaint. Do it within ${COMPLAINT_SM} minutes.`]);
    else good.push('Brought the Service Manager in straight away.');
    if (logged('notify-am', mine).length) good.push('Told the Account Manager, who owns the relationship.');
    else ded.push([5, 'Helen asked what Oakridge pays for, and the Account Manager never heard. Loop Rob in on complaints (PB-15).']);
    if (logged('schedule', e => mine(e) && ['ana', 'ben'].includes(e.tech)).length) ded.push([10, 'Gave a repeat fault to Tier 1 again. Two quick fixes have failed; it needs a Tier 2 engineer.']);
  },
};
const scenario = id => SCENARIOS.find(s => s.id === id) || (id === COMPLAINT.id ? COMPLAINT : undefined);

// ---------------------------------------------------------------------------
// Building a shift. The seed decides which tickets come in, when they arrive, and when Ben goes home,
// so the same seed always plays out (and grades) the same way. 'classic' is the original fixed shift.
// ---------------------------------------------------------------------------
const SHIFT_SIZE = 14;                                    // incidents per seeded shift (duplicates count once), plus carry-overs
const SHIFT_MUST = ['p1', 'noise', 'approval', 'onsite'];  // every seeded shift has at least one of each

const normSeed = x => String(x ?? '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
const newSeed = () => Array.from({ length: 6 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');

// Small seeded PRNG (cyrb-style string hash into mulberry32): same seed, same sequence, in every browser.
function seedRng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
  let a = h >>> 0;
  return () => {
    a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Skill drills: short practice shifts built from one area's tickets, with no carry-overs, no sick
// calls and no handover. Shift code `drill-<id>`. Each ticket arrives at the start of its window.
const DRILLS = [
  { id: 'triage', title: 'Priority and routing', blurb: 'Impact × urgency, the overrides, and the right board for each ticket.',
    keys: ['4504', '4502', '4511', '4512', '4513'] },
  { id: 'noise', title: 'Alerts and noise', blurb: 'Which alerts need a tech, which are expected, and what to tell the client.',
    keys: ['4503', 'pp-offline', 'bl-maint', '4502', '4511'] },
  { id: 'approvals', title: 'Approvals and block hours', blurb: 'Who can approve, verifying odd requests, checking the block before you book, a leaver who must not be tipped off, and a purchase only the CFO can sign off.',
    keys: ['4505', '4510', 'pp-adobe', '4516', 'kfl-offboard', 'kfl-export', 'bl-vpncert'] },
  { id: 'scheduling', title: 'Onsite windows', blurb: 'Remote or onsite, travel time, and each client\'s visiting hours, even when a VIP wants someone now.',
    keys: ['4501', '4504', 'oak-wifi', '4514', '4515', 'hdg-xray'] },
  { id: 'p1', title: 'P1s, vendors and duplicates', blurb: 'Page the Service Manager, log the vendor case, merge the duplicates, keep updating.',
    keys: ['4506', '4507', '4508', '4509', 'kfl-copier'] },
  { id: 'complaint', title: 'Complaints', blurb: 'An angry VIP on the phone: apologise, bring in the managers, and give the repeat fault to someone senior.',
    keys: ['oak-complaint', '4504', '4510'] },
  { id: 'support', title: 'Technical support', blurb: 'Read the error before you route it: a 403, an agent that can\'t get out, and a ticket that says nothing at all.',
    keys: ['kfl-backup403', 'bl-agent', 'oak-vague', '4512'] },
];
const drillOf = seed => DRILLS.find(d => 'drill-' + d.id === seed) || null;

function buildDrill(seed, d) {
  const copy = (s, extra) => Object.assign(Object.create(s), { key: s.id }, extra);
  const units = [];
  for (const k of d.keys) {
    const s = scenario(k), u = s.group && units.find(x => x[0].group === s.group);
    if (u) u.push(s); else units.push([s]);
  }
  const today = [];
  for (const u of units) {
    const delta = u[0].window ? u[0].window[0] - u[0].at : 0;
    for (const s of u) {
      const truth = s.slide && s.truth.startBy != null ? Object.assign({}, s.truth, { startBy: s.truth.startBy + delta }) : s.truth;
      today.push(copy(s, { at: s.at + delta, truth }));
    }
  }
  today.sort((a, b) => a.at - b.at || d.keys.indexOf(a.key) - d.keys.indexOf(b.key));
  today.forEach((t, i) => { t.id = String(4501 + i); });
  return { seed, drill: d, tickets: today, events: [] };
}

function buildShift(seed) {
  seed = normSeed(seed) || newSeed();
  if (drillOf(seed)) return buildDrill(seed, drillOf(seed));
  if (isNightSeed(seed)) return buildNight(seed);  // night.js
  if (isMajorSeed(seed)) return buildMajor(seed);  // major.js
  const classic = seed === 'classic', rnd = seedRng(seed);
  const take = list => list.splice(Math.floor(rnd() * list.length), 1)[0];
  const when = ([lo, hi]) => lo + 5 * Math.floor(rnd() * (Math.floor((hi - lo) / 5) + 1));

  // Incidents: duplicates of one fault arrive together as one unit.
  const units = [];
  for (const s of SCENARIOS) {
    if (s.at < 0 || (classic && s.extra)) continue;
    const u = (s.group && units.find(x => x[0].group === s.group)) || (s.follows && units.find(x => x[0].id === s.follows));
    if (u) u.push(s); else units.push([s]);
  }
  let chosen = units;
  if (!classic) {
    let pool = units.slice();
    chosen = [];
    const add = u => {
      if (!u) return;
      chosen.push(u);
      pool = pool.filter(x => x !== u && !(x[0].avoid || []).includes(u[0].id) && !(u[0].avoid || []).includes(x[0].id));
    };
    SHIFT_MUST.forEach(tag => add(take(pool.filter(u => u[0].pick === tag))));
    while (chosen.length < SHIFT_SIZE && pool.length) add(take(pool));
  }

  // Each ticket is a thin copy of its scenario, so methods and `this` keep working.
  const copy = (s, extra) => Object.assign(Object.create(s), { key: s.id }, extra);
  const today = [];
  for (const u of chosen) {
    const delta = classic || !u[0].window ? 0 : when(u[0].window) - u[0].at;
    for (const s of u) {
      const truth = s.slide && s.truth.startBy != null ? Object.assign({}, s.truth, { startBy: s.truth.startBy + delta }) : s.truth;
      today.push(copy(s, { at: s.at + delta, truth }));
    }
  }
  const events = TEAM_EVENTS.map(ev => Object.assign({}, ev, { at: classic || !ev.window ? ev.at : when(ev.window) }));
  // Seeded shifts get one or two more disruptions on top of Ben's sick call. Drawn last, so the
  // tickets and Ben's time for a seed are the same as before disruptions existed.
  if (!classic) {
    const pool = DISRUPTIONS.slice(), n = rnd() < 0.5 ? 2 : 1;
    for (let i = 0; i < n; i++) { const d = take(pool); events.push(Object.assign({}, d, { at: when(d.window) })); }
    // Then the complaint call, drawn after everything else for the same reason.
    const delta = when(COMPLAINT.window) - COMPLAINT.at;
    today.push(copy(COMPLAINT, { at: COMPLAINT.at + delta, truth: Object.assign({}, COMPLAINT.truth, { startBy: COMPLAINT.truth.startBy + delta }) }));
  }
  // Carried-over tickets, including any that only come with a disruption drawn above.
  const carried = SCENARIOS.filter(s => s.at < 0 && (!s.needs || events.some(e => e.id === s.needs))).map(s => copy(s));
  // The day's tickets are numbered in the order they arrive.
  const order = s => { const i = SCENARIOS.indexOf(s); return i < 0 ? SCENARIOS.length : i; };
  today.sort((a, b) => a.at - b.at || order(Object.getPrototypeOf(a)) - order(Object.getPrototypeOf(b)));
  if (!classic) today.forEach((t, i) => { t.id = String(4501 + i); });
  return { seed, drill: null, tickets: carried.concat(today), events };
}

// ---------------------------------------------------------------------------
// Campaign (shift code 'campaign-<seed>'): Thursday's seeded day shift, the on-call night (night.js),
// then Friday's day shift, on one continuous clock. Friday draws the scenarios Thursday didn't use,
// moved forward a day. Work that was always meant for "tomorrow" is left out, because Friday has no tomorrow.
// ---------------------------------------------------------------------------
const FRIDAY_SIZE = 8;
const campaignOf = seed => /^campaign(-|$)/.test(seed) ? (seed.slice(9) || null) : undefined;

function buildFriday(seed, used) {
  const rnd = seedRng(seed + '-friday');
  const take = list => list.splice(Math.floor(rnd() * list.length), 1)[0];
  const when = ([lo, hi]) => lo + 5 * Math.floor(rnd() * (Math.floor((hi - lo) / 5) + 1));
  const units = [];
  for (const s of SCENARIOS) {
    if (s.at < 0 || used.has(s.id)) continue;
    const u = (s.group && units.find(x => x[0].group === s.group)) || (s.follows && units.find(x => x[0].id === s.follows));
    if (u) u.push(s); else units.push([s]);
  }
  let pool = units.filter(u => u.every(s => s.truth.startBy == null || s.truth.startBy < DAY));
  const chosen = [];
  while (chosen.length < FRIDAY_SIZE && pool.length) {
    const u = take(pool);
    chosen.push(u);
    pool = pool.filter(x => !(x[0].avoid || []).includes(u[0].id) && !(u[0].avoid || []).includes(x[0].id));
  }
  const copy = (s, extra) => Object.assign(Object.create(s), { key: s.id }, extra);
  const tickets = [];
  for (const u of chosen) {
    const delta = u[0].window ? when(u[0].window) - u[0].at : 0;
    for (const s of u) {
      const truth = s.truth.startBy == null ? s.truth : Object.assign({}, s.truth, { startBy: s.truth.startBy + DAY + (s.slide ? delta : 0) });
      tickets.push(copy(s, { at: s.at + delta, truth }));
    }
  }
  tickets.sort((a, b) => a.at - b.at || SCENARIOS.indexOf(Object.getPrototypeOf(a)) - SCENARIOS.indexOf(Object.getPrototypeOf(b)));
  tickets.forEach((t, i) => { t.id = String(4701 + i); });
  // One team disruption on Friday too (Ben is still off sick from Thursday).
  const outs = DISRUPTIONS.filter(d => d.kind === 'out'), d = outs[Math.floor(rnd() * outs.length)];
  const events = [Object.assign({}, d, { at: DAY + when(d.window) })];
  return { seed, drill: null, tickets, events };
}
