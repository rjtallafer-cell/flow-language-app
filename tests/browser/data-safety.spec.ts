import { expect, test } from '@playwright/test';

// Each test's name is its check sentence from docs/check-and-proof-plan.md ("Settings, stats, offline and data safety").

test.describe('Data safety', () => {
  test('When the app updates, then your known words, history and settings survive', async ({ page }) => {
    // Saved data exactly as the previous version (Dec 21 build, stored data version 1) wrote it:
    // the "flow" database, a "settings" table keyed by name, with pace and in order changed.
    await page.goto('/');
    await page.evaluate(async () => {
      await new Promise<void>((resolve, reject) => {
        const del = indexedDB.deleteDatabase('flow');
        del.onsuccess = () => resolve();
        del.onerror = () => reject(del.error);
      });
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('flow', 10); // Dexie stores its version 1 as 10
        req.onupgradeneeded = () => req.result.createObjectStore('settings', { keyPath: 'key' });
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction('settings', 'readwrite');
          tx.objectStore('settings').put({ key: 'pace', value: 1.4 });
          tx.objectStore('settings').put({ key: 'inOrder', value: true });
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      });
    });
    // The new version opens on that data.
    await page.reload();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByLabel('Pace')).toHaveValue('1.4');
    await expect(page.getByLabel('In order', { exact: true })).toBeChecked();
    // The new setting starts at its default without disturbing the old ones.
    await expect(page.getByRole('radio', { name: 'Buttons' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('radio', { name: 'Swipe only' }).click();
    await page.waitForTimeout(300);
    await page.reload();
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByLabel('Pace')).toHaveValue('1.4');
    await expect(page.getByLabel('In order', { exact: true })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Swipe only' })).toHaveAttribute('aria-checked', 'true');
    // The upgrade added the place for known words, and it works alongside the old settings.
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
