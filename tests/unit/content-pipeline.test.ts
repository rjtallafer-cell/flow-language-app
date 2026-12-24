import { beforeAll, describe, expect, test } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("Content pipeline").
// Every check is tested both ways: the library's sets pass it, and a bad example fails it.

type Word = { word: string; lemma: string; meaning: string };
type Phrase = { start: number; end: number; text: string; meaning: string };
type Sentence = { text: string; words?: Word[]; phrases?: Phrase[] };
type SetData = { id: string; language: string; title: string; description?: string; meaning_style?: string; sentences: Sentence[] };
type CheckName = 'spelling' | 'agreement' | 'verb' | 'shape' | 'common' | 'repeats' | 'title' | 'lemmas' | 'phrases' | 'meanings' | 'doubts';
type Results = Record<CheckName, string[]>;

const python = process.env.FLOW_PYTHON ?? (existsSync('.venv/bin/python') ? '.venv/bin/python' : 'python3');
const library: SetData[] = readdirSync('content/sets')
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(readFileSync(join('content/sets', f), 'utf8')));
const prototype: SetData[] = JSON.parse(readFileSync('pipeline/fixtures/prototype-sets.json', 'utf8')).sets;
// Flow 2.2's short stories with their meanings exactly as Robert likes them: the word-by-word example (docs/reference/short-stories.md).
const shortStories: { title: string; meaning_style: string; sentences: Sentence[] }[] = JSON.parse(
  readFileSync('pipeline/fixtures/short-stories-meanings.json', 'utf8'),
).stories;
const planted: (Sentence & { kind: string; catch: CheckName })[] = JSON.parse(
  readFileSync('pipeline/fixtures/planted-bad-sentences.json', 'utf8'),
);

// Correct sentences whose first word the grammar analyzer takes for a name, one it still splits on a second reading,
// and real double sentences starting with the same words.
const misread = ['Cierro los ojos porque tengo un poco de miedo.', 'Cierro la puerta cuando llego a casa.', 'Muevo los platos porque hace mucho calor.'];
const doubtful = 'Limpio los platos cuando llego a casa.';
const reallyTwo = ['Cierro la puerta. Mi hermano duerme.', 'Limpio los platos. Mi padre lee el periódico.', '¡Cierro la puerta! Hace mucho frío.'];

const words = (text: string, lemmas: Record<string, string> = {}): Word[] =>
  (text.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g) ?? []).map((w) => ({
    word: w,
    lemma: lemmas[w.toLowerCase()] ?? w.toLowerCase(),
    meaning: 'x',
  }));
const base = library[0];
const variant = (id: string, change: Partial<SetData>): SetData => ({ ...structuredClone(base), id, ...change });

// Bad examples, one or more per check.
const bad: Record<string, SetData> = {
  misspelled: variant('bad-spelling', {
    sentences: [...base.sentences.slice(1), { text: 'Mi hermano trabaja en un ospital grande.', words: words('Mi hermano trabaja en un ospital grande.') }],
  }),
  wrongGender: variant('bad-gender', {
    sentences: [...base.sentences.slice(1), { text: 'Abro el ventana para mirar la calle.', words: words('Abro el ventana para mirar la calle.', { abro: 'abrir' }) }],
  }),
  noVerb: variant('bad-verb', {
    sentences: [...base.sentences.slice(1), { text: 'Una casa grande con un jardín muy bonito.', words: words('Una casa grande con un jardín muy bonito.', { una: 'un' }) }],
  }),
  twoSentences: variant('bad-two', {
    sentences: [...base.sentences.slice(1), { text: 'Llego a casa. Mi perro me espera en la puerta.', words: words('Llego a casa. Mi perro me espera en la puerta.', { llego: 'llegar', espera: 'esperar' }) }],
  }),
  tooFew: variant('bad-few', { sentences: base.sentences.slice(0, 5) }),
  tooMany: variant('bad-many', { sentences: [...base.sentences, ...prototype[0].sentences.slice(0, 2)] }),
  tooLong: variant('bad-long', {
    sentences: [
      ...base.sentences.slice(1),
      {
        text: 'Mi madre siempre dice que tenemos que comer muchas verduras y frutas para estar fuertes y sanos todo el año.',
        words: words('Mi madre siempre dice que tenemos que comer muchas verduras y frutas para estar fuertes y sanos todo el año.'),
      },
    ],
  }),
  rareWords: variant('bad-rare', {
    sentences: [
      'El alguacil escudriña la alacena polvorienta.',
      'La marquesa atisba un ánfora resquebrajada.',
      'Un escribano taciturno pergeña epístolas.',
      'El boticario macera azafrán con almizcle.',
      'La doncella zurce un tapiz deshilachado.',
      'Un juglar entona endechas lastimeras.',
    ].map((text) => ({ text, words: words(text) })),
  }),
  repeated: variant('bad-repeat', {
    sentences: [...prototype[0].sentences.slice(0, 5), structuredClone(base.sentences[0])],
  }),
  englishTitle: variant('bad-title', { title: 'Rainy day at home' }),
  englishDescription: variant('bad-description', { description: 'Someone stays home while it rains.' }),
  noDescription: variant('bad-no-description', { description: '' }),
  missingLemma: variant('bad-lemma-missing', {
    sentences: base.sentences.map((s, i) => (i === 0 ? { ...s, words: s.words!.map((w, k) => (k === 0 ? { ...w, lemma: '' } : w)) } : s)),
  }),
  fakeLemma: variant('bad-lemma-fake', {
    sentences: base.sentences.map((s, i) => (i === 0 ? { ...s, words: s.words!.map((w, k) => (k === 0 ? { ...w, lemma: 'xyzzar' } : w)) } : s)),
  }),
  reflexiveLemma: variant('bad-lemma-reflexive', {
    sentences: base.sentences.map((s, i) =>
      i === 0 ? { ...s, words: s.words!.map((w, k) => (k === 0 ? { ...w, lemma: 'quedarse' } : w)) } : s,
    ),
  }),
  wordListMismatch: variant('bad-word-list', {
    sentences: base.sentences.map((s, i) => (i === 0 ? { ...s, words: s.words!.slice(1) } : s)),
  }),
  phrasePastTheEnd: variant('bad-phrase-end', {
    sentences: base.sentences.map((s, i) => (i === 0 ? { ...s, phrases: [{ start: s.words!.length - 1, end: s.words!.length, text: 'casa x', meaning: 'x' }] } : s)),
  }),
  phraseOneWord: variant('bad-phrase-one', {
    sentences: base.sentences.map((s, i) => (i === 0 ? { ...s, phrases: [{ start: 0, end: 0, text: s.words![0].word, meaning: 'x' }] } : s)),
  }),
  phraseWrongWords: variant('bad-phrase-words', {
    sentences: base.sentences.map((s, i) => (i === 0 ? { ...s, phrases: [{ start: 0, end: 1, text: 'sin parar', meaning: 'nonstop' }] } : s)),
  }),
  phraseNoMeaning: variant('bad-phrase-meaning', {
    sentences: base.sentences.map((s, i) => (i === 0 ? { ...s, phrases: [{ start: 0, end: 1, text: `${s.words![0].word} ${s.words![1].word}`, meaning: ' ' }] } : s)),
  }),
  phraseOverlap: variant('bad-phrase-overlap', {
    sentences: base.sentences.map((s, i) =>
      i === 0
        ? {
            ...s,
            phrases: [
              { start: 0, end: 1, text: `${s.words![0].word} ${s.words![1].word}`, meaning: 'x' },
              { start: 1, end: 2, text: `${s.words![1].word} ${s.words![2].word}`, meaning: 'y' },
            ],
          }
        : s,
    ),
  }),
};

// Not a bad example: a library set with one doubtful sentence swapped in, checked as a copy of that set.
const oneDoubt = variant('one-doubt', {
  sentences: [
    ...base.sentences.slice(1),
    { text: doubtful, words: words(doubtful, { limpio: 'limpiar', llego: 'llegar', los: 'el', platos: 'plato' }) },
  ],
});

// Meaning style: one bad example per rule, on an in-sentence set (base) and on a word-by-word one.
const wordByWord = library.find((l) => l.meaning_style === 'word-by-word')!;
const withWord = (set: SetData, id: string, k: number, change: Partial<Word>): SetData => {
  const copy = { ...structuredClone(set), id };
  copy.sentences[0].words![k] = { ...copy.sentences[0].words![k], ...change };
  return copy;
};
Object.assign(bad, {
  noStyle: variant('bad-no-style', { meaning_style: undefined }),
  otherStyle: variant('bad-other-style', { meaning_style: 'loose' }),
  longMeaning: withWord(base, 'bad-long-meaning', 1, { meaning: 'the thing that you sit on at dinner' }),
  unmarkedName: withWord(base, 'bad-unmarked-name', 1, { word: 'Marta', meaning: 'Marta' }),
  hintOnlyWordByWord: withWord(wordByWord, 'bad-hint-only', 0, { meaning: '(marks people)' }),
  missedGroup: { ...structuredClone(wordByWord), id: 'bad-missed-group', sentences: [
    ...wordByWord.sentences.slice(1),
    { text: 'Otra vez llueve en la ciudad.', words: words('Otra vez llueve en la ciudad.', { llueve: 'llover' }) },
  ] },
});

// The Flow 2.2 sample sets are also in the library (imported Dec 24, 2026): each is checked as that library copy.
const libraryCopy = (p: SetData) => library.find((l) => l.sentences[0].text === p.sentences[0].text)?.id;

let sets: Record<string, Results> = {};
let sentences: Results[] = [];
let openings: Results[] = [];
let meaningExamples: Record<string, string[]> = {};

beforeAll(() => {
  const dir = mkdtempSync(join(tmpdir(), 'flow-checks-'));
  const job = {
    sets: [
      ...library.map((data) => ({ name: `library:${data.id}`, data, in_library: true })),
      ...prototype.map((data) => ({ name: `prototype:${data.id}`, data, library_id: libraryCopy(data) })),
      { name: 'oneDoubt', data: oneDoubt, library_id: base.id },
      ...Object.entries(bad).map(([name, data]) => ({ name: `bad:${name}`, data })),
    ],
    sentences: [
      ...planted.map(({ text, words }) => ({ text, words })),
      ...[...misread, doubtful, ...reallyTwo].map((text) => ({ text, words: words(text, { cierro: 'cerrar', muevo: 'mover', limpio: 'limpiar' }) })),
    ],
    meaning_examples: shortStories,
  };
  writeFileSync(join(dir, 'job.json'), JSON.stringify(job));
  const run = spawnSync(python, ['pipeline/check.py', '--batch', join(dir, 'job.json')], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.status !== 0) throw new Error(`content checks did not run:\n${run.stderr}`);
  const out = JSON.parse(run.stdout);
  sets = out.sets;
  sentences = out.sentences.slice(0, planted.length);
  openings = out.sentences.slice(planted.length);
  meaningExamples = out.meanings;
}, 180_000);

const libraryPasses = (check: CheckName) => {
  expect(library.length).toBeGreaterThanOrEqual(3);
  for (const s of library) expect(sets[`library:${s.id}`][check], `${s.id} ${check}`).toEqual([]);
};
const caught = (name: keyof typeof bad, check: CheckName) =>
  expect(sets[`bad:${name}`][check].length, `${name} should fail ${check}`).toBeGreaterThan(0);

describe('Content pipeline', () => {
  test('When a set is checked, then every word is a real, correctly spelled Spanish word', () => {
    libraryPasses('spelling');
    caught('misspelled', 'spelling');
  });

  test('When a set is checked, then articles, nouns and adjectives agree in gender and number', () => {
    libraryPasses('agreement');
    caught('wrongGender', 'agreement');
  });

  test('When a set is checked, then every sentence has a conjugated verb and reads as one sentence', () => {
    libraryPasses('verb');
    caught('noVerb', 'verb');
    caught('twoSentences', 'verb');
  });

  test('When the grammar analyzer splits a correct sentence because it takes the first word for a name (like “Cierro la puerta”), then it reads the sentence again with a small first letter, and the sentence passes', () => {
    misread.forEach((text, i) => {
      for (const [check, problems] of Object.entries(openings[i])) expect(problems, `${text} ${check}`).toEqual([]);
    });
  });

  test('When a sentence still looks split after the second reading, then it is marked doubtful for the reviewer and doesn’t fail the set, while two sentences with their own end marks still fail', () => {
    const r = openings[misread.length];
    expect(r.doubts.length).toBe(1);
    expect(r.verb).toEqual([]);
    // In a whole set: one doubt, nothing failed.
    const { doubts, ...failures } = sets.oneDoubt;
    expect(doubts.length).toBe(1);
    expect(doubts[0]).toContain(doubtful);
    for (const [check, problems] of Object.entries(failures)) expect(problems, check).toEqual([]);
    reallyTwo.forEach((text, i) => expect(openings[misread.length + 1 + i].verb.length, text).toBeGreaterThan(0));
    // The library has no sentence still in doubt.
    libraryPasses('doubts');
  });

  test('When a set is checked, then sentence count and lengths are within the house rules', () => {
    libraryPasses('shape');
    for (const s of library) {
      expect(s.sentences.length).toBeGreaterThanOrEqual(6);
      expect(s.sentences.length).toBeLessThanOrEqual(8);
    }
    caught('tooFew', 'shape');
    caught('tooMany', 'shape');
    caught('tooLong', 'shape');
  });

  test('When a set is checked, then at least 90% of its words are among the 5,000 most common Spanish words', () => {
    const list = readFileSync('pipeline/data/common-lemmas-es.txt', 'utf8')
      .split('\n')
      .filter((l) => l && !l.startsWith('#'));
    expect(list.length).toBe(5000);
    libraryPasses('common');
    caught('rareWords', 'common');
  });

  test('When a set is checked, then no sentence repeats one already in the library', () => {
    libraryPasses('repeats');
    caught('repeated', 'repeats');
  });

  test('When a set is checked, then its title and description are Spanish', () => {
    libraryPasses('title');
    for (const s of library) expect(s.description?.length ?? 0).toBeGreaterThan(0);
    caught('englishTitle', 'title');
    caught('englishDescription', 'title');
    caught('noDescription', 'title');
  });

  test('When a set is checked, then every word links to a dictionary form that exists', () => {
    libraryPasses('lemmas');
    for (const s of library)
      for (const sentence of s.sentences)
        for (const w of sentence.words!) {
          expect(w.lemma.trim().length).toBeGreaterThan(0);
          expect(w.meaning.trim().length).toBeGreaterThan(0);
        }
    caught('missingLemma', 'lemmas');
    caught('fakeLemma', 'lemmas');
    caught('reflexiveLemma', 'lemmas');
    caught('wordListMismatch', 'lemmas');
  });

  test('When a set is checked, then every phrase meaning names two or more words that sit together in its sentence, with no overlaps (as in Flow 2.2)', () => {
    libraryPasses('phrases');
    // The library really has phrase meanings, and each one names the words it points at.
    let n = 0;
    for (const s of library)
      for (const sentence of s.sentences)
        for (const p of sentence.phrases ?? []) {
          n++;
          expect(sentence.words!.slice(p.start, p.end + 1).map((w) => w.word).join(' ')).toBe(p.text);
          expect(p.meaning.trim().length).toBeGreaterThan(0);
        }
    expect(n).toBeGreaterThan(20);
    caught('phrasePastTheEnd', 'phrases');
    caught('phraseOneWord', 'phrases');
    caught('phraseWrongWords', 'phrases');
    caught('phraseNoMeaning', 'phrases');
    caught('phraseOverlap', 'phrases');
  });

  test('When a set is checked, then it names one of the two meaning styles (in-sentence or word-by-word) and its meanings follow that style: each meaning four words or fewer, names marked “(name)”, and in a word-by-word set a plain meaning for every word and a group meaning wherever a known group appears', () => {
    libraryPasses('meanings');
    // Both styles are in use in the library.
    expect(new Set(library.map((l) => l.meaning_style))).toEqual(new Set(['in-sentence', 'word-by-word']));
    caught('noStyle', 'meanings');
    caught('otherStyle', 'meanings');
    caught('longMeaning', 'meanings');
    caught('unmarkedName', 'meanings');
    caught('hintOnlyWordByWord', 'meanings');
    caught('missedGroup', 'meanings');
    expect(sets['bad:missedGroup'].meanings.join(' ')).toContain('otra vez');
    // A bracket hint alone is fine in an in-sentence set ("a" = "(marks people)").
    expect(library.find((l) => l.id === 'es-0001')!.sentences.some((s) => s.words!.some((w) => w.meaning === '(marks people)'))).toBe(true);
  });

  test('When the meaning checks run on the short stories Robert picked as the word-by-word example, then their meanings all pass', () => {
    expect(shortStories.length).toBe(5);
    expect(Object.keys(meaningExamples).sort()).toEqual(shortStories.map((s) => s.title).sort());
    for (const s of shortStories) expect(meaningExamples[s.title], s.title).toEqual([]);
    // The example really is word by word: plain word meanings, with groups carrying the sense.
    const otraVez = shortStories[0].sentences[0];
    expect(otraVez.words!.map((w) => w.meaning)).toEqual(['another', 'time', 'you']);
    expect(otraVez.phrases).toEqual([{ start: 0, end: 1, text: 'Otra vez', meaning: 'again' }]);
  });

  test('When the checks run on planted bad sentences (misspellings, wrong gender, English words, no verb, too long), then every one is caught', () => {
    const kinds = new Set(planted.map((p) => p.kind));
    for (const kind of ['misspelling', 'wrong gender', 'English word', 'no verb', 'too long']) expect(kinds).toContain(kind);
    planted.forEach((p, i) => {
      expect(sentences[i][p.catch].length, `missed (${p.kind}): ${p.text}`).toBeGreaterThan(0);
    });
  });

  test("When the checks run on the prototype's sample sets, then all of them pass", () => {
    expect(prototype.length).toBe(6);
    for (const s of prototype) {
      const r = sets[`prototype:${s.id}`];
      for (const [check, problems] of Object.entries(r)) expect(problems, `${s.title}: ${check}`).toEqual([]);
    }
  });

  test('When new sets are added, then words you already marked known stay known, and released sets never change unless you ask', () => {
    const released: Record<string, string> = JSON.parse(readFileSync('content/released.json', 'utf8'));
    expect(Object.keys(released).length).toBeGreaterThanOrEqual(3);
    const libraryLemmas = new Set(library.flatMap((s) => s.sentences.flatMap((x) => x.words!.map((w) => w.lemma))));
    for (const [id, hash] of Object.entries(released)) {
      const path = `content/sets/${id}.json`;
      expect(existsSync(path), `released set ${id} is still in the library`).toBe(true);
      expect(createHash('sha256').update(readFileSync(path)).digest('hex'), `released set ${id} is unchanged`).toBe(hash);
      // Known words are kept per dictionary form, so every dictionary form a released set used is still there.
      const set: SetData = JSON.parse(readFileSync(path, 'utf8'));
      for (const s of set.sentences) for (const w of s.words!) expect(libraryLemmas.has(w.lemma)).toBe(true);
    }
    // Every set in the library has been through release, so nothing slips in unrecorded.
    for (const s of library) expect(Object.keys(released)).toContain(s.id);
  });
});
