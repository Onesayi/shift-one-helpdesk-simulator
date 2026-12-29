# Changelog

## Unreleased

New: **Brightline's VPN certificate expires on Monday.**

- An RMM alert in the seeded pool (10:05 to 13:30) and the *Approvals* drill (10:05): the certificate on Brightline's remote-access VPN expires Monday at 00:00, and 41 people used the VPN last week. Nothing is broken yet, so it's a P3: not noise, and not a P1.
- Certificates are Maya's work (Security), booked before 16:30 on Friday. A later start costs 15, because nobody works the weekend.
- The first purchase approval. Brightline's own desk is an authorized contact for technical work, but a certificate costs money, so Daniel Okafor, the CFO, has to approve it. Ask the desk and it sends you to him; booking before he approves costs 10. Closing the alert as noise costs 20 on top of the usual cost of never booking anyone.
- Brightline's client notes, PB-05 (purchases) and PB-06 (certificate expiry) cover it. Tests: `tests/dispatch/vpncert.test.js`.

New: **A confidential leaver, and the leaver's last request.**

- Two linked Keller & Finch tickets in the seeded pool and the *Approvals* drill. At 12:50 Maria asks, in confidence, for paralegal Jake Morrow's access to go at 15:00, when the partners tell him he's leaving, and for his mailbox to become a shared mailbox she can open. At 14:20 Jake asks for the Henderson matter files on his personal OneDrive.
- The first ticket where booking **too early** is the mistake. A start before 14:55 costs 20 (Maria hears about it from Jake), after 15:15 costs 15. New `truth.startAfter`, `lateCost` and `late` fields drive this in the grader.
- The first insider-risk request. Granting it costs 25, any message to Jake beyond an acknowledgement before his access goes costs 20, and never telling Maria costs 15. Declined without telling the requester is right here (`truth.quiet`).
- A scenario can now bring a linked ticket with it (`follows`), at its own time and not merged. KFL's client notes and PB-05 cover leavers. Tests: `tests/dispatch/offboard.test.js`.

New: **Coach loop for Help Desk mode.** Borrowed from the A+ PBQ Trainer's results by domain and spaced repetition.

- Every grader line now belongs to one of seven Tier 1 skills: verify the requester, diagnose before fixing, safe minimal changes, contain security incidents, escalate and link, calls and customer care, and write it up (`js/skills.js`).
- The shift report leads with a score per skill. A skill is weak below 75, or when one ticket cost 25 points or more on it. Each weak skill shows its biggest misses and a **Drill this** button that replays just those tickets, untimed (incident groups come together so duplicates can still be linked).
- The report also shows the change since your last run of that shift, a small trend of your last 6 runs, and a compact ticket list you can open for the grader's notes.
- Returning players see a **Welcome back** start page instead of the opening call: a comeback queue of tickets that scored under 80 the last time you played them, skill readiness over your last 5 runs, and totals. First-time visitors still get the call from Chris.
- Runs are kept in `localStorage` (`shiftone-history`, last 50). Drills don't change your best score. Tests: `tests/helpdesk/skills.test.js`.

New: **A VIP wants the field tech now, and the client's own rule says no.**

- A new ticket in the seeded pool and the *Onsite windows* drill. Dr. Reyes calls from Harbor Dental Northside: Op 2's X-ray sensor says "Device not found", there's a patient in the chair, and she wants Luis there right now.
- The right call is **P2**, not P1: Op 3 has its own sensor. Harbor Dental allows visits only 12:00–13:00 unless it's a P1, so a Windows tech works it remotely, the coordinator sends a status update with the Op 3 workaround within 30 minutes, and logs a case with **ClearView Imaging**, a new vendor on Harbor Dental's list, when the tech asks. Luis at lunch is only the fallback.
- Sending Luis before noon costs 20, even if the visit is moved later. No plan for Dr. Reyes within 30 minutes costs 10, and so does a missing ClearView case.
- Status updates can now carry a scenario's `workaround` line. PB-04 and PB-08 say who can override an onsite window and when software vendors get a case.

New: **Motion that tells you something**, built on [Anime.js](https://animejs.com) v4.4.1 (MIT).

- New tickets slide into the queue with a short highlight, on both the Help Desk queue and the Service Board. Tickets already waiting when the shift starts don't animate.
- SLA and first-response timers now have a bar under the time that empties as the target runs out. It turns amber with a quarter of the target left (at least 1 minute in Help Desk, 10 in Service Coordinator) and red at breach, and the timer shakes once when it breaches.
- Dispatch Board drag: the job lifts when picked up, the drop outline glides between slots, and on release the job snaps into the new slot (or back where it was) before the Schedule dialog opens.
- All of it is skipped when the device asks for reduced motion, or if Anime.js fails to load. Anime.js is saved in the repo at `js/vendor/anime.umd.min.js` so the Content-Security-Policy stays `script-src 'self'`. The motion code is in `js/fx.js`, with tests in `tests/motion/`.

New: **Security pass against a 20-point website checklist** ([docs/SECURITY.md](docs/SECURITY.md)).

- Both pages now carry a Content-Security-Policy: only the site's own script files run, so injected code is blocked.
- Fixed a saved assessment answer being shown unescaped when read back from `localStorage`.
- `tools/deploy/security-headers.conf` adds CSP, HSTS, X-Frame-Options, nosniff, Referrer-Policy and Permissions-Policy in nginx. The nginx site now includes it inside each location that sets `Cache-Control`, which used to drop the server-level headers.
- `tests/security/` checks the CSP, inline scripts, eval-style code, `rel="noopener"` and committed secrets.

New: **A client asks to move a visit to later today.**

- Seeded shifts can now draw a fourth disruption. Brightline's UPS battery swap (#4478, carried over and booked with Luis onsite at 14:00) runs into a fire inspection that shuts the comms room from 13:30 to 15:00, and Brightline asks for 15:30 instead. Drag the visit to 15:30, confirm the new time, and code the visit Billable.
- A visit left inside 13:30–15:00 is a wasted trip: Luis can't get in, the ticket goes back to *Needs reassign*, and it costs 20. The booking dialog warns about any slot inside the inspection.
- `move` disruptions take an optional `blocked: [start, end]`. A carried-over scenario with `needs: '<disruption id>'` only appears in shifts that draw that disruption, so classic and every other seed's tickets are unchanged. Carried-over appointments can now be onsite.

New: **An Exchange Online outage, based on the real one of 12–13 November 2026.**

- A second major-incident scenario on the start page (shift code `outage`, 08:00 to 11:30, practice mode). Outlook can't reach anyone's mailbox at four clients, Microsoft posts status updates as EX1550543 and then MO1550821, and its first recovery at 09:05 falls over twenty minutes later. It's mitigated at 10:20.
- Seven tickets (#4821 to #4827): four clients' reports to link, a "should we reinstall Office?" email, a customer worried that delayed mail is lost, a fake "Microsoft support" call to Tom Keller that is its own Security ticket, and one Outlook left on "Work Offline" after everyone else is back.
- The post-incident review gains two questions for this outage: was mail lost, and what should clients have heard when recovery first started.
- PB-16 gets a section on vendor outages: the public status page, not reinstalling Office, not calling it fixed early, queued mail, and scam calls.
- `major.js` now holds a list of incidents (`INCIDENTS`), so each scenario brings its own tickets, timings, restore message and review. The classic major incident plays and grades exactly as before. Tests in `tests/dispatch/outage.test.js`.

New: **A tenth ticket on the night shift: a VIP who has to wait.**

- 18:30, Helen Moore (Oakridge's principal) emails: the hall laptop won't take her password and her 09:00 assembly runs off it. She asks for a fix tonight. It's a P3 on a standard agreement, so PB-13 says don't wake Jordan. Acknowledge tonight and book Maya at 08:00 Friday (Ana has Jess's Mac).
- Night tickets from 18:30 on move up one number (#4603 is now the assembly laptop; the phish is #4610). The night answer key in `docs/COORDINATOR.md` and `tests/dispatch/night.test.js` are updated, and a new test checks the trap: booking Jordan for her costs 15.

New: **A corporate MSP look for both desks.**

- Navy app chrome: the top bar and sidebar are navy in both themes, with a cyan active state, like the PSA and RMM tools MSP staff work in all day. One corporate blue (`#0067c5`) does every interactive job on the light pages.
- IBM Plex Sans and IBM Plex Mono (Google Fonts) replace Archivo and the system face, everywhere, for a plainer, more corporate voice.
- Squared-off corners: two new tokens, `radius-control` (3px) and `radius-card` (4px), replace the hard-coded 6–14px radii. Card shadows are gone; borders do the separating.
- The rainbow priority stripe is gone from the start screens and the hero's coloured word is the accent, so priority colours only ever mean priority. The primary desk card is navy with a cyan top edge.
- New `chrome*` colour tokens with contrast tests; dark mode is a deep navy-black. Favicons, app icons, the README banner and every screenshot are regenerated.
- The screenshot harnesses (`tools/shot.html`, `tools/dispatch-shot.html`) load the interview, night-shift and major-incident scripts again; without them the start scenes rendered blank.

New: **Interview prep in Help Desk mode too.**

- *Interview prep* is now in the help desk top bar and on its start page (`index.html#prep`), with 11 questions service desks ask Tier 1 candidates: identity checks before a reset, a phished password, a fake urgent CFO, printing, DNS, folder access, a leaver, an upset caller wanting admin rights, phone calls while busy, a site outage and ransomware.
- Each question works like the coordinator prep: a key point checklist that ticks as you type, a model answer, the linked knowledge base articles, and a button that starts the shift with the matching ticket.
- The *Support assessment* tab is on both pages (`index.html#assess`), and your quiz picks and written answers are shared between them. Each prep page links to the other mode's questions.
- The prep styles moved from `css/dispatch.css` to `css/styles.css` (no class names changed), and the shared answer store and assessment cards moved into `js/dispatch/interview.js`. New tests in `tests/helpdesk/interview.test.js`.

New: **Keyboard focus you can see, everywhere.**

- Every button, link, tab, sidebar item, queue row and card shows a solid 2px focus ring when you reach it with the keyboard (mouse clicks don't). The ring is a design token, `focus`, and reaches 5:1 or better on every background in both themes.
- Queue rows and the requester card are now reachable with Tab, and Enter or Space opens them.
- Focus stays on the control you used after the screen updates, so you no longer land back at the top of the page. Dialogs take focus when they open and hand it back to the button that opened them when they close.
- A test checks the ring's contrast on every background.
- README images regenerated. They show the redesigned start screens and the new dark-mode button labels. The screenshot harnesses now load the start-screen styles and scripts they were missing.

New: **One design system for both desks.**

- `design-system/` holds the brand book, the tokens, guidelines and previews for 37 components, and the marks and icons. It is also published as a browsable design system.
- `design-system/tokens.json` is now the one place colours, shadows, spacing, radii and font stacks are defined. `node tools/build-design-system.js` compiles it to `css/tokens.css`, which both pages load; the colour blocks and hard-coded colours are gone from the stylesheets.
- Better contrast. In dark mode, primary and danger buttons and your own chat bubbles use dark text on the lighter fills (6.5:1, was 2.8:1). In light mode, the High, Medium and Low priority badges and green status text are a shade darker so they pass WCAG AA.
- Tests check that `css/tokens.css` matches the tokens, that every colour the CSS uses exists, and that text colours reach 4.5:1 in both themes.

New: **Redesigned start screens** for both desks.

- The hero shows the game: a live queue preview of real tickets from that mode, with an incoming call ringing.
- Shifts and modes are laid out as desks to clock in at, and each page links to the other desk as a third card.
- New sections: the order tickets arrive in, snippets of the real tools (command prompt, directory, server room, dispatch board, client contracts), and an example report built from real grader lines.
- The priority colours become a stripe across the top bar, with Archivo for headings and the monospace face for ticket data. Works in light and dark mode and at phone width; the queue stays still when reduced motion is on.

New: **Progress across shifts** in Service Coordinator mode.

- Every finished shift is saved in this browser (last 50): score, grade, mode, shift code, and the KPIs (triage time, response SLA, missed calls, chasers, wrong-tech dispatches).
- The shift report has a **Your progress** card: each coordinator skill with this shift, change since last shift, your best, and a trend line over the last 10 shifts.
- The start screen's best score now comes from that history. Best scores saved by older versions still count.
- Tests cover saving, the 50-shift cap, the best score and corrupt storage.

## 1.4.0 (2026-10-06)

New: **Every coordinator shift is different.**

- Service Coordinator shifts draw 16–18 tickets from a pool of 25, with arrival times shuffled inside windows that keep each ticket's right answer valid. Ben's sick call moves too, and tickets are numbered in arrival order.
- Each shift has a code, shown in the top bar and on the report. Type it into *Replay a shift*, open `dispatch.html?seed=<code>`, or press *Replay shift* on the report to play the same tickets at the same times. The same code and the same actions always grade the same.
- `classic` replays the original 18-ticket shift, matching the tutor answer key.
- Seven new tickets: a library Wi-Fi visit, a known-offline Mac, an ISP maintenance notice, a Denver VPN outage that needs the firewall engineer, a leased copier that goes to Ricoh, a VIP's phone email and a block-hours licence fix.
- PB-08 covers leased equipment and provider notices.

Also in this release:

- **Grader tests.** `node --test 'tests/**/*.test.js'` runs the Service Coordinator engine headlessly: one test per grading rule, the scenario traps, and a full shift played from the answer key (100) and left alone (about 20). No dependencies; CI runs them on every pull request.
- Booking a field tech remotely for onsite work now says "this needs a site visit" instead of wrongly saying they lack the skill.

## 1.3.0 (2026-10-05)

New: **Call back later.** For when a call interrupts a critical ticket.

- On a live call, *Call back later* (or typing "Can I call you back in 5 minutes?") promises a callback and ends the call politely, with no hold timer.
- The ticket shows **Callback due** with a countdown, then **Callback overdue** in red. Questions need you to call back first.
- Grading: calling back within 5 minutes earns credit; missing the deadline costs −10 (and the caller lets you know); closing without the promised callback costs −5. A deferred call no longer counts as first-contact resolution.
- Callers react in character (Ravi's demo is in ten minutes…). No deadline in practice mode. The report shows callbacks kept on time.
- KB-501 now covers handling calls while you're busy with something urgent.

## 1.2.3 (2026-10-05)

- Every ticket has a **topic** (time/clock, Wi-Fi/network, printer, VPN…). Asking about it, as in "is the time fine now?" or "check the printer", counts as asking the user to test. Information questions (what/which/who…) don't.
- More generic status phrases: "check the…", "fine now", "right now", "looks OK?".
- The first fallback now hints at what to do: "Do you want me to try it again?"

## 1.2.2 (2026-10-05)

- Requesters recognise far more ways of being asked to test: "retry", "are you connected?", "see if you can…", "any luck?", "does it work?", "try reconnecting"…
- "I'm working on it" and "give me a minute" now get a polite "I'll wait" instead of a test result.
- Error, computer name and close requests are matched before testing, so "what's the error when you try?" gets the error.
- Access points show clients reconnecting after they come back online (the cafeteria AP showed 0 clients after a power cycle).

## 1.2.1 (2026-10-05)

- **Typed replies are understood** in both shifts. Typed questions that match a scripted one get its answer and credit. "Try again", restart, sign out and back in, computer name, error message and "OK to close?" get answers based on whether the problem is really fixed. Every ticket has its own confirmation and error wording, and other messages get varied fallbacks.
- Having the user test the fix before closing is credited on the report.
- Asking a user for their password costs 10 points. Telling the ransomware victim to restart counts as a restart.
- Fixed: the reply box (and the remote command prompt) could refill with the previous message after sending.

## 1.2.0 (2026-10-05)

New: **Shift 2: Phones On**, a harder help desk shift. Shift 1 (*Day One*) is unchanged.

- 9 new tickets, 7 arriving as live phone calls: repeat lockouts from a phone, ransomware, a VPN group removed by a script, MFA fatigue, a Denver site outage reported twice, a full file server, an angry caller demanding admin rights, and a request to reset a colleague's password
- Phone calls: ringing with a ringtone (mutable), voicemail after 20 s, hold & answer, hang-ups after 45 s on hold, call back; questions and verification need the caller on the line
- Grading for root cause (accounts re-lock if the source isn't fixed), time pressure (ransomware spreads after 90 s), tone (badly worded questions cost points) and first-contact resolution
- Link duplicate tickets to a parent incident
- Directory: last lockout source, recent sign-ins, recent-changes audit trail; new `Workstation-Admins` group
- Remote desktop: offline devices, network isolation, restart
- Server room: carrier WAN circuit with line test, file-server disk contents with a cleanup runbook
- 9 new knowledge-base articles (20 total), a "Server & Storage" category, per-shift best scores, call stats on the report
- The incoming-call widget is now shared with Service Coordinator mode

## 1.1.0 (2026-09-28)

New: **Service Coordinator mode** (`dispatch.html`), an MSP dispatch desk simulator.

- Fictional MSP "Northbound IT" with 5 technicians and 5 clients on premium, standard, co-managed and block-hours agreements
- Sim clock (08:00–17:00) with 1×/2×/4× speed and pause in practice mode
- Live phone calls that go to voicemail if missed
- Triage with an impact × urgency matrix, boards, skills, remote/onsite and estimates
- Dispatch Board for today and tomorrow: lunches, meetings, project time, travel, existing jobs, double-booking protection, P1 interrupts
- Simulated technicians who complete, bounce (wrong skills) or wait on vendors; a technician goes home sick mid-shift
- Client message templates, authorized-contact approvals, Service Manager and Account Manager escalations, vendor cases, duplicate merging
- 18 graded tickets, KPI report with technician utilization, and a 10-article dispatch playbook
- Docs: `docs/COORDINATOR.md` (design notes, answer key, authoring)

## 1.0.0 (2026-09-26)

First public release.

- 11 scenarios covering accounts, access, networking, printing, software, phishing, offboarding and social engineering
- Tools: ticket queue, directory, remote desktop with command prompt, server room, knowledge base
- Event-sourced grading with reopen-on-false-resolve, process checks and collateral-damage penalties
- Timed shift and practice modes, end-of-shift report card
- Light/dark theme and mobile layout
- Tutoring & Pricing page driven by `js/config.js`, with hosted payment links
- Automated screenshot, GIF and banner generation (`tools/screenshots.py`)
- GitHub Pages deployment workflow
