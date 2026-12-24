// Speaking with the phone's own Spanish voice (Flow 2.2 start, until recorded audio replaces it).
// Each word lights as it is said: from the voice's word boundaries when it reports them, otherwise
// estimated from syllables, as in Flow 2.2.

let spId = 0;
let timer: ReturnType<typeof setInterval> | ReturnType<typeof setTimeout> | undefined;

function voice() {
  try {
    return speechSynthesis.getVoices().find((v) => /^es/i.test(v.lang)) ?? null;
  } catch {
    return null;
  }
}

/** Stop anything being said. */
export function hush() {
  spId++;
  clearInterval(timer as ReturnType<typeof setInterval>);
  clearTimeout(timer as ReturnType<typeof setTimeout>);
  try {
    speechSynthesis.cancel();
  } catch {
    /* no speech on this device */
  }
}

export interface SpeakOptions {
  rate?: number;
  /** Called with the index of the word being said (-1 when done). */
  onWord?: (k: number) => void;
}

export function speak(text: string, { rate = 0.92, onWord }: SpeakOptions = {}) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    hush();
    const id = spId;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'es-ES';
    u.rate = rate;
    const v = voice();
    if (v) u.voice = v;
    if (onWord) {
      const offs: number[] = [];
      const syl: number[] = [];
      text.replace(/\p{L}+/gu, (m, o: number) => {
        offs.push(o);
        syl.push(Math.max(1, (m.match(/[aeiouáéíóúü]+/giu) ?? []).length));
        return m;
      });
      let lastBoundary = 0;
      let at = -1;
      const per = 230 / rate;
      const setK = (k: number) => {
        if (id !== spId || k <= at) return;
        at = k;
        onWord(k);
      };
      const done = () => id === spId && onWord(-1);
      u.onstart = () => {
        if (id !== spId) return;
        const t0 = performance.now();
        clearInterval(timer as ReturnType<typeof setInterval>);
        timer = setInterval(() => {
          if (id !== spId || performance.now() - lastBoundary < 700) return;
          let acc = 0;
          let k = 0;
          const el = performance.now() - t0;
          for (; k < syl.length - 1; k++) {
            acc += syl[k] * per;
            if (acc > el) break;
          }
          setK(k);
        }, 60);
      };
      u.onboundary = (e) => {
        if (e.name && e.name !== 'word') return;
        lastBoundary = performance.now();
        let k = 0;
        while (k < offs.length - 1 && offs[k + 1] <= e.charIndex) k++;
        setK(k);
      };
      u.onerror = () => {
        if (id !== spId) return;
        clearInterval(timer as ReturnType<typeof setInterval>);
        done();
      };
      u.onend = () => {
        if (id !== spId) return;
        clearInterval(timer as ReturnType<typeof setInterval>);
        const end = syl.length - 1;
        if (at >= end) return void setTimeout(done, 300);
        let k = at;
        const step = () => {
          if (id !== spId) return;
          k++;
          setK(k);
          timer = k < end ? setTimeout(step, Math.min(260, syl[k] * per * 0.6)) : setTimeout(done, 400);
        };
        step();
      };
    }
    speechSynthesis.speak(u);
  } catch {
    /* no speech on this device */
  }
}
