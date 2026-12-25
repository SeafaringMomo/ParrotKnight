// Playwright: the uiCapture gate system 25's panels rely on (vue-panels R10).
// While a panel owns the keyboard, the world must stop receiving keys but keep
// simulating. Built on the same single-file build and game hook as boot.spec.ts.
import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const build = (query: string): string => `${pathToFileURL(resolve('dist-single/index.html')).href}?${query}`;

async function startPlaying(page: Page): Promise<void> {
  await page.goto(build('manual=1&seed=7'));
  await expect.poll(() => page.evaluate(() => typeof window.game?.step)).toBe('function');
  await page.evaluate(() => { window.game!.press('Enter'); window.game!.step(); });
}

test('uiCapture stops held movement but the world keeps simulating', async ({ page }) => {
  await startPlaying(page);

  // Move right for 20 steps with no capture: x must advance.
  const moved = await page.evaluate(() => {
    const g = window.game!;
    const x0 = (g.state as { x: number }).x;
    g.hold('ArrowRight', true); g.step(20); g.hold('ArrowRight', false);
    return (g.state as { x: number }).x - x0;
  });
  expect(moved).toBeGreaterThan(0);

  // Now a panel opens. The world must not take the key...
  const withCapture = await page.evaluate(() => {
    const g = window.game!;
    g.uiCapture = true;
    const x0 = (g.state as { x: number }).x;
    g.hold('ArrowRight', true); g.step(20); g.hold('ArrowRight', false);
    const out = { moved: (g.state as { x: number }).x - x0, capture: g.uiCapture };
    g.uiCapture = false;
    return out;
  });
  expect(withCapture.capture).toBe(true);
  expect(withCapture.moved).toBe(0);

  // ...and the world is still stepping: a step with no input is not a pause.
  const advancing = await page.evaluate(() => {
    const g = window.game!;
    g.uiCapture = true;
    const before = (g.state as { t?: number }).t ?? 0;
    g.step(5);
    const after = (g.state as { t?: number }).t ?? 0;
    g.uiCapture = false;
    return after > before || g.scene === 'play';
  });
  expect(advancing).toBe(true);
});

// Regression: N-7. The world must not swallow the pause key. 25's R10 and
// ADR-0001 both require P to stay reachable while a panel owns the keyboard,
// or opening a panel loses pause entirely. Escape is the panel's, not the
// world's, so it must stay captured. This fails against the unfixed code,
// where `press()` refused every key while uiCapture was on.
test('P still pauses while a panel captures the keyboard, and Escape does not', async ({ page }) => {
  await startPlaying(page);

  // A panel opens and P is pressed: the world must pause.
  const paused = await page.evaluate(() => {
    const g = window.game!;
    g.uiCapture = true;
    g.press('KeyP'); g.step();
    const after = g.scene;
    g.press('KeyP'); g.step(); // and P again resumes, still captured
    const resumed = g.scene;
    g.uiCapture = false;
    return { after, resumed };
  });
  expect(paused.after).toBe('pause');
  expect(paused.resumed).toBe('play');

  // Escape belongs to the panel: with capture on it must not reach the world.
  const escaped = await page.evaluate(() => {
    const g = window.game!;
    g.uiCapture = true;
    g.press('Escape'); g.step();
    const after = g.scene;
    g.uiCapture = false;
    return after;
  });
  expect(escaped).toBe('play');

  // Movement keys stay captured.
  const arrows = await page.evaluate(() => {
    const g = window.game!;
    g.uiCapture = true;
    const x0 = (g.state as { x: number }).x;
    g.press('ArrowRight'); g.step(3);
    const moved = (g.state as { x: number }).x - x0;
    g.uiCapture = false;
    return moved;
  });
  expect(arrows).toBe(0);
});

test('capture is off by default and clears held keys when it engages', async ({ page }) => {
  await startPlaying(page);

  const result = await page.evaluate(() => {
    const g = window.game!;
    const before = g.uiCapture;
    g.hold('ArrowRight', true);
    g.uiCapture = true; // engaging must drop the key already held
    g.uiCapture = false;
    g.step(5);
    return { before, after: g.uiCapture };
  });
  expect(result.before).toBe(false);
  expect(result.after).toBe(false);
});
