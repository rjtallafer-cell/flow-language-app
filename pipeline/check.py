"""Concrete automatic checks for Spanish sets (docs/check-and-proof-plan.md, "Content pipeline").

Tools:
- Spelling: the Hunspell Spanish dictionary (npm package dictionary-es, from LibreOffice),
  read with spylls.
- Grammar: the spaCy Spanish model es_core_news_md (parts of speech, gender, number,
  verb forms, sentence boundaries).
- Common words: pipeline/data/common-lemmas-es.txt, the 5,000 most common dictionary forms.

Usage:
  python pipeline/check.py FILE...           readable report for set files, exit 1 on any failure
  python pipeline/check.py --json FILE...    the same as JSON (used by the tests)
  python pipeline/check.py --sentences FILE  check a list of single sentences (planted bad sentences)
  python pipeline/check.py --batch FILE      many checks in one run (used by the tests):
      {"sets": [{"name": "...", "data": {...}, "in_library": true}], "sentences": [{"text": "...", "words": [...]}]}

A set file looks like:
  {"id": "...", "language": "es", "title": "...", "description": "...",
   "sentences": [{"text": "...", "words": [{"word": "...", "lemma": "...", "meaning": "..."}],
                  "phrases": [{"start": 0, "end": 1, "text": "...", "meaning": "..."}]}]}
  "phrases" is optional: groups of words with one meaning, like "a lo mejor" = "maybe" (as in Flow 2.2),
  words start to end counted from 0.
"""
from __future__ import annotations

import json
import pathlib
import re
import sys
import unicodedata

ROOT = pathlib.Path(__file__).resolve().parent.parent
LIBRARY = ROOT / "content" / "sets"
DICTIONARY = ROOT / "node_modules" / "dictionary-es" / "index"
COMMON = ROOT / "pipeline" / "data" / "common-lemmas-es.txt"
KNOWN_GROUPS = ROOT / "pipeline" / "data" / "known-groups-es.txt"

# The two meaning styles a set may use (Robert, Dec 24, 2026).
# "in-sentence": each word's meaning fits how it is used in that sentence; groups are optional.
# "word-by-word": each word gets its plain meaning, and groups carry the real sense (as in Flow 2.2's short stories).
MEANING_STYLES = {"in-sentence", "word-by-word"}
MAX_MEANING_WORDS = 4

# House rules.
MIN_SENTENCES, MAX_SENTENCES = 6, 8
MIN_WORDS, MAX_WORDS = 4, 16
MIN_TITLE_WORDS, MAX_TITLE_WORDS = 2, 5
COMMON_SHARE = 0.90

WORD_RE = re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+")
SENTENCE_SHAPE = re.compile(r"^[¿¡]?[A-ZÁÉÍÓÚÑ][^.!?]*[.!?]$")
VERB_LEMMA = re.compile(r"(ar|er|ir|ír)(se)?$")

# Adjectives that agree with the subject of the clause, not the noun beside them
# ("hacemos una sopa juntos").
SUBJECT_ADJECTIVES = {"juntos", "juntas", "junto", "junta", "solo", "sola", "solos", "solas"}
# Masculine-looking determiners used before feminine nouns starting with a stressed a ("el agua").
STRESSED_A_DETERMINERS = {"el", "un", "algún", "ningún"}
# Nouns that look plural but are the same in singular ("el lunes", "los lunes").
SAME_IN_BOTH_NUMBERS = {"lunes", "martes", "miércoles", "jueves", "viernes"}

_nlp = None
_dictionary = None
_common = None


def nlp():
    global _nlp
    if _nlp is None:
        import spacy

        _nlp = spacy.load("es_core_news_md", disable=["ner"])
    return _nlp


def dictionary():
    global _dictionary
    if _dictionary is None:
        from spylls.hunspell import Dictionary

        _dictionary = Dictionary.from_files(str(DICTIONARY))
    return _dictionary


def common_lemmas() -> set[str]:
    global _common
    if _common is None:
        lines = COMMON.read_text(encoding="utf-8").splitlines()
        _common = {line.strip() for line in lines if line.strip() and not line.startswith("#")}
    return _common


def words_of(text: str) -> list[str]:
    return WORD_RE.findall(text)


def is_spelled(word: str) -> bool:
    return bool(dictionary().lookup(word))


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFC", text.lower())
    return " ".join(words_of(text))


# ---------------------------------------------------------------- sentence checks


def check_spelling(text: str) -> list[str]:
    return [f'"{w}" is not a correctly spelled Spanish word' for w in words_of(text) if not is_spelled(w)]


def _feature(token, name: str) -> str | None:
    values = token.morph.get(name)
    return values[0] if len(values) == 1 else None


def _number_is_unclear(noun) -> bool:
    """Nouns ending in -s with no singular form ("paraguas", "cumpleaños") can be singular or plural."""
    word = noun.lower_
    if word in SAME_IN_BOTH_NUMBERS:
        return True
    if not word.endswith("s"):
        return False
    return not is_spelled(word[:-1]) and not (word.endswith("es") and is_spelled(word[:-2]))


def _noun_features(noun) -> dict[str, str | None]:
    """The noun's gender and number. When the analyzer leaves a lowercase noun bare (it sometimes
    takes "flor" or "perro" for a name), the word is read again on its own in a plain sentence."""
    found = {name: _feature(noun, name) for name in ("Gender", "Number")}
    if all(found.values()) or not noun.text.islower():
        return found
    probe = nlp()(f"Veo {noun.text}.")[1]
    if probe.pos_ == "NOUN":
        for name in found:
            found[name] = found[name] or _feature(probe, name)
    return found


def check_agreement(doc) -> list[str]:
    """Articles, determiners and adjectives must match their noun (and each other) in gender and number."""
    problems = []
    for noun in doc:
        if noun.pos_ not in ("NOUN", "PROPN"):
            continue
        group = [noun]
        for child in noun.children:
            if child.dep_ == "det" and child.pos_ == "DET":
                group.append(child)
            elif (
                child.dep_ == "amod"
                and child.pos_ == "ADJ"
                and abs(child.i - noun.i) <= 2
                and child.lower_ not in SUBJECT_ADJECTIVES
                and not any(t.is_punct for t in doc[min(child.i, noun.i) : max(child.i, noun.i)])
            ):
                group.append(child)
        # Predicate adjective: "la casa es bonita".
        head = noun.head
        if (
            noun.dep_ == "nsubj"
            and head.pos_ == "ADJ"
            and any(c.dep_ == "cop" for c in head.children)
            and not any(c.dep_ == "conj" for c in noun.children)
            and head.lower_ not in SUBJECT_ADJECTIVES
        ):
            group.append(head)
        if len(group) < 2:
            continue
        stressed_a = re.match(r"^h?[aá]", noun.lower_) is not None
        for name in ("Gender", "Number"):
            seen = {}
            for token in group:
                if name == "Gender" and stressed_a and token.lower_ in STRESSED_A_DETERMINERS:
                    continue
                if name == "Number" and token is noun and _number_is_unclear(noun):
                    continue
                value = _noun_features(token)[name] if token is noun else _feature(token, name)
                if value in ("Masc", "Fem", "Sing", "Plur"):
                    seen.setdefault(value, []).append(token.text)
            if len(seen) > 1:
                detail = " vs ".join(f'{"/".join(ws)} ({v})' for v, ws in seen.items())
                what = "gender" if name == "Gender" else "number"
                problems.append(f'"{noun.text}" and its words disagree in {what}: {detail}')
    return problems


def _could_be_finite_form(word: str, lemma: str) -> bool:
    """True if the spaCy rules can turn `word` into the verb `lemma` as a conjugated form."""
    from spacy.tokens import Doc

    lemmatizer = nlp().get_pipe("lemmatizer")
    for morph in (
        "Mood=Ind|Number=Sing|Person=3|Tense=Pres|VerbForm=Fin",
        "Mood=Ind|Number=Sing|Person=1|Tense=Pres|VerbForm=Fin",
        "Mood=Ind|Number=Sing|Person=2|Tense=Pres|VerbForm=Fin",
        "Mood=Ind|Number=Plur|Person=1|Tense=Pres|VerbForm=Fin",
        "Mood=Ind|Number=Plur|Person=3|Tense=Pres|VerbForm=Fin",
        "Mood=Ind|Number=Sing|Person=3|Tense=Past|VerbForm=Fin",
        "Mood=Ind|Number=Sing|Person=3|Tense=Imp|VerbForm=Fin",
        "Mood=Sub|Number=Sing|Person=3|Tense=Pres|VerbForm=Fin",
    ):
        doc = Doc(nlp().vocab, words=[word.lower(), "x"])
        doc[0].pos_ = "VERB"
        doc[0].set_morph(morph)
        doc[0].is_sent_start = False
        if lemma in lemmatizer.rule_lemmatize(doc[0]):
            return True
    return False


def read_sentence(text: str):
    """Reads a sentence with the grammar analyzer. Returns its reading and any doubt for the reviewer.

    A first word always has a capital letter, so the analyzer sometimes takes a verb for a name ("Cierro la puerta")
    and splits the sentence after it. When it splits, the sentence is read again with a small first letter. If it
    still looks split, that is a guess, not a rule: the reviewer decides (Robert, Dec 24, 2026). Two end marks or a
    missing capital are still plain failures (see SENTENCE_SHAPE)."""
    doc = nlp()(text)
    first = WORD_RE.search(text)
    if len(list(doc.sents)) == 1 or not first:
        return doc, []
    at = first.start()
    again = nlp()(text[:at] + text[at].lower() + text[at + 1 :])
    if len(list(again.sents)) == 1:
        return again, []
    return doc, ["may be more than one sentence (the grammar analyzer splits it); the reviewer decides"]


def check_one_sentence(text: str, doc, words: list[dict] | None) -> list[str]:
    """Every sentence has a conjugated verb and has one sentence's capital and end mark."""
    problems = []
    if not SENTENCE_SHAPE.match(text):
        problems.append("does not read as one sentence (capital at the start, one end mark at the end)")
    elif text.endswith("?") and "¿" not in text:
        problems.append("question has no opening ¿")
    elif text.endswith("!") and "¡" not in text:
        problems.append("exclamation has no opening ¡")
    has_verb = any("Fin" in t.morph.get("VerbForm") for t in doc)
    if not has_verb and words:
        # The analyzer sometimes reads a verb as a noun ("Mi abuela cocina mejor que nadie").
        # Second opinion: the set says the word comes from a verb, and the spelling rules agree.
        for w in words:
            lemma = (w.get("lemma") or "").lower()
            word = (w.get("word") or "").lower()
            if (
                VERB_LEMMA.search(lemma)
                and word != lemma
                and is_spelled(lemma)
                and _could_be_finite_form(word, re.sub(r"se$", "", lemma))
            ):
                has_verb = True
                break
    if not has_verb:
        problems.append("has no conjugated verb")
    return problems


def check_length(text: str) -> list[str]:
    n = len(words_of(text))
    if n < MIN_WORDS or n > MAX_WORDS:
        return [f"has {n} words (house rule: {MIN_WORDS} to {MAX_WORDS})"]
    return []


def check_sentence(text: str, words: list[dict] | None = None) -> dict[str, list[str]]:
    doc, doubts = read_sentence(text)
    return {
        "spelling": check_spelling(text),
        "agreement": check_agreement(doc),
        "verb": check_one_sentence(text, doc, words),
        "shape": check_length(text),
        "doubts": doubts,
    }


# ---------------------------------------------------------------- meaning style

_known_groups = None


def known_groups() -> dict[str, str]:
    global _known_groups
    if _known_groups is None:
        _known_groups = {}
        for line in KNOWN_GROUPS.read_text(encoding="utf-8").splitlines():
            if line.strip() and not line.startswith("#"):
                group, meaning = line.split(" = ", 1)
                _known_groups[group.strip().lower()] = meaning.strip()
    return _known_groups


def starts_clause(text: str, listed: list, k: int) -> bool:
    """True when word k comes right after . ! ? ¡ ¿ … (so its capital letter starts a new clause, not a name)."""
    pos = 0
    for j, w in enumerate(listed):
        at = text.find(str(w.get("word", "")), pos)
        if at < 0:
            return False
        if j == k:
            before = text[:at].rstrip()
            return before == "" or before[-1] in ".!?¡¿…:"
        pos = at + len(str(w.get("word", "")))
    return False


def check_meanings(data: dict) -> list[str]:
    """The set names its meaning style, and its meanings follow that style's concrete rules."""
    style = data.get("meaning_style")
    if style not in MEANING_STYLES:
        return [f'meaning_style is {style!r}; it must be one of: {", ".join(sorted(MEANING_STYLES))}']
    problems = []
    for i, s in enumerate(data.get("sentences", []), 1):
        listed = s.get("words") or []
        for k, w in enumerate(listed):
            word = str(w.get("word", ""))
            meaning = str(w.get("meaning", ""))
            outside = re.sub(r"\([^)]*\)", " ", meaning)
            n = max((len(re.findall(r"[A-Za-z']+", alt)) for alt in outside.split("/")), default=0)
            if n > MAX_MEANING_WORDS:
                problems.append(f'sentence {i}: "{word}" = "{meaning}" is longer than {MAX_MEANING_WORDS} words (each alternative)')
            # A name inside a sentence (capital letter, not first) says it is a name.
            if k > 0 and word[:1].isupper() and not starts_clause(s.get("text", ""), listed, k) and "name" not in meaning.lower():
                problems.append(f'sentence {i}: "{word}" looks like a name, but its meaning doesn\'t say "(name)"')
            # Word by word: every word gets a plain meaning, not only a hint in brackets.
            if style == "word-by-word" and meaning.strip() and n == 0 and "name" not in meaning.lower():
                problems.append(f'sentence {i}: "{word}" = "{meaning}" is only a hint in brackets; word by word needs its plain meaning')
        if style == "word-by-word":
            low = [str(w.get("word", "")).lower() for w in listed]
            spans = [(p.get("start"), p.get("end")) for p in s.get("phrases") or []]
            for group, meaning in known_groups().items():
                gw = group.split()
                for a in range(len(low) - len(gw) + 1):
                    if low[a : a + len(gw)] == gw and not any(
                        isinstance(x, int) and isinstance(y, int) and x <= a and a + len(gw) - 1 <= y for x, y in spans
                    ):
                        problems.append(f'sentence {i}: contains the known group "{group}" ({meaning}) but gives it no group meaning')
    return problems


# ---------------------------------------------------------------- set checks


def library_sentences(exclude: pathlib.Path | None) -> dict[str, str]:
    """Normalized sentence -> set id, for every set in the library except `exclude`."""
    found = {}
    if not LIBRARY.exists():
        return found
    for path in sorted(LIBRARY.glob("*.json")):
        if exclude is not None and path.resolve() == exclude.resolve():
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        for s in data.get("sentences", []):
            found[normalize(s["text"])] = data.get("id", path.stem)
    return found


def check_set(data: dict, path: pathlib.Path | None = None, exclude: pathlib.Path | None = None) -> dict[str, list[str]]:
    """`path`: the set's own file. `exclude`: a library copy of the set, so it doesn't count as repeating itself."""
    results: dict[str, list[str]] = {
        "spelling": [], "agreement": [], "verb": [], "shape": [],
        "common": [], "repeats": [], "title": [], "lemmas": [], "phrases": [], "meanings": [],
        # Not failures: sentences the analyzer is unsure about, for the fresh-eyes review to settle.
        "doubts": [],
    }
    sentences = data.get("sentences", [])
    n = len(sentences)
    if n < MIN_SENTENCES or n > MAX_SENTENCES:
        results["shape"].append(f"has {n} sentences (house rule: {MIN_SENTENCES} to {MAX_SENTENCES})")

    for i, s in enumerate(sentences, 1):
        text = s.get("text", "")
        for name, problems in check_sentence(text, s.get("words")).items():
            results[name] += [f"sentence {i} ({text}): {p}" for p in problems]

    # Every word links to a dictionary form that exists.
    for i, s in enumerate(sentences, 1):
        text = s.get("text", "")
        listed = s.get("words")
        if not isinstance(listed, list):
            results["lemmas"].append(f"sentence {i} ({text}): has no word list")
            continue
        actual = [w.lower() for w in words_of(text)]
        given = [str(w.get("word", "")).lower() for w in listed]
        if actual != given:
            results["lemmas"].append(f"sentence {i} ({text}): word list {given} does not match the sentence {actual}")
        for w in listed:
            lemma = str(w.get("lemma", "")).strip()
            if not lemma:
                results["lemmas"].append(f'sentence {i}: "{w.get("word")}" has no dictionary form')
            elif not all(is_spelled(part) for part in lemma.split()):
                results["lemmas"].append(f'sentence {i}: "{w.get("word")}" links to "{lemma}", which is not a real word')
            elif re.search(r"(ar|er|ir|ír)se$", lemma) and is_spelled(lemma[:-2]):
                results["lemmas"].append(
                    f'sentence {i}: "{w.get("word")}" links to "{lemma}"; '
                    f'house rule: a verb\'s dictionary form is the plain verb ("{lemma[:-2]}")'
                )
            if not str(w.get("meaning", "")).strip():
                results["lemmas"].append(f'sentence {i}: "{w.get("word")}" has no English meaning')

    # Every phrase meaning names two or more words that sit together in its sentence, with no overlaps.
    for i, s in enumerate(sentences, 1):
        listed = s.get("words") or []
        taken = set()
        for p in s.get("phrases") or []:
            a, b = p.get("start"), p.get("end")
            where = f'sentence {i}: phrase "{p.get("text")}"'
            if not isinstance(a, int) or not isinstance(b, int) or a < 0 or b >= len(listed) or b - a < 1:
                results["phrases"].append(f"{where} does not point at two or more of the sentence's words")
                continue
            words = " ".join(str(w.get("word", "")) for w in listed[a : b + 1])
            if words.lower() != str(p.get("text", "")).lower():
                results["phrases"].append(f'{where} does not match the words it points at ("{words}")')
            if not str(p.get("meaning", "")).strip():
                results["phrases"].append(f"{where} has no English meaning")
            if taken & set(range(a, b + 1)):
                results["phrases"].append(f"{where} overlaps another phrase")
            taken |= set(range(a, b + 1))

    results["meanings"] += check_meanings(data)

    # At least 90% of the set's distinct words are common.
    common = common_lemmas()
    distinct: dict[str, bool] = {}
    for s in sentences:
        listed = s.get("words") or []
        lemma_of = {str(w.get("word", "")).lower(): str(w.get("lemma", "")).lower() for w in listed}
        for token in nlp()(s.get("text", "")):
            if not WORD_RE.fullmatch(token.text):
                continue
            form = token.lower_
            lemma = lemma_of.get(form) or token.lemma_.lower()
            ok = lemma in common or form in common or token.lemma_.lower() in common
            distinct[lemma] = distinct.get(lemma, False) or ok
    if distinct:
        share = sum(distinct.values()) / len(distinct)
        if share < COMMON_SHARE:
            rare = sorted(w for w, ok in distinct.items() if not ok)
            results["common"].append(
                f"only {share:.0%} of its words are among the 5,000 most common (needs {COMMON_SHARE:.0%}); "
                f"less common: {', '.join(rare)}"
            )

    # No sentence repeats one already in the library (or in this set).
    others = library_sentences(exclude or path)
    seen = set()
    for i, s in enumerate(sentences, 1):
        key = normalize(s.get("text", ""))
        if key in others:
            results["repeats"].append(f'sentence {i} repeats a sentence in set "{others[key]}"')
        if key in seen:
            results["repeats"].append(f"sentence {i} repeats an earlier sentence in this set")
        seen.add(key)

    # Title and description are Spanish.
    title = str(data.get("title", "")).strip()
    description = str(data.get("description", "")).strip()
    title_words = words_of(title)
    if not (MIN_TITLE_WORDS <= len(title_words) <= MAX_TITLE_WORDS):
        results["title"].append(f"title has {len(title_words)} words (house rule: {MIN_TITLE_WORDS} to {MAX_TITLE_WORDS})")
    results["title"] += [f'title word "{w}" is not Spanish' for w in title_words if not is_spelled(w)]
    if "description" in data or path is not None:
        if not description:
            results["title"].append("has no description")
        else:
            results["title"] += [f'description word "{w}" is not Spanish' for w in words_of(description) if not is_spelled(w)]
            if not SENTENCE_SHAPE.match(description):
                results["title"].append("description is not one sentence")
    return results


# ---------------------------------------------------------------- command line


def main(argv: list[str]) -> int:
    as_json = "--json" in argv
    argv = [a for a in argv if a != "--json"]
    if argv and argv[0] == "--batch":
        job = json.loads(pathlib.Path(argv[1]).read_text(encoding="utf-8"))
        out = {"sets": {}, "sentences": []}
        for item in job.get("sets", []):
            # in_library: the set is the library's own copy (it may name that copy's id), so it isn't a repeat of itself.
            path = (LIBRARY / f"{item['data']['id']}.json") if item.get("in_library") else None
            exclude = (LIBRARY / f"{item['library_id']}.json") if item.get("library_id") else None
            out["sets"][item["name"]] = check_set(item["data"], path, exclude)
        out["meanings"] = {st["title"]: check_meanings(st) for st in job.get("meaning_examples", [])}
        for it in job.get("sentences", []):
            out["sentences"].append(check_sentence(it["text"], it.get("words")))
        print(json.dumps(out, ensure_ascii=False))
        return 0
    if argv and argv[0] == "--sentences":
        items = json.loads(pathlib.Path(argv[1]).read_text(encoding="utf-8"))
        out = [{"text": it["text"], "results": check_sentence(it["text"], it.get("words"))} for it in items]
        print(json.dumps(out, ensure_ascii=False, indent=1))
        return 0
    report = {}
    failed = False
    for name in argv:
        path = pathlib.Path(name)
        data = json.loads(path.read_text(encoding="utf-8"))
        sets = data if isinstance(data, list) else [data]
        for k, one in enumerate(sets):
            key = name if len(sets) == 1 else f"{name}#{k + 1}"
            results = check_set(one, path if len(sets) == 1 else None)
            report[key] = results
            failed = failed or any(v for k, v in results.items() if k != "doubts")
    if as_json:
        print(json.dumps(report, ensure_ascii=False, indent=1))
    else:
        for key, results in report.items():
            bad = {k: v for k, v in results.items() if v and k != "doubts"}
            print(f"{'FAIL' if bad else 'PASS'}: {key}")
            for check, problems in bad.items():
                for p in problems:
                    print(f"  [{check}] {p}")
            for p in results["doubts"]:
                print(f"  DOUBT for the reviewer: {p}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
