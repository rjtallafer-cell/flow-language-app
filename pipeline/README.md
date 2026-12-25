# Content pipeline

How sets are made is described in `docs/check-and-proof-plan.md` ("Content pipeline"). This folder holds the tools.

- `prompts/`: draft, broad rewrite and fresh-eyes review prompts.
- `check.py`: the concrete automatic checks (spelling, gender and number, verb and one sentence, house-rule shape, common words, no repeats, Spanish title and description, dictionary forms).
- `release.mjs`: records accepted sets in `content/released.json` so they can never change quietly.
- `data/common-lemmas-es.txt`: the 5,000 most common Spanish dictionary forms (built by `build_frequency_list.py`).
- `fixtures/`: the planted bad sentences and the prototype's sample sets, used by the tests.
- `drafts/`: the fresh draft each set started from.

Setup (once): `python3 -m venv .venv && .venv/bin/pip install -r pipeline/requirements.txt`, plus `npm ci` (the spelling dictionary comes from npm).

A generation run:

1. Take topics from the top of "Waiting" in `content/topics.md`.
2. Draft with `prompts/draft.md`, save it in `drafts/`, rewrite with `prompts/rewrite.md` into `content/sets/<id>.json`.
3. `.venv/bin/python pipeline/check.py content/sets/<id>.json`. On failure: one more broad rewrite with the reasons, then toss (move to `content/tossed/`, log in `content/tossed.md`). A line starting with DOUBT is not a failure: pass that sentence to the review in step 4.
4. Fresh-eyes review in a separate subagent with `prompts/review.md`; log it in `content/review-log.md`, including how each doubtful sentence was settled. A rejection counts as a failure in step 3.
5. `node pipeline/release.mjs` to record the accepted sets, then `npm test`.
