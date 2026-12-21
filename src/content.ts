// The released Spanish sets, bundled into the app (static JSON made by the content pipeline).
import released from '../content/released.json';

export interface Word {
  word: string;
  lemma: string;
  meaning: string;
}
export interface Sentence {
  text: string;
  words: Word[];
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
