# Broad rewrite prompt

Give the rewriter the draft and this prompt. On a second attempt, also give it the failure reasons from the checks.

---

Here is a short Spanish scene. Rewrite it as a set for a language learning app. Rewrite as freely as you need: keep the feeling and topic, change anything else. Don't fix it word by word.

The set must:

1. Have 6 to 8 sentences about the same everyday scene.
2. Make sense one sentence at a time. Learners see the sentences in random order, so no sentence may depend on the one before it ("después de eso", "él" with no name nearby, "por eso"). Each sentence should still clearly belong to the scene.
3. Keep every sentence between 4 and 16 words, with one idea per sentence.
4. Sound natural read aloud, with phrasing that breaks easily into spoken chunks.
5. Use mostly very common everyday words. A few less common words are fine if the scene needs them.
6. Use neutral Spanish understood in both Spain and Latin America. No slang, brand names, or unusual names.
7. Have a short Spanish title (2 to 5 words) and a one-sentence Spanish description of the scene.

Reply in exactly this JSON shape and nothing else:

{
  "title": "...",
  "description": "...",
  "sentences": [
    {
      "text": "...",
      "words": [ { "word": "...", "lemma": "...", "meaning": "short English meaning as used here" } ],
      "phrases": [ { "start": 0, "end": 1, "text": "...", "meaning": "short English meaning of the group" } ]
    }
  ]
}

List every word of each sentence, in order, in "words" (not punctuation). "lemma" is the dictionary form: infinitive for verbs, masculine singular for adjectives, singular for nouns. For verbs, always the plain infinitive: "me siento" is "sentar" (with "me" as its own word), "levantarla" is "levantar", a past participle such as "hecho" is "hacer". Articles are "el" or "un"; pronouns such as "me", "se", "lo" and the contractions "al" and "del" are their own dictionary form.

"phrases" lists groups of two or more words that mean something together, beyond their single words ("a lo mejor" = "maybe", "tengo ganas de" = "I feel like", "otra vez" = "again", "al final" = "in the end"). "start" and "end" count the sentence's words from 0, and "text" is exactly those words. Groups never overlap. Leave a sentence's "phrases" out if it has none.

{if retry: These problems were found in the last version. Rewrite the whole set again so none of them happen: {failure reasons}}

---
