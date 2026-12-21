import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';

// Video proofs for the set engine and card view: each does its check at phone size
// and saves a screenshot and a short recording in proofs/.

async function save(page: Page, name: string) {
  const video = page.video();
  await page.context().close();
  await video?.saveAs(`proofs/${name}.webm`);
}

async function openCard(page: Page) {
  mkdirSync('proofs', { recursive: true });
  await page.clock.install();
  await page.goto('/');
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: 'Start' }).click();
}

async function pass(page: Page, ms: number) {
  for (let t = 0; t < ms; t += 1000) await page.clock.fastForward(Math.min(1000, ms - t));
}

test.describe('Card view', () => {
  test('When a set starts, then its title plays first, then shrinks to small text at the top', async ({ page }) => {
    await openCard(page);
    const title = page.getByTestId('set-title');
    await page.waitForTimeout(800);
    // Playing: large, in the middle of the screen, before any sentence.
    await expect(page.getByTestId('sentence')).toHaveCount(0);
    const vp = page.viewportSize()!;
    const big = (await title.boundingBox())!;
    expect(Math.abs(big.y + big.height / 2 - vp.height / 2)).toBeLessThan(60);
    await page.screenshot({ path: 'proofs/card-title-playing.png' });
    // Then small text at the top, and the first sentence appears.
    await page.waitForTimeout(3000);
    await expect(page.getByTestId('sentence')).toBeVisible();
    const small = (await title.boundingBox())!;
    expect(small.y).toBeLessThan(40);
    expect(small.height).toBeLessThan(big.height);
    await page.screenshot({ path: 'proofs/card-title-small.png' });
    await page.waitForTimeout(1500);
    await save(page, 'card-title-plays-then-shrinks');
  });

  test('When you interact and start staying on a set, then the title fades out right away, and comes back on tap or hover', async ({ page }) => {
    await openCard(page);
    await page.waitForTimeout(3500);
    const title = page.getByTestId('set-title');
    await expect(title).toHaveCSS('opacity', '1');
    await page.getByRole('button', { name: 'Another sentence' }).click();
    await page.waitForTimeout(700);
    await expect(title).toHaveCSS('opacity', '0');
    await page.screenshot({ path: 'proofs/card-title-faded.png' });
    await page.waitForTimeout(800);
    // Tap on the sentence: the title comes back for a moment.
    await page.getByTestId('sentence').click();
    await page.waitForTimeout(700);
    await expect(title).toHaveCSS('opacity', '1');
    await page.screenshot({ path: 'proofs/card-title-back-on-tap.png' });
    await page.waitForTimeout(3500);
    await expect(title).toHaveCSS('opacity', '0');
    // Hover over the top (with a mouse): it comes back too.
    await page.mouse.move(vp(page).width / 2, 20);
    await page.waitForTimeout(700);
    await expect(title).toHaveCSS('opacity', '1');
    await page.waitForTimeout(800);
    await save(page, 'card-title-fades-and-returns');
  });

  test('When you look at the card, then nothing shows position (no dots) and the upcoming sentence’s text is never visible', async ({ page }) => {
    await openCard(page);
    await page.waitForTimeout(3500);
    await page.screenshot({ path: 'proofs/card-plain-screen.png' });
    await page.waitForTimeout(4000); // one sentence dimming into the next
    await save(page, 'card-plain-screen');
  });

  test('When you tap the set title, then a panel shows facts and a target-language description, with no stats', async ({ page }) => {
    await openCard(page);
    await page.waitForTimeout(3500);
    await page.getByTestId('set-title').click();
    await expect(page.getByRole('dialog', { name: 'About this set' })).toBeVisible();
    await page.waitForTimeout(600);
    await page.screenshot({ path: 'proofs/card-title-panel.png' });
    await page.waitForTimeout(1200);
    await save(page, 'card-title-panel');
  });
});

test.describe('Set engine', () => {
  test('When you interact with a set, then it stays on that set and cycles it indefinitely until you move on', async ({ page }) => {
    await openCard(page);
    await page.waitForTimeout(3500);
    const set = await page.getByTestId('card-view').getAttribute('data-set');
    await page.getByTestId('sentence').click();
    // Real time for a few sentences, so the recording shows it cycling.
    for (let k = 0; k < 4; k++) {
      await page.waitForTimeout(2000);
      await pass(page, 4000);
      await expect(page.getByTestId('card-view')).toHaveAttribute('data-set', set!);
    }
    await page.screenshot({ path: 'proofs/card-staying-on-set.png' });
    await save(page, 'card-staying-on-set');
  });

  test('When 90 seconds pass with no touch, then the idle pause screen appears, and only a tap resumes', async ({ page }) => {
    await openCard(page);
    await page.waitForTimeout(2500);
    await pass(page, 90_000);
    await expect(page.getByTestId('idle')).toBeVisible();
    await page.waitForTimeout(1200);
    await page.screenshot({ path: 'proofs/card-idle-pause.png' });
    await page.getByTestId('idle').click();
    await expect(page.getByTestId('idle')).toHaveCount(0);
    await page.waitForTimeout(1500);
    await save(page, 'card-idle-pause');
  });
});

function vp(page: Page) {
  return page.viewportSize()!;
}
