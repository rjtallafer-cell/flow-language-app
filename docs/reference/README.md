# Reference prototypes

Single-page prototypes made while designing the app. Open them in a browser to see and try how things should look, move and feel.

- `flow-2.2.html`: the latest full prototype (start screen, card view, feed, sound/listening, read-aloud). Updated Dec 23, 2026 (copied in from PR #6 on Dec 24): a set laid out like a script ("La mesa siete": the speaker's name above a spoken line, the narrator in italics), four sets of very short sentences, a wider random time per sentence, and one "in order" switch. Its six regular sets and the one "in order" switch are built; the script set, the short-sentence sets and the wider time are not, and wait on Robert.
- `short-stories.md`: Flow 2.2's five short stories written out with their word and group meanings, as an example of how Robert likes meanings set up. It is the example for the word-by-word meaning style, and the content checks run on it (`pipeline/fixtures/short-stories-meanings.json`).
- `flow-listener.html`: the earlier listening prototype. The plan's listening "Check" should work like its Sound check.
- `changing-sentences/sample.html`: a working sample of the two phone choices Robert picked on Dec 21, 2026, on the stacked card: Buttons (labelled U) and Swipe only (labelled X). Open it on a phone and use "Try it full screen".

![Phone, Buttons](changing-sentences/phone-buttons.png)
![Phone, Swipe only](changing-sentences/phone-swipe-only.png)
![Where swiping works on a phone](changing-sentences/phone-swipe-area.png)
![Computer, buttons below the card as in Flow 2.2](changing-sentences/computer-buttons.png)

About the changing-sentences sample:

- The green area in the third picture only marks where swiping works. It is never shown in the app.
- The swipe area is everything above the card plus the top fifth of the card. The sentence follows the finger. Swiping lower does nothing.
- The first sentence leans once as a hint that it can be swiped. Robert saw this but hasn't confirmed it, so ask him before building it.
- The sample is only for phones. On a computer it still shows the phone layout; follow the computer picture and `flow-2.2.html` instead.
- The phone label, "Try it full screen", "Pick", notes and the "You left the set" screen belong to the sample, not the app.

How to use them:

- They show look, feel, motion and wording. Their code may be converted into the app where appropriate (Robert, Dec 24, 2026), as long as every behavior gets its check and test.
- Where a prototype and `docs/check-and-proof-plan.md` differ, the plan wins. Some prototype parts were later changed, and some values in them (timings, thresholds) are placeholders still waiting on a decision in the plan's "Decisions to compare" table. Never treat a prototype's value as decided.
- If a prototype shows something the plan doesn't cover, ask Robert instead of building it.
