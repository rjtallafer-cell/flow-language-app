import { expect, test, type Page } from '@playwright/test';
import { ALL_LEMMAS, SETS, cardSentence, closeSheet, fakeVoice, holdTime, openApp, openSettings, readTable, seedKnown, speechLog, startCard } from './helpers';

// Each test's name is its check sentence from docs/check-and-proof-plan.md. "In order" is one switch for the whole
// app (Robert, Dec 23, 2026): reading, listening, reading aloud, the feed and the start screen all follow it.

/** Turn “Sentences in order” on in settings, as a person would, and let the app start fresh with it. */
async function inOrderOn(page: Page) {
  await openSettings(page);
  await page.getByLabel('Sentences in order').check();
  await closeSheet(page);
  await page.clock.runFor(300);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
}

const next = (set: { sentences: unknown[] }, n: number) => (n + 1) % set.sentences.length;

test.describe('Sentences in order', () => {
  test('When you look for “in order” in settings, then there is one switch for the whole app, not one for each mode', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    const dlg = page.getByRole('dialog', { name: 'Settings and stats' });
    // Exactly one switch anywhere in settings mentions order, and it sits under Sets, not under a mode.
    const switches = dlg.getByRole('checkbox');
    const names: string[] = [];
    for (const c of await switches.all()) names.push((await c.evaluate((e) => e.closest('label')?.textContent ?? '')).trim());
    expect(names.filter((n) => /order/i.test(n))).toEqual(['Sentences in order']);
    const sets = dlg.locator('.grp').filter({ has: page.locator('h3', { hasText: 'Sets' }) });
    await expect(sets.getByLabel('Sentences in order')).toBeVisible();
    for (const mode of ['Reading', 'Reading aloud'])
      await expect(dlg.locator('.grp').filter({ has: page.locator('h3', { hasText: new RegExp(`^${mode}$`) }) }).getByText(/order/i)).toHaveCount(0);
    await expect(sets).toContainText('whether you are reading, listening or reading aloud');
  });

  test('When “in order” is on, then sentences play first to last in listening too', async ({ page }) => {
    await fakeVoice(page);
    await openApp(page);
    await inOrderOn(page);
    await startCard(page);
    const { set, n } = await cardSentence(page);
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await page.clock.runFor(1500);
    // Let it play by itself and listen: each spoken sentence is the next one in written order.
    for (let t = 0; t < 120 && (await speechLog(page)).filter((e) => e.type === 'speak').length < 6; t++) await page.clock.fastForward(1000);
    const said = (await speechLog(page)).filter((e) => e.type === 'speak').map((e) => e.text);
    expect(said.length).toBeGreaterThanOrEqual(6);
    let k = n;
    expect(said[0]).toBe(set.sentences[k].text);
    for (const text of said.slice(1)) {
      k = next(set, k);
      expect(text).toBe(set.sentences[k].text);
    }
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-sound', 'true');
  });

  test('When “in order” is on, then sets in the feed and behind the Start button play first to last too', async ({ page }) => {
    await openApp(page);
    await inOrderOn(page);
    const home = page.getByTestId('home');
    // Behind Start: each change is the next sentence in written order.
    await home.evaluate((f) => f.scrollTo(0, f.clientHeight * 0.15));
    await page.clock.runFor(300);
    await expect(home).toHaveAttribute('data-alive', 'true');
    const pv = SETS[(await page.getByTestId('preview').getAttribute('data-set'))!];
    const texts = pv.sentences.map((s) => s.text);
    let at = texts.indexOf((await page.getByTestId('preview-sentence').textContent())!);
    expect(at).toBeGreaterThanOrEqual(0);
    for (let k = 0; k < 4; k++) {
      const before = texts[at];
      for (let t = 0; t < 30 && (await page.getByTestId('preview-sentence').textContent()) === before; t++) await page.clock.fastForward(500);
      at = next(pv, at);
      await expect(page.getByTestId('preview-sentence')).toHaveText(texts[at]);
    }
    // The feed: every set starts at its first sentence and moves on in written order.
    await home.evaluate((f) => f.scrollTo(0, (f.querySelector('[data-testid=start-screen]') as HTMLElement).offsetHeight));
    await page.clock.runFor(300);
    const feedPages = page.getByTestId('feed-page');
    for (let k = 0; k < (await feedPages.count()); k++) await expect(feedPages.nth(k)).toHaveAttribute('data-sentence', '0');
    const p = feedPages.first();
    const set = SETS[(await p.getAttribute('data-set'))!];
    let n = 0;
    for (let k = 0; k < 4; k++) {
      for (let t = 0; t < 30 && Number(await p.getAttribute('data-sentence')) === n; t++) await page.clock.fastForward(500);
      n = next(set, n);
      await expect(p).toHaveAttribute('data-sentence', String(n));
    }
  });

  test('When “in order” is on, then sentences run first to last in read-aloud too (in the app)', async ({ page }) => {
    // Supporting test for the read-aloud check (its exact sentence is a unit test): the app hands the switch to read-aloud.
    await openApp(page);
    await seedKnown(page, ALL_LEMMAS);
    await inOrderOn(page);
    await startCard(page);
    await holdTime(page);
    const view = page.getByTestId('card-view');
    await page.getByRole('button', { name: 'Read this set aloud' }).click();
    const { set } = await cardSentence(page);
    const seen: number[] = [];
    for (let t = 0; t < 200_000 && seen.length < 4; t += 100) {
      await page.clock.runFor(100);
      const n = Number(await view.getAttribute('data-sentence'));
      if ((await view.getAttribute('data-aloud')) === 'run' && seen[seen.length - 1] !== n) seen.push(n);
    }
    expect(seen.length).toBe(4);
    for (let k = 1; k < seen.length; k++) expect(seen[k]).toBe(next(set, seen[k - 1]));
  });
});

test.describe('Data safety: upgrade from the Dec 24 version', () => {
  test('When the app updates, then your known words, history and settings survive', async ({ page }) => {
    // Saved data exactly as the Dec 24 version (stored data version 3) wrote it, with read aloud's own in-order
    // switch on. That switch folds into the one app-wide switch, so it stays on.
    await page.goto('/');
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const del = indexedDB.deleteDatabase('flow');
        del.onsuccess = () => resolve();
        del.onerror = () => reject(del.error);
      });
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('flow', 30); // Dexie stores its version 3 as 30
        req.onupgradeneeded = () => {
          const db = req.result;
          db.createObjectStore('settings', { keyPath: 'key' });
          db.createObjectStore('known', { keyPath: 'id' }).createIndex('language', 'language');
          db.createObjectStore('met', { keyPath: 'id' });
          db.createObjectStore('visits', { keyPath: 'setId' }).createIndex('at', 'at');
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['settings', 'known', 'met', 'visits'], 'readwrite');
          const st = tx.objectStore('settings');
          for (const [key, value] of [
            ['pace', 1.1],
            ['inOrder', false],
            ['aloudInOrder', true],
            ['aloudHeadStart', true],
            ['aloudAt', 80],
            ['pick', 'rand'],
          ] as const)
            st.put({ key, value });
          tx.objectStore('known').put({ id: 'es:casa', language: 'es', lemma: 'casa', at: 1 });
          tx.objectStore('met').put({ id: 'es:casa', count: 4 });
          tx.objectStore('visits').put({ setId: 'es-0003', sentence: 2, at: 5 });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    });
    await page.reload();
    // The set you were last on still waits behind Start, at the sentence you left.
    await expect(page.getByTestId('preview')).toHaveAttribute('data-set', 'es-0003');
    await expect(page.getByTestId('preview-sentence')).toHaveText(SETS['es-0003'].sentences[2].text);
    await openSettings(page);
    await expect(page.getByLabel('Sentences in order')).toBeChecked();
    await expect(page.getByLabel('Pace')).toHaveValue('1.1');
    await expect(page.getByLabel('Head start')).toBeChecked();
    await expect(page.getByLabel('Offer it once')).toHaveValue('80');
    await expect(page.getByRole('radio', { name: 'Random' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('known-count')).toHaveText('1 words marked known.');
    await closeSheet(page);
    // Words met and recent sets are still there (the start screen may have added to them since).
    const met = await readTable<{ id: string; count: number }>(page, 'met');
    expect(met.find((r) => r.id === 'es:casa')!.count).toBeGreaterThanOrEqual(4);
    const visits = await readTable<{ setId: string; sentence: number }>(page, 'visits');
    expect(visits.find((v) => v.setId === 'es-0003')).toBeTruthy();
    expect(await readTable<{ key: string }>(page, 'settings').then((rows) => rows.map((r) => r.key))).not.toContain('aloudInOrder');
    // Turning the one switch off sticks, and the old switch doesn't bring it back.
    await openSettings(page);
    await page.getByLabel('Sentences in order').uncheck();
    await page.waitForTimeout(300);
    await page.reload();
    await openSettings(page);
    await expect(page.getByLabel('Sentences in order')).not.toBeChecked();
  });
});
