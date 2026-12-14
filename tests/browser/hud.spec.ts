import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';

test('the minimap keeps its painted pixels throughout a responsive resize', async ({ page }) => {
  await page.goto('/?test=1');
  await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click();
  await page.keyboard.press('Space');
  await expect.poll(() => page.locator('#minimap').evaluate((e: HTMLCanvasElement) => e.getContext('2d')!.getImageData(240, 136, 1, 1).data[3])).toBeGreaterThan(0);
  await page.evaluate(() => {
    const samples: number[] = []; (window as any).__minimapSamples = samples;
    new ResizeObserver(() => {
      const canvas = document.querySelector<HTMLCanvasElement>('#minimap')!;
      (window as any).__minimapSamples.push(canvas.getContext('2d')!.getImageData(240, 136, 1, 1).data[3]);
    }).observe(document.querySelector('#battlefield')!);
  });
  await expect.poll(() => page.evaluate(() => (window as any).__minimapSamples.length)).toBeGreaterThan(0);
  await page.evaluate(() => { (window as any).__minimapSamples = []; });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => (window as any).__minimapSamples.length)).toBeGreaterThan(0);
  const samples = await page.evaluate(() => (window as any).__minimapSamples as number[]);
  expect(samples.every(alpha => alpha > 0), 'resize must not clear the minimap between scheduled paints').toBe(true);
});

test('compact HUD retains the minimap, queues and scrolled commands at desktop and portrait sizes', async ({ page }) => {
  await page.goto('/?test=1');
  await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click();
  await page.keyboard.press('Space');
  for (const viewport of [{ width: 1440, height: 900 }, { width: 516, height: 991 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    await expect(page.locator('#minimap')).toBeVisible();
    const bounds = await page.evaluate(() => {
      const box = (s: string) => { const { x, y, width, height, right, bottom } = document.querySelector(s)!.getBoundingClientRect(); return { x, y, width, height, right, bottom }; };
      return { width: document.documentElement.scrollWidth, map: box('#minimap'), selection: box('.selection-panel'), commands: box('.actions-panel'), world: box('#battlefield'), topbar: box('.topbar') };
    });
    expect(bounds.width).toBe(viewport.width);
    expect(bounds.topbar.height).toBeLessThanOrEqual(36);
    expect(bounds.world.height).toBeGreaterThan(150);
    expect(bounds.map.width).toBeGreaterThan(120);
    expect(bounds.map.right).toBeLessThanOrEqual(viewport.width);
    expect(bounds.map.bottom).toBeLessThanOrEqual(viewport.height);
    if (viewport.width <= 560) expect(bounds.map.bottom).toBeLessThan(bounds.selection.y);
    expect(bounds.commands.x).toBeLessThan(bounds.map.x);
    // Click the visible center of the actual minimap; letterboxing must not offset the camera.
    const mini = page.locator('#minimap');
    await page.mouse.click(bounds.map.x + bounds.map.width / 2, bounds.map.y + bounds.map.height / 2);
    expect(await page.evaluate(() => Math.abs((window as any).__rts.renderer.camera.x - 48))).toBeLessThan(2);
    // An off-center click must also use the rendered image, not the letterbox dimensions.
    const fit = await mini.evaluate(e => Math.min(e.clientWidth / 480, e.clientHeight / 272));
    await page.mouse.click(bounds.map.x + bounds.map.width / 2 + 60 * fit, bounds.map.y + bounds.map.height / 2);
    const camera = await page.evaluate(() => (window as any).__rts.renderer.camera);
    expect(camera.x).toBeCloseTo(48 + 60 / (3.7 * (60 / 96)) / 2, 0);
    expect(camera.y).toBeCloseTo(48 - 60 / (3.7 * (60 / 96)) / 2, 0);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('h');
  await page.getByRole('button', { name: 'Train villager', exact: true }).click();
  await expect(page.locator('.queue-item')).toHaveCount(1);
  await expect(page.locator('#selected-hp')).toBeVisible();
  await page.locator('.queue-item').click();
  await expect(page.locator('.queue-item')).toHaveCount(0);
  await page.evaluate(() => { const d = (window as any).__rts; d.select([d.game.units(1).find((u: any) => u.kind === 'villager').id]); });
  // Later buildings remain discoverable by scrolling, rather than being cropped out of the deck.
  await page.getByRole('button', { name: 'Wonder', exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Wonder', exact: true })).toBeInViewport();
  await expect(page.getByRole('button', { name: 'Wonder', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Wonder', exact: true }).hover();
  await expect(page.locator('#command-tooltip')).toContainText('Imperial');
});

test('command tooltips show costs and requirements, with original UI artwork when installed', async ({ page }) => {
  await page.goto('/?test=1');
  await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click();
  const train = page.getByRole('button', { name: 'Train villager', exact: true });
  await train.focus();
  await expect(page.locator('#command-tooltip')).toContainText('50');
  await expect(page.locator('#command-tooltip')).toContainText('Training time');
  await page.getByRole('button', { name: 'Feudal Age', exact: true }).hover();
  await expect(page.locator('#command-tooltip .tooltip-requirement')).toBeVisible();
  if (existsSync('public/de-ui/pack.json')) {
    await expect(page.locator('.command-card[data-kind="villager"] [data-ui-icon="unit:villager"]')).toHaveClass(/de-icon-ready/);
    await expect(page.locator('.resource-wood [data-ui-icon]')).toHaveClass(/de-icon-ready/);
    await page.getByRole('button', { name: 'Tech tree', exact: true }).click();
    await expect(page.locator('.tree-node[data-node="tech-loom"] [data-ui-icon="tech:loom"]')).toHaveClass(/de-icon-ready/);
  }
});

test('unavailable UI artwork retains usable icons and commands', async ({ page }) => {
  await page.route('**/de-ui/**', route => route.fulfill({ status: 404, body: '' }));
  await page.goto('/?test=1');
  await page.getByRole('button', { name: /^Single Player/ }).click();
  await page.getByRole('button', { name: 'Begin your reign' }).click();
  await expect(page.locator('.resource-wood .de-icon-fallback')).toBeVisible();
  await page.getByRole('button', { name: 'Train villager', exact: true }).click();
  await expect(page.locator('.queue-item')).toHaveCount(1);
  await expect(page.locator('#minimap')).toBeVisible();
});
