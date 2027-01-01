# Flow language app: working rules for Claude Code

## Who you're working with

The owner, Robert, is not a coder. He decides how the app should behave; you build it and prove it works.

- Talk to him in plain words. No code, file paths or jargon in reports unless he asks.
- Never assume he can check code. Proof must be something he can see: a PASS line, a screenshot, a video, or a check he does on his phone.
- When something needs his decision, say so in one or two sentences and stop. Don't guess how a feature should behave.

## What the app is

A simple, intuitive language app: the learning flow is not high friction, but also not low effort. You learn from sets of real sentences by reading, listening and, for well-known sets, reading aloud. The first target language is Spanish; build so other languages can be added later, but don't build for them now.

## The plan file is the source of truth

`docs/check-and-proof-plan.md` lists every feature as plain-English "when ... then ..." checks, with how each is proven:

- **Auto**: an automated test for that exact sentence, run on every change.
- **Video**: you run the app in a test browser at phone size, do the check, and save a screenshot or short recording.
- **You**: Robert checks it on his phone.

Rules:

1. Build only what the plan's checks describe. If a behavior has no check, or sits in the "Decisions to compare" table without a choice, stop and tell Robert it needs a compare first.
2. Every check marked Auto gets a test whose name is the check's sentence.
3. Run every test, old and new, after every change. Never call something done while any test fails.
4. Never weaken a test to make it pass. If a check seems wrong, tell Robert.
5. When a decision is made, Robert or the plan chat updates the plan; keep `docs/check-and-proof-plan.md` in step with what he tells you.
6. Saved user data (known words, history, settings) must survive every update. Any change that touches stored data needs a test that upgrades real saved data from the previous version.

"Build the next feature" means the next step in the plan's "Build order" section that isn't blocked by an open decision. If every remaining step is blocked, say which decisions are needed and stop.

## Reference prototypes

`docs/reference/` holds the Flow 2.2 and Flow Listener prototypes. Read its README before building anything with a screen. Use them for look, feel, motion and wording; their code may also be converted into the app where appropriate (Robert, Dec 24, 2026), but every behavior still needs its check and test. Since Dec 24, 2026, Flow 2.2 is the baseline: where the plan is silent or undecided, Flow 2.2's behavior, timings and amounts are the starting choice, written into the plan as checks marked "as in Flow 2.2". Robert's own decisions in the plan win wherever they differ.

## Build report (end every piece of work with this)

1. **What changed**: one or two plain sentences.
2. **Auto result**: "X of Y passed". List any failure by its plain-English sentence.
3. **Proof**: screenshots or videos of the new checks, saved in `proofs/` and linked.
4. **Review note**: before reporting, re-read each new test against its sentence in the plan and say if any test checks less than its sentence promises.
5. **Your checks**: only the "You" items Robert should try on his phone for this change, plus anything that failed before.
6. **Link**: where to open the latest version.

## Progress issue (update at the end of every build)

GitHub issue #2, titled "Progress", is Robert's one place to see where the app stands. After every build report, edit that issue's description (GitHub REST API: `PATCH /repos/rjtallafer-cell/flow-language-app/issues/2` with a new `body`). Keep its four sections, in plain words:

1. **Your checks to do**: add this build's "You" checks as unticked boxes under a heading with the build name and date. Never untick or remove boxes Robert ticked; remove a build's group only when all its boxes are ticked and he has said it's done.
2. **Decisions waiting on a compare**: mirror the plan's "Decisions to compare" table. Tick an item once its choice is recorded in the plan.
3. **Feature status**: one row per feature in the plan: Not started, Blocked (and by which decisions), Building, Waiting on your phone checks, or Done.
4. **Recent builds**: add a row (date, build, "X of Y passed", review pass done or not, link to the PR). Keep the newest 10.

Read the issue first and keep everything Robert changed. If editing the issue fails, say so in the build report and include the updated text so he can paste it.

## Technical choices (already decided)

- An installable web app (PWA), phone first. Touch gestures are a core part of the design.
- TypeScript, Vite, and a component framework (React or Svelte; pick one at setup and say which).
- Data stays on the device in IndexedDB (Dexie). No accounts or server yet. A one-tap export/import backup is required in the first release.
- Content is static JSON plus pre-made audio files, built ahead of time. No AI runs inside the app.
- Content is generated by Claude Code itself (no paid API), following the plan's "Content pipeline" section and the prompts in `pipeline/prompts/`: short fresh draft, broad rewrite, concrete automatic checks (scripts in `pipeline/`), one more broad rewrite on failure, then toss. Never patch a set word by word to get past a check. Robert does not want to think about content: when he names a topic, add it to `content/topics.md` and nothing more. Don't ask him content questions; use the house rules.
- Tests: a unit test runner for logic, Playwright for browser checks, screenshots and videos at phone size.
- Hosting: static hosting that deploys automatically from GitHub.
- No microphone or speech recognition.

## Design decisions so far (Flow 2.2)

- Opening shows a minimal start screen; nothing plays without permission. A plain Start button: when scrolling brings it to the middle, the screen behind it comes alive playing a set (no card). Tapping Start opens the single-set card view.
- The set feed sits above the start screen (scroll up); built as in Flow 2.2 on Dec 24, 2026: you swipe up and the feed comes up from below the start screen (Robert to confirm). It's Shorts-style and scrolled manually. Tapping a word in the feed toggles known/unknown. Long-pressing white space in the feed is a hidden power gesture.
- Card view: the set sits on Flow 2.2's stacked card. The set title plays first, then shrinks to small text at the top, and fades out once you're staying on the set (it returns on tap or hover). Changing sentences takes a reach on purpose, because easy switching distracts. On a phone, a setting offers Buttons (back, Pause and next above the card on the left, plus a swipe at the top) or Swipe only (no buttons, swipe at the top); swiping lower does nothing. On a computer, the same buttons sit below the card on the left, as in Flow 2.2. There are no position dots and the next sentence's text is never shown. Tapping outside the set returns to the feed. Word meanings are not on the card: they sit only inside the Check button, as in Flow 2.2, including one meaning for a group of words that belong together (“a lo mejor” = “maybe”).
- Sentences play in random order within a set (an optional “in order” switch, one for the whole app: reading, listening, reading aloud, the feed and the start screen). Each sentence stays for a random time scaled to its length, set by a pace slider (default 0.9×). An untouched set moves on once each of its sentences has shown once; once you interact, the set is locked and cycles indefinitely until you move on. After 90 seconds with no touch (locked or not), an idle pause appears; only a tap resumes.
- Sound: a speaker on the card turns sound on and the whole app (card, feed, start screen) follows into listening. Muting returns everything to text. Check in listening works like Sound check in the old Flow Listener.
- Known words are tracked per dictionary form, across all sets.
- Read-aloud: a say mark sits inside the card's "Read it all" depth label and appears whenever the set's known percent passes a threshold (chosen in the start screen's settings). The sentence appears phrase by phrase and the whole sentence never shows at the end; a visual stays on screen after the run; clicking the run replays it; "hear it" and word meanings sit inside a check, not on the main view. Its own setting: head start (it follows the app-wide “in order” switch). Known words stay highlighted, but the known/unknown toggle visibly can't be changed there.
- Tapping the card's set title shows a panel with facts and a description in the target language, with no stats.
- Settings and stats: two header icons. Stats is a tab in settings and opens on a disclaimer that stats aren't evidence of progress, actual change is. Adding common words as known needs a confirmation. Search sits behind a small icon and shows recent sets first.
- Feed models: several models chosen in settings, with no user tweaking. A model is a phase you're in, switched when your objectives change (e.g. wanting more read-aloud practice), not a day-to-day pick; each is described by the objective it serves, one is the default, and the app never nudges you to switch. Which models exist is still to be decided (candidates: Nearby as default, Wander, Revisit, Random, and six more in the plan’s compare table). Sets are organized by the feed alone: no library and no feed tabs. The model is chosen in settings (Robert, Jan 1, 2027); how it is laid out there, and whether its name ever shows on the start screen, wait on a compare.
- Feed behavior: the feed aims for sets within your reach, never for engagement or time spent. It mixes home sets (close to what you know, good footing), returning sets and occasional reach sets, with randomness inside each. How often a set returns depends on the frequency and amount of your interactions with it, compared against that set's own past visits: rising interaction brings it back sooner, tapering stretches the gap, and heavy interaction on a set with little footing doesn't bring it back sooner. Returning sets are capped so they can't crowd out home sets. A quick skip only lowers a set's odds for a while. The start screen's set always comes from home sets.
- Keep any extra choice off the main screens, available on demand.
