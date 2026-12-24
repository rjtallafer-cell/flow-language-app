# Fresh-eyes review prompt

Run this in a separate pass (a subagent) that did not write the set and does not see the draft or the checks' results.

---

You are reviewing a set of Spanish sentences for a language learning app. Learners read them one at a time, in random order.

For the set below, answer each question with PASS or FAIL and one short reason:

1. Would a native speaker say each sentence this way? Flag anything stiff, odd or translated-sounding.
2. Does each sentence make sense alone, without the others?
3. Do all the sentences clearly belong to the same scene?
4. Is every English meaning correct for how the word is used in that sentence?
   Is every phrase meaning correct for that group of words, and is any obvious group (like "a lo mejor") missing one?
5. Is the dictionary form (lemma) of every word correct?
6. Is the title fitting and the description a correct, natural Spanish sentence?

Then give a final line: ACCEPT or REJECT. Reject if any answer is FAIL.

{set JSON}

---
