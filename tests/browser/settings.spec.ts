import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SET_LIST, closeSheet, fakeVoice, openApp, openSettings, readTable, seedKnown, speechLog } from './helpers';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("Settings, stats, offline and data safety").

const STARTER = readFileSync('pipeline/data/common-lemmas-es.txt', 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'))
  .slice(0, 150);

const lemmasOf = (set: (typeof SET_LIST)[number]) => [...new Set(set.sentences.flatMap((x) => x.words.map((w) => w.lemma)))];

async function openStats(page: Page) {
  await openSettings(page);
  await page.getByRole('tab', { name: 'Stats' }).click();
  await expect(page.getByTestId('stats')).toBeVisible();
}

test.describe('Settings and stats', () => {
  test('When you open settings, then it has two tabs, Settings and Stats; Settings shows: Sound (on or off, switched on the card), How sets are picked (Nearby or Random), Sentences in order, Known words (count, Add common words, Clear all), Reading (language, voice, pace), Reading aloud (offer at a percent known, Head start), and How it works (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await expect(page.getByRole('tab')).toHaveText(['Settings', 'Stats']);
    await expect(page.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');
    const dlg = page.getByRole('dialog', { name: 'Settings and stats' });
    const groups = await dlg.locator('.grp h3').allTextContents();
    expect(groups).toEqual(['Sets', 'Known words', 'Reading', 'Changing sentences', 'Reading aloud', 'How it works']);
    await expect(page.getByTestId('sound-line')).toHaveText('Off · switch it on the card');
    await expect(page.getByRole('radio', { name: 'Nearby' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Random' })).toBeVisible();
    await expect(page.getByTestId('known-count')).toHaveText('0 words marked known.');
    await expect(dlg.getByRole('button', { name: 'Add common words' })).toBeVisible();
    await expect(dlg.getByRole('button', { name: 'Clear all' })).toBeVisible();
    await expect(dlg.getByText('Language', { exact: true })).toBeVisible();
    await expect(dlg.getByText('Spanish', { exact: true })).toBeVisible();
    await expect(dlg.getByText("Your device's Spanish voice", { exact: true })).toBeVisible();
    await expect(page.getByLabel('Pace')).toBeVisible();
    await expect(page.getByLabel('Offer it once')).toHaveValue('90');
    await expect(page.getByLabel('Offer it once')).toHaveAttribute('min', '60');
    await expect(page.getByLabel('Offer it once')).toHaveAttribute('max', '100');
    await expect(page.getByLabel('Offer it once')).toHaveAttribute('step', '5');
    await expect(page.getByLabel('Sentences in order')).not.toBeChecked();
    await expect(dlg.locator('.grp').filter({ has: page.locator('h3', { hasText: 'Sets' }) }).getByLabel('Sentences in order')).toBeVisible();
    await expect(page.getByLabel('Head start')).not.toBeChecked();
    await expect(page.getByTestId('how-it-works')).toContainText('The speaker on the card turns sound on');
    // With sound on (switched on the card), the line says so.
    await closeSheet(page);
    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Back to the start screen' }).click();
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await openSettings(page);
    await expect(page.getByTestId('sound-line')).toHaveText('On · switch it on the card');
  });

  test('When you add common words as known, then a confirmation step appears first', async ({ page }) => {
    await openApp(page);
    await openSettings(page);
    await page.getByRole('button', { name: 'Add common words' }).click();
    const ask = page.getByRole('alertdialog');
    await expect(ask).toContainText(`Mark ${STARTER.length} common words as known?`);
    expect(await readTable(page, 'known')).toEqual([]);
    // Cancel: nothing added.
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('known-count')).toHaveText('0 words marked known.');
    // Add them.
    await page.getByRole('button', { name: 'Add common words' }).click();
    await page.getByRole('button', { name: 'Add them' }).click();
    await expect(page.getByTestId('known-count')).toHaveText(`${STARTER.length} words marked known.`);
    await expect.poll(async () => (await readTable<{ id: string }>(page, 'known')).map((r) => r.id).sort()).toEqual(STARTER.map((l) => `es:${l}`).sort());
    // Again: all already known.
    await page.getByRole('button', { name: 'Add common words' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('All the common words are already marked known.');
  });

  test('When you clear all known words, then it asks first and says it can’t be undone (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await seedKnown(page, ['casa', 'hoy', 'llover']);
    await openSettings(page);
    await expect(page.getByTestId('known-count')).toHaveText('3 words marked known.');
    await page.getByRole('button', { name: 'Clear all' }).click();
    const ask = page.getByRole('alertdialog');
    await expect(ask).toContainText("Clear all 3 known words? This can't be undone.");
    expect((await readTable(page, 'known')).length).toBe(3);
    await ask.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByTestId('known-count')).toHaveText('3 words marked known.');
    await page.getByRole('button', { name: 'Clear all' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Clear all' }).click();
    await expect(page.getByTestId('known-count')).toHaveText('0 words marked known.');
    await expect.poll(async () => (await readTable(page, 'known')).length).toBe(0);
  });

  test('When you open stats, then the disclaimer shows first: stats aren’t evidence of progress, actual change is', async ({ page }) => {
    await openApp(page);
    await openStats(page);
    await expect(page.getByTestId('stats')).toHaveAttribute('data-veiled', 'true');
    await expect(page.getByText('The numbers are blurred. Tap one to see them.')).toBeVisible();
    await page.getByTestId('pct').first().click();
    const dlg = page.getByRole('dialog', { name: 'About these numbers' });
    await expect(dlg).toContainText('aren’t certain evidence of progress');
    await expect(dlg).toContainText('Real change shows when you understand or use Spanish outside the app.');
  });

  test('When you open Stats, then the numbers are blurred; tapping one shows the disclaimer with Not now and I understand, and only I understand unblurs them (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    await openStats(page);
    const pct = page.getByTestId('pct').first();
    expect(await pct.evaluate((e) => getComputedStyle(e).filter)).toContain('blur');
    await pct.click();
    const dlg = page.getByRole('dialog', { name: 'About these numbers' });
    await expect(dlg).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Settings and stats' })).toBeVisible(); // a blurred number doesn't open a set
    await dlg.getByRole('button', { name: 'Not now' }).click();
    await expect(dlg).toHaveCount(0);
    await expect(page.getByTestId('stats')).toHaveAttribute('data-veiled', 'true');
    await pct.click();
    await page.getByRole('button', { name: 'I understand' }).click();
    await expect(page.getByTestId('stats')).toHaveAttribute('data-veiled', 'false');
    await expect.poll(() => pct.evaluate((e) => getComputedStyle(e).filter)).toBe('none');
    await expect(page.getByTestId('disclaimer-line')).toContainText('Real change shows');
  });

  test('When the numbers are shown, then Stats lists Ready to read, Familiar strangers and Known words per set (with “Only N words left” when 4 or fewer remain), and tapping any row opens that set (as in Flow 2.2)', async ({ page }) => {
    await openApp(page);
    // One set with all but 3 of its words known; met counts from playing a little first.
    const set = SET_LIST[0];
    const lemmas = lemmasOf(set);
    await seedKnown(page, lemmas.slice(3));
    await page.clock.install();
    await page.getByRole('button', { name: 'Start' }).click();
    for (let k = 0; k < 4; k++) await page.clock.fastForward(1000);
    await page.getByRole('button', { name: 'Back to the start screen' }).click();
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    await openStats(page);
    await page.getByTestId('pct').first().click();
    await page.getByRole('button', { name: 'I understand' }).click();
    const stats = page.getByTestId('stats');
    await expect(stats.locator('h3')).toHaveText(['Ready to read', 'Familiar strangers', 'Known words per set']);
    // Ready to read: no set has only 1–2 new words, so the closest sets show; the nearly known set first.
    await expect(page.getByTestId('ready-row').first()).toContainText(set.title);
    await expect(page.getByTestId('ready-row').first()).toContainText('3 new words');
    // Familiar strangers: words not marked known, with how often you've met them.
    const strangers = page.getByTestId('stranger-row');
    expect(await strangers.count()).toBeGreaterThan(0);
    expect(await strangers.count()).toBeLessThanOrEqual(6);
    await expect(strangers.first().locator('mark')).toHaveCount(1);
    // Known words per set, highest first, with "Only 3 words left".
    const row = page.locator(`[data-testid=set-row][data-set="${set.id}"]`);
    await expect(page.getByTestId('set-row').first()).toHaveAttribute('data-set', set.id);
    await expect(row).toContainText('Only 3 words left you haven’t marked');
    // Tapping a row opens that set.
    const other = SET_LIST[1];
    await page.locator(`[data-testid=set-row][data-set="${other.id}"]`).click();
    await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', other.id);
  });

  test('When per-set known words are shown, then the counts match what you actually marked', async ({ page }) => {
    await openApp(page);
    const marked = SET_LIST.flatMap((s, k) => lemmasOf(s).slice(0, 3 + k * 4));
    await seedKnown(page, marked);
    const known = new Set(marked);
    await openStats(page);
    await page.getByTestId('pct').first().click();
    await page.getByRole('button', { name: 'I understand' }).click();
    for (const set of SET_LIST) {
      const ls = lemmasOf(set);
      const pct = Math.round((ls.filter((l) => known.has(l)).length / ls.length) * 100);
      await expect(page.locator(`[data-testid=set-row][data-set="${set.id}"]`).getByTestId('pct')).toHaveText(`${pct}% known`);
    }
  });
});

test.describe('Offline', () => {
  test('When you’re offline, then sets you’ve opened before still work, text and audio', async ({ page, context }) => {
    await fakeVoice(page);
    await page.goto('/');
    // Let the app finish saving itself for offline use.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    // Open a set once while online.
    await page.getByRole('button', { name: 'Start' }).click();
    const view = page.getByTestId('card-view');
    const set = (await view.getAttribute('data-set'))!;
    await page.waitForTimeout(3300);
    await page.getByRole('button', { name: 'Back to the start screen' }).click();
    await page.getByRole('button', { name: 'Go', exact: true }).click();
    // Now offline, and the app is closed and reopened.
    await context.setOffline(true);
    await page.reload();
    await page.getByRole('button', { name: 'Find by what you remember' }).click();
    await page.locator(`[data-testid=hit][data-set="${set}"]`).first().click();
    await expect(view).toHaveAttribute('data-set', set);
    await page.waitForTimeout(3300);
    const texts = SET_LIST.find((x) => x.id === set)!.sentences.map((x) => x.text);
    expect(texts).toContain((await page.getByTestId('sentence').textContent())!);
    // Audio: turning sound on speaks the sentence on the card.
    const before = (await speechLog(page)).length;
    await page.getByRole('button', { name: 'Turn sound on' }).click();
    await expect.poll(async () => (await speechLog(page)).slice(before).filter((e) => e.type === 'speak').length).toBeGreaterThan(0);
    const said = (await speechLog(page)).slice(before).find((e) => e.type === 'speak')!.text;
    expect(texts).toContain(said);
  });
});

test.describe('Data safety: upgrade to stored data version 3', () => {
  test('When the app updates, then your recent sets, last sentences and word counts survive', async ({ page }) => {
    // Saved data exactly as the previous version (Dec 24 build, stored data version 2) wrote it:
    // settings and known words. The new version adds history (words met, recent sets) without touching them.
    await page.goto('/');
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const del = indexedDB.deleteDatabase('flow');
        del.onsuccess = () => resolve();
        del.onerror = () => reject(del.error);
      });
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('flow', 20); // Dexie stores its version 2 as 20
        req.onupgradeneeded = () => {
          req.result.createObjectStore('settings', { keyPath: 'key' });
          req.result.createObjectStore('known', { keyPath: 'id' }).createIndex('language', 'language');
        };
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(['settings', 'known'], 'readwrite');
          tx.objectStore('settings').put({ key: 'pace', value: 1.2 });
          tx.objectStore('settings').put({ key: 'phoneControls', value: 'swipe' });
          for (const l of ['casa', 'hoy', 'llover']) tx.objectStore('known').put({ id: `es:${l}`, language: 'es', lemma: l, at: 1 });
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
    await openSettings(page);
    await expect(page.getByLabel('Pace')).toHaveValue('1.2');
    await expect(page.getByRole('radio', { name: 'Swipe only' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('known-count')).toHaveText('3 words marked known.');
    // New settings start at their defaults.
    await expect(page.getByRole('radio', { name: 'Nearby' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByLabel('Offer it once')).toHaveValue('90');
    await closeSheet(page);
    // History now gets saved, next to the old data, and survives reopening.
    await page.getByRole('button', { name: 'Start' }).click();
    await page.waitForTimeout(3500);
    const visits = await readTable<{ setId: string; sentence: number }>(page, 'visits');
    const met = await readTable<{ id: string; count: number }>(page, 'met');
    expect(visits.length).toBe(1);
    expect(met.length).toBeGreaterThan(0);
    await page.reload();
    expect(await readTable(page, 'visits')).toEqual(visits);
    expect(await readTable(page, 'met')).toEqual(met);
    expect((await readTable<{ id: string }>(page, 'known')).map((r) => r.id).sort()).toEqual(['es:casa', 'es:hoy', 'es:llover']);
    const stores = await page.evaluate(
      () =>
        new Promise<string[]>((resolve) => {
          const req = indexedDB.open('flow');
          req.onsuccess = () => {
            resolve([...req.result.objectStoreNames]);
            req.result.close();
          };
        }),
    );
    expect(stores.sort()).toEqual(['known', 'met', 'settings', 'visits']);
  });
});
