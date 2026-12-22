"""Builds pipeline/data/common-lemmas-es.txt: the 5,000 most common Spanish dictionary forms.

Run once by hand (needs the extra package `wordfreq`); the checks only read the saved file.
Source: wordfreq word-form frequencies (data CC BY-SA 4.0, from subtitles, Wikipedia,
books, web text and more). Each of the 50,000 most frequent word forms is reduced to its
dictionary form by the spaCy Spanish model, and frequencies are summed per dictionary form.
"""
import pathlib
import spacy
import wordfreq

N_FORMS = 50000
N_LEMMAS = 5000
OUT = pathlib.Path(__file__).parent / "data" / "common-lemmas-es.txt"

nlp = spacy.load("es_core_news_md", disable=["parser", "ner"])
forms = wordfreq.top_n_list("es", N_FORMS)
totals: dict[str, float] = {}
for form, doc in zip(forms, nlp.pipe(forms, batch_size=2000)):
    if not form.isalpha():
        continue
    freq = wordfreq.word_frequency(form, "es")
    lemma = (doc[0].lemma_ if len(doc) == 1 else form).lower()
    totals[lemma] = totals.get(lemma, 0.0) + freq

top = sorted(totals, key=totals.get, reverse=True)[:N_LEMMAS]
OUT.write_text(
    "# The 5,000 most common Spanish dictionary forms, most common first.\n"
    "# Built by pipeline/build_frequency_list.py from wordfreq (data CC BY-SA 4.0).\n"
    + "\n".join(top) + "\n",
    encoding="utf-8",
)
print(f"wrote {len(top)} dictionary forms to {OUT}")
