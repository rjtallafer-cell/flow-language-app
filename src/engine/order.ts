// The order sentences come in within one set: shuffled "bags" (each sentence once per bag),
// never the same sentence twice in a row, or first to last when "in order" is on.
export class SentenceOrder {
  private bag: number[] = [];
  private last = -1;

  constructor(
    private readonly count: number,
    private inOrder: boolean,
    private readonly random: () => number = Math.random,
  ) {}

  setInOrder(inOrder: boolean) {
    if (inOrder !== this.inOrder) {
      this.inOrder = inOrder;
      this.bag = [];
    }
  }

  /** Tell the order which sentence is on screen (e.g. after going back). */
  current(i: number) {
    this.last = i;
  }

  next(): number {
    if (this.count <= 1) return (this.last = 0);
    if (this.inOrder) return (this.last = (this.last + 1) % this.count);
    if (!this.bag.length) {
      this.bag = [...Array(this.count).keys()];
      for (let k = this.bag.length - 1; k > 0; k--) {
        const j = Math.floor(this.random() * (k + 1));
        [this.bag[k], this.bag[j]] = [this.bag[j], this.bag[k]];
      }
      if (this.bag[0] === this.last) this.bag.push(this.bag.shift()!);
    }
    let n = this.bag.shift()!;
    if (n === this.last) {
      // Only possible after going back: take another one instead and keep this one for later.
      const alt = this.bag.findIndex((x) => x !== n);
      if (alt >= 0) {
        const m = this.bag.splice(alt, 1)[0];
        this.bag.unshift(n);
        n = m;
      } else {
        n = (n + 1 + Math.floor(this.random() * (this.count - 1))) % this.count;
      }
    }
    return (this.last = n);
  }
}
