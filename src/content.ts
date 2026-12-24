// The released Spanish sets, bundled into the app (static JSON made by the content pipeline).
import released from '../content/released.json';

export interface Word {
  word: string;
  lemma: string;
  meaning: string;
}
/** A group of words with one meaning, like “a lo mejor” = “maybe” (as in Flow 2.2): words start to end, counted from 0. */
export interface PhraseMeaning {
  start: number;
  end: number;
  text: string;
  meaning: string;
}
export interface Sentence {
  text: string;
  words: Word[];
  phrases?: PhraseMeaning[];
}
export interface FlowSet {
  id: string;
  language: string;
  title: string;
  description: string;
  sentences: Sentence[];
}

const files = import.meta.glob<FlowSet>('../content/sets/*.json', { eager: true, import: 'default' });

export const SETS: FlowSet[] = Object.values(files)
  .filter((s) => Object.prototype.hasOwnProperty.call(released, s.id))
  .sort((a, b) => a.id.localeCompare(b.id));
