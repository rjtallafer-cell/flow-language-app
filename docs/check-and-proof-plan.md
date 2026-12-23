# Flow app check and proof plan

Dec 20, 2026 · @Robert

## How proof works

Every feature is written as plain-English checks before any code exists, and each check is proven three ways so you never have to read code to know it works.

Each check is written as one sentence: **when** something happens, **then** something you can see or hear happens. Example: when you tap a word in the feed, then it turns known, and it shows as known in every other set too.

The three kinds of proof:

- **Auto:** a small test program Claude writes for that exact sentence. It runs automatically on every change and reports in words: “PASS: tapping a word marks it known everywhere.” It catches things breaking later without anyone noticing.
- **Video:** Claude runs the app in a real browser at phone size, performs the check, and records a short screen video or screenshots. You watch it happen instead of trusting a report.
- **You:** you do the check yourself on your phone from a short checklist. Feel matters in this app (gestures, timing, fades), and only you can sign that off.

The working loop for each feature:

1. Agree the checks in this doc, in words, before building.
2. Claude builds the feature and writes the Auto tests for it.
3. Claude runs all Auto tests, old and new, and records the Video proofs.
4. You get a short build report (see the last section) and do the You checks on your phone.
5. Anything that fails or feels wrong becomes a new check, so it can never quietly come back.

## Definition of done

A feature is done only when every one of its checks passes all the proof it is marked for, and you have signed it off on your phone.

Ground rules:

- **No check, no feature.** If something can’t be put into a when/then sentence, the design isn’t settled yet, and we settle it before building.
- **Everything runs every time.** Every change re-runs every Auto test in the app, not just the new ones. A report that says 140 of 141 passed means something broke, and it gets fixed before moving on.
- **Claude never marks its own work done.** A separate review pass that didn’t write the code checks the tests against these sentences, so a test can’t quietly check something easier than what was promised.
- **Proof is shown, not claimed.** “It works” is not proof. A PASS line, a video or your own tap is.
- **Real devices.** Gesture and timing checks are proven on your phone, plus at least one iPhone and one Android if the app is shared with others.
- **Your data is sacred.** Any change that touches saved data (known words, history) must prove nothing is lost when updating from the previous version.

## Decisions to compare

Any behavior that isn’t decided yet gets a compare before it gets a check: you choose between working options, and the checks are written from your choice.

How a compare works:

1. The undecided behavior is listed in the table below, with the options the compare will show.
2. Claude builds the compare: 2 to 4 working options side by side, using the same sentences in each, so only the behavior differs. Gestures and timing are always live and tryable on your phone, never just pictures.
3. Each option carries one plain line on how it behaves, what it trades off, and the check it would turn into, so you can see what you’re agreeing to.
4. You pick one, combine parts, or ask for more variants. Nothing is chosen for you.
5. Your choice goes in the Chosen column. Claude then writes its when/then checks into that feature’s table, and only then does building start.

If a choice later feels wrong in real use, it comes back here as a new compare rather than being changed quietly.

| Undecided behavior | Options the compare will show | Checks go into | Chosen |
| --- | --- | --- | --- |
| How long a sentence stays before auto-advance | Calm (8–14 s), medium (5–9 s), brisk (3–6 s), or scaled to sentence length | Set engine | Scaled to length, as in Flow 2.2: (1.8 s + 0.42 s per word, + 1.2 s with sound on) × a random 0.7–1.45, divided by pace. A pace slider in settings, 0.6× to 1.6×, default 0.9×. Robert, Dec 21, 2026 |
| When the idle pause appears | After 2, 3 or 5 sets with no interaction, or after a set amount of time | Set engine | After 90 seconds with no touch (5 minutes during a read-aloud run), as in Flow 2.2. An untouched set moves on once each of its sentences has shown once. Robert, Dec 21, 2026 |
| When a set you’re staying on goes quiet into the idle pause | After a number of full cycles, or after a set amount of time | Set engine | The same 90 seconds with no touch. Robert, Dec 21, 2026 |
| What happens when the phone locks during listening | Pause everything, or keep audio playing like a podcast | Sound and listening mode |  |
| iPhone silent switch on while listening | Play anyway, or show a small notice | Sound and listening mode |  |
| Which feed models exist, and each one’s one-line promise (described by the objective it serves) | Candidates: Nearby (default; building your core), Wander (widening out), Revisit (practicing what you’ve taken in, e.g. read-aloud), Random (no steering), each shown running on a simulated history | Feed models |  |
| How the feed handles having only a few sets | Repeat with a minimum gap before any set comes back, repeat freely, or show a gentle “that’s all for now” | Feed models |  |
| How large a share of the feed returning sets may take | At most 1 in 5, 1 in 4 or 1 in 3 of the sets shown, each shown running on a simulated history | Feed models |  |
| How long a quickly skipped set stays less likely, and how it recovers | For a day, for three days, or until a number of other sets have been shown; recovering all at once or gradually | Feed models |  |
| What counts as good footing in a set | A share of its words marked known (for example 60%, 70% or 80%), or that share plus having stayed with the set before, tried on real sets | Feed models; Feed and start screen |  |
| Default known-percent for the say mark | 70%, 80% or 90% known, tried on real sets | Card view; Read-aloud |  |
| Read-aloud phrase pace | Fixed time per phrase, scaled by phrase length, or next phrase on tap | Read-aloud |  |
| What stays on screen after a read-aloud run | A small icon, a faded outline of the run, or a soft marker | Read-aloud |  |
| Which non-performance stats to show | Candidates such as time spent with a set, sets returned to, first and latest visit | Settings and stats |  |
| How your data gets backed up before syncing exists | Manual export button only, or export plus an occasional reminder | Data safety |  |
| How you change sentences on the card (switching too easily is what distracts, so it should take a reach) | Many placements of buttons and swipes, tried in the plan chat on Dec 21 | Card view | On a phone: an option in settings, either Buttons (back, Pause and next above the card on the left, with a swipe up there too) or Swipe only (no buttons, swipe at the top). On a computer: the same buttons below the card on the left, as in Flow 2.2. The set sits on Flow 2.2’s stacked card. Robert, Dec 21, 2026 |
| Which Spanish voice reads the audio | 3–4 voices reading the same set | Content pipeline (audio) | |

The options listed are starting points. Add a row any time you hit something you aren’t sure about, and it gets a compare.

## Build order

Features are built one at a time in this order, each starting only once its decisions are made and its checks are written. Step 0 is done.

0. **App shell**: installable app, offline start, test setup, automatic checks and publishing. Done Dec 20, 2026.
1. **Content pipeline**: topic queue, fresh draft, broad rewrite, concrete checks and fresh-eyes review, starting with 3 sets from starter topics. Text first; audio waits on the Spanish voice compare. Text part done Dec 21, 2026 (3 sets accepted, 2 tossed); audio still waits on the voice compare.
2. **Set engine and card view**, text only. Decisions made Dec 21, 2026. The stacked card and the new way to change sentences were built Dec 22, 2026. The swipe hint (the first sentence leaning once) waits on Robert's OK. Until the feed (step 5) exists, the hello screen gets a plain Start button and a settings icon (pace and in order only), and tapping outside the set returns to it. The say mark waits on its percent decision, and long-press meanings wait on step 3.
3. **Known words, meanings and history**: marking words known, long-press meanings, and the record of what you did that the feed models will use. Waits on nothing.
4. **Sound and listening mode**. Waits on: phone locking during listening, the iPhone silent switch.
5. **Feed and start screen**. Waits on nothing.
6. **Feed models**. Waits on: which models and their promises, how the feed handles few sets, the returning-set share, how a skipped set recovers, what counts as good footing.
7. **Read-aloud**. Waits on: the say mark's default percent, phrase pace, what stays on screen after a run.
8. **Settings, stats, offline, data safety and a short tutorial**. Waits on: which non-performance stats, how backup works. The export backup must be in the first release Robert relies on.

When a step is blocked, the next unblocked step can go first. Steps 3 and 5 can start any time after step 2.

The Flow 2.2 prototype and Flow Listener are kept in `docs/reference/` as references for look and feel. Where a prototype and this plan differ, this plan wins.

## App shell

The empty app the features are built into. These checks prove it installs, opens and works offline, and give one working example of each kind of proof.

| Check (when … then …) | Proof |
| --- | --- |
| When the app is added to a home screen, then it is named Flow and opens full-screen with its own icon | Auto (logic); You: add it to your home screen and open it |
| When you open the app, then the hello screen says Flow | Auto |
| When you open the app, then the phone is offered everything it needs to install it and run it offline | Auto |
| When the app has been opened once and the network goes off, then it still opens and says Flow | Auto; You: airplane mode |
| When you open the app on a phone-size screen, then Flow shows in the middle, with nothing cut off | Video |

The hello screen is a placeholder: it is replaced by the start screen when that feature is built.

## Content pipeline

Claude writes each set from a topic, rewrites it broadly, and the result must pass concrete automatic checks on the Spanish. A set that still fails after rewriting is thrown away, never patched word by word.

How a set is made:

1. **Topic queue.** Robert names a topic in any chat and it is added to `content/topics.md`. That is all that is asked of him.
2. **Fresh draft.** Claude writes the set from `pipeline/prompts/draft.md`, a deliberately short prompt with almost no rules, so the writing stays natural.
3. **Broad rewrite.** A second pass, `pipeline/prompts/rewrite.md`, rewrites the whole set freely to the house rules below.
4. **Concrete checks.** Automatic language tools test every sentence (table below).
5. **One more chance, then out.** A failing set gets one more broad rewrite with the failure reasons. If it fails again, it is tossed and logged with why in `content/tossed.md`.
6. **Fresh-eyes review.** A separate Claude pass that didn't write the set reads it with `pipeline/prompts/review.md` for naturalness, sense and correct meanings. It can reject a set, but can never pass one that failed a concrete check.
7. **Audio** is made for accepted sets once the Spanish voice is chosen.

Generation runs inside Claude Code, so it costs nothing beyond the Claude plan. No AI runs inside the app itself.

House rules, applied in the rewrite, not the draft:

- 6–8 sentences sharing one everyday scene or topic.
- Each sentence makes sense on its own, since sentences play in random order.
- 4–16 words per sentence, one idea each, natural to read aloud and easy to break into spoken phrases.
- Mostly common everyday words; neutral Spanish understood in Spain and Latin America; no brands, rare names or slang.
- A short Spanish title and a one-sentence Spanish description.
- For every word, its dictionary form and a short English meaning as used in that sentence.
- A verb's dictionary form is always the plain infinitive, also with an attached or separate pronoun ("me siento" and "sentarse" both count as "sentar"), so a known verb is tracked once. Articles are "el"/"un"; pronouns and "al"/"del" are their own dictionary form. Added Dec 21, 2026 after a review found sets mixing the two; the dictionary-form check enforces it.

| Check (when … then …) | Proof |
| --- | --- |
| When a set is checked, then every word is a real, correctly spelled Spanish word | Auto: Spanish spelling dictionary |
| When a set is checked, then articles, nouns and adjectives agree in gender and number | Auto: grammar analyzer reads each word's gender and number |
| When a set is checked, then every sentence has a conjugated verb and reads as one sentence | Auto: grammar analyzer |
| When a set is checked, then sentence count and lengths are within the house rules | Auto |
| When a set is checked, then at least 90% of its words are among the 5,000 most common Spanish words | Auto: word-frequency list |
| When a set is checked, then no sentence repeats one already in the library | Auto |
| When a set is checked, then its title and description are Spanish | Auto: spelling dictionary |
| When a set is checked, then every word links to a dictionary form that exists | Auto |
| When the checks run on planted bad sentences (misspellings, wrong gender, English words, no verb, too long), then every one is caught | Auto, on every change |
| When the checks run on the prototype's sample sets, then all of them pass | Auto, on every change |
| When a set passes the checks, then it still reads naturally and its meanings are right | Fresh-eyes review; You: spot checks |
| When new sets are added, then words you already marked known stay known, and released sets never change unless you ask | Auto |
| When audio is made, then every accepted sentence has a file that plays and says that sentence | Auto; You: listen to 10 |

Your spot checks, the only content work for you:

- After each generation run, the report shows 3 random accepted sets and 1 tossed set with its reasons. Skim them and flag anything off. Each flag becomes a new planted bad sentence, so the checks learn from it.
- If you flag more than 1 of the 3 accepted sets in a run, generation pauses until the checks are improved.

Claude Code picks the specific tools at setup and must prove each one with the planted-bad test before trusting it.

Tools chosen (Dec 21, 2026), each proven by the planted-bad test:

- Spelling: the Hunspell Spanish dictionary from LibreOffice.
- Grammar (gender, number, verbs, sentence boundaries): the spaCy Spanish model (medium size).
- Common words: the 5,000 most common Spanish dictionary forms, built once from the wordfreq word counts (subtitles, Wikipedia, books, web) and saved in the repository.

Known weakness: the grammar analyzer sometimes reads a word describing a person or an action as describing the noun beside it ("Volvemos a casa cansados", "corta la cebolla muy rápido"), or a verb as an adjective ("pica"). These are false alarms: they can toss a good set, never pass a bad one. In the first run they tossed one set and cost two rewrites.

## Set engine

The set engine is the heart of the app, so it is proven mostly by Auto tests that run it thousands of times at high speed, where a person could only try it a few times.

| Check (when … then …) | Proof |
| --- | --- |
| When a set plays, then its sentences come in random order, and over many runs every sentence appears roughly equally | Auto: 1,000 simulated runs |
| When a set plays, then the same sentence never shows twice in a row | Auto |
| When “in order” is on in settings, then sentences play first to last, every time | Auto |
| When nothing is touched, then each sentence stays (1.8 s + 0.42 s per word) × a random 0.7–1.45, divided by pace, never outside that range | Auto: timing measured; You: does the pace feel natural? |
| When sound is on, then each sentence stays 1.2 s longer before the random spread and pace are applied | Auto |
| When you have never moved the pace slider, then pace is 0.9× | Auto |
| When you move the pace slider (0.6× to 1.6×), then higher pace makes sentences stay less long and lower pace longer | Auto |
| When an untouched set has shown each of its sentences once, then the next set starts, never the same set back to back | Auto |
| When you interact with a set, then it stays on that set and cycles it indefinitely until you move on | Auto; Video |
| When 90 seconds pass with no touch, then the idle pause screen appears, and only a tap resumes | Auto; Video |
| When a set you were staying on gets no touch for 90 seconds, then it also falls into the idle pause | Auto |
| When the phone locks or you switch apps, then playback pauses and resumes where it left off | You |

Timing, the pace slider and the idle pause follow Flow 2.2, chosen by Robert on Dec 21, 2026 (see Decisions to compare).

“In order” is one switch for the whole app, chosen by Robert on Dec 23, 2026: reading, listening, reading aloud, the feed and the start screen all follow it. It is off until you turn it on. No mode gets its own in-order setting.

## Card view, known words and meanings

The card view is proven on two fronts: Auto tests for what it shows and saves, and your hands-on checks for how its gestures and fades feel.

| Check (when … then …) | Proof |
| --- | --- |
| When a set starts, then its title plays first, then shrinks to small text at the top | Video; You |
| When you interact and start staying on a set, then the title fades out right away, and comes back on tap or hover | Video; You |
| When you press next or back, then the sentence changes within the same set, never to another set, and back returns to the sentence you just saw | Auto; You |
| When you change sentences, then next slides one way and back slides the other | Video; You |
| When you press Pause, then the sentence stays until you press Play, back and next still work, and the 90-second idle pause does not appear | Auto; You |
| When you’re on a phone with Buttons chosen, then back, Pause and next show above the card on the left | Auto; Video; You |
| When you’re on a phone with Swipe only chosen, then no buttons show | Auto; Video |
| When you swipe left or right at the top of a phone screen (above the card or on its top fifth), then the sentence changes within the same set, with either choice | Auto; You |
| When you swipe on the sentence or anywhere lower, then the sentence does not change | Auto; You |
| When you tap beside the buttons and miss, then you do not leave the set | Auto |
| When you change between Buttons and Swipe only, then the choice is still there after closing and reopening the app | Auto |
| When you’re on a computer, then the buttons sit below the card on the left, and the left and right arrow keys work too | Auto; Video; You |
| When you look at the card, then nothing shows position (no dots) and the upcoming sentence’s text is never visible | Auto; Video |
| When you long-press a word, then its meaning appears, and letting go hides it | Auto; You |
| When you mark a word known, then it shows as known in every set and after closing and reopening the app | Auto |
| When you tap outside the set, then you return to the set feed | Auto; You |
| When a set’s known percent passes the threshold, then the say mark appears in the “Read it all” depth label, whatever the label reads | Auto |
| When a set is below the threshold, then the say mark is absent | Auto |
| When you tap the set title, then a panel shows facts and a target-language description, with no stats | Auto; Video |

Changing sentences takes a reach on purpose, chosen by Robert on Dec 21, 2026: easy switching pulls attention away from the sentence. Never add an easy way to switch near the thumb. “Phone” means a touch screen, and “computer” means a mouse or trackpad. Buttons is the default on a phone (Claude’s suggestion, because Swipe only shows no sign that sentences can be changed and has no pause; Robert can change it). A swipe may start on the buttons’ row, even on a button; a press that doesn’t move is still a press. The working sample’s swipe hint (the first sentence leans once) is not built until Robert confirms it. A working sample and pictures are in `docs/reference/changing-sentences/`.

## Sound and listening mode

Sound mode is proven by checking that one tap on the card’s speaker changes the whole app, and one mute changes it all back, with no screen left behind in the wrong mode.

| Check (when … then …) | Proof |
| --- | --- |
| When you tap the speaker on the card, then audio starts and the card, feed and start screen all switch to listening | Auto: every screen checked; Video |
| When you mute, then every screen returns to text | Auto; Video |
| When listening is on, then each sentence’s audio plays fully before the next one, never overlapping | Auto; You |
| When “in order” is on, then sentences play first to last in listening too | Auto |
| When you close and reopen the app, then it opens in the mode you left it in | Auto |
| When Check is used in listening, then it works as Sound check did in Flow Listener | You: side by side with Flow Listener |
| When the phone is on silent or headphones are unplugged, then the app behaves sensibly and says so | You: iPhone and Android |
| When the network is off, then audio for already-loaded sets still plays | Auto; You: airplane mode |

The first-tap rule matters: phones block sound until you tap something, so the speaker tap itself must be what starts audio. This is proven on a real iPhone, where it most often fails.

## Feed and start screen

The feed and start screen are proven mainly by video and by your thumb, because their value is in how scrolling and the Start reveal feel.

| Check (when … then …) | Proof |
| --- | --- |
| When you open the app, then a minimal start screen appears and nothing plays without your permission | Auto; Video |
| When the Start button scrolls to the middle, then the screen behind it comes alive playing the set, with no card | Video; You |
| When you tap Start, then you go to the single-set card view | Auto |
| When you scroll up from the start screen, then the set feed appears above it | Auto; You |
| When you scroll the feed, then it moves only when you scroll, one set per swipe, and snaps cleanly | Video; You |
| When you tap a word in the feed, then it toggles known or unknown, and the change shows everywhere | Auto |
| When you long-press white space in the feed, then the mode-switch gesture works, and does nothing unwanted elsewhere | Auto; You |
| When “in order” is on, then sets in the feed and behind the Start button play first to last too | Auto |
| When you open search, then recent sets show first, with “see more” | Auto; Video |
| When the idle screen shows its dashboard button, then going to the dashboard asks for confirmation, and tapping elsewhere continues | Auto; You |
| When scrolling fast on an older phone, then it stays smooth | You: your phone; Auto: frame-rate measure in the test browser |

## Feed models

Feed models are proven with made-up usage histories: we describe a learner in words, feed that history to the model, and check the feed it produces matches what the model promises.

| Check (when … then …) | Proof |
| --- | --- |
| When your interactions with a set rise compared with that set’s own past visits, then it comes back sooner; when they taper off, then the gap before it returns grows | Auto: simulated history |
| When a set draws lots of interaction but you have little footing in it, then it does not come back sooner | Auto: simulated history |
| When returning sets are due, then they never crowd out home sets beyond the agreed share | Auto: simulated history |
| When you quickly skip a set, then its odds drop for a while and then recover | Auto: simulated history |
| When the start screen picks a set, then it is always one you have good footing in | Auto: simulated history |
| When the feed is choosing sets, then nothing in its choice rewards time spent or number of taps | Auto: simulated history |
| When the Revisit model is chosen, then well-known sets suitable for read-aloud show up more | Auto: simulated history |
| When “fully random” is chosen, then every set has an equal chance | Auto: 1,000 draws |
| When you switch models, then the feed changes on the next sets, and your history is untouched | Auto |
| When you have never chosen a model, then the default model is used | Auto |
| When you use any model, then the app never suggests or reminds you to switch | Auto; Video |
| When there are only a few sets, then the feed still never repeats the same set back to back | Auto |
| When a model is chosen in settings, then there are no sliders or tweaks, only the choice of model | Auto; Video |
| When you use a model for a week, then the feed feels like the model’s description | You: one-week diary note per model |

A model is a phase you’re in, switched when your objectives change (for example, wanting more read-aloud practice), not a day-to-day pick. Which models exist and their one-sentence promises are decided by a compare (see Decisions to compare); each promise is what that model’s tests check.

## Read-aloud

Read-aloud is proven by checking the phrase-by-phrase run never shows the whole sentence, and by you reading aloud through real sets to judge whether the pacing works.

| Check (when … then …) | Proof |
| --- | --- |
| When you tap the say mark, then read-aloud starts on that set | Auto; Video |
| When a sentence runs, then it appears phrase by phrase, and the whole sentence never shows at the end | Auto: every frame of a run checked; Video |
| When a run ends, then the visual left on screen stays, not a blank screen | Video |
| When you click the finished run, then that sentence replays | Auto; You |
| When you open the check, then “hear it” and word meanings are there, and not on the main view | Auto; Video |
| When known words appear, then they stay highlighted, and the known/unknown toggle visibly can’t be changed here | Auto; You |
| When “in order” is on, then sentences run first to last in read-aloud too | Auto |
| When “head start” is on, then the previous sentence’s icon stays while the next run starts below it | Video; You |
| When the threshold is changed in start-screen settings, then the say mark appears or disappears to match | Auto |
| When a read-aloud run gets no touch for 5 minutes, then the idle pause appears | Auto |
| When you read aloud through 3 real sets, then the phrase pace leaves time to speak but doesn’t drag | You |

No microphone or speech recognition is used, so there is nothing to prove there. If that changes, it gets its own checks first.

## Settings, stats, offline and data safety

These are the checks that protect you as a user: settings that stick, honest stats, an app that works without signal, and known words that are never lost.

| Check (when … then …) | Proof |
| --- | --- |
| When you change any setting, then it is still set after closing and reopening the app | Auto: every setting |
| When you look for “in order” in settings, then there is one switch for the whole app, not one for each mode | Auto; Video |
| When you open stats, then the disclaimer shows first: stats aren’t evidence of progress, actual change is | Auto; Video |
| When you add common words as known, then a confirmation step appears first | Auto |
| When per-set known words are shown, then the counts match what you actually marked | Auto |
| When you install the app to your home screen, then it opens full-screen like an app | You: iPhone and Android |
| When you’re offline, then sets you’ve opened before still work, text and audio | Auto; You: airplane mode |
| When the app updates, then your known words, history and settings survive | Auto: upgrade from the previous version with real saved data |
| When you export your data, then you get a file, and importing it on another device restores everything | Auto; You: once |
| When storage is cleared by the phone, then you are warned beforehand where possible, and an export backup exists | You |

Until syncing exists, your known words live only on your phone. A one-tap export is part of the first release for that reason.

## Your phone checklist and the build report

After each build you get a one-screen report, then spend about 10 minutes on your phone with the checklist below. Tick only what you’ve done yourself.

The build report always has the same five parts:

1. **What changed**, in one or two plain sentences.
2. **Auto result**: total passed out of total, e.g. “141 of 141 passed”. Any failure is listed by its plain-English sentence.
3. **Videos and screenshots** of the new feature’s checks.
4. **Reviewer note** from the separate review pass: any test that checks less than its sentence promises.
5. **Your checks for this build**: only the You items for what changed, plus anything that failed before.

Standing phone checklist (run before calling any version finished):

- [ ] Open the app from the home screen; nothing plays until I choose
- [ ] Start a set; the title plays, shrinks, then fades once I interact
- [ ] Change sentences with the buttons at the top, then with Swipe only; tap outside to reach the feed
- [ ] Scroll the feed; it snaps cleanly and feels smooth
- [ ] Tap a word known in the feed; it shows known in the card view too
- [ ] Long-press a word; the meaning appears and hides
- [ ] Turn sound on; every screen follows. Mute; every screen returns to text
- [ ] Leave it untouched; the idle pause appears and only a tap resumes
- [ ] Read one well-known set aloud via the say mark; the pace works
- [ ] Turn on airplane mode; a set I’ve used before still plays
- [ ] Close and reopen; my mode, settings and known words are all still there
- [ ] Overall: it still feels simple, not high friction but not low effort
