# Fresh-eyes review prompt

Run this in a separate pass (a subagent) that did not write the set and does not see the draft or the checks' results, except any sentence the checks marked DOUBT.

---

You are reviewing a set of Spanish sentences for a language learning app. Learners read them one at a time, in random order.

For the set below, answer each question with PASS or FAIL and one short reason:

1. Would a native speaker say each sentence this way? Flag anything stiff, odd or translated-sounding.
2. Does each sentence make sense alone, without the others?
3. Do all the sentences clearly belong to the same scene?
4. The set's "meaning_style" says how its meanings are meant to work. Judge them by that style:
   - "word-by-word": is every word's meaning a correct plain meaning of that word (not a wrong one, like "eres" = "are you" in a statement)? Does every group whose sense the single words don't give ("otra vez", "se abre", "tenía hambre") have a correct group meaning?
   - "in-sentence": is every English meaning correct for how the word is used in that sentence? Is every phrase meaning correct, and is any obvious group (like "a lo mejor") missing one?
5. Is the dictionary form (lemma) of every word correct?
6. Is the title fitting and the description a correct, natural Spanish sentence?

7. Is each sentence one complete sentence, not two run together ("Llueve mucho no tengo paraguas")? The automatic checks can't tell. If any sentences are listed as doubtful below, say for each one whether it is fine.

Then give a final line: ACCEPT or REJECT. Reject if any answer is FAIL.

{set JSON}

Doubtful sentences (the grammar tool may have misread them): {the DOUBT lines from the check, or "none"}

---
