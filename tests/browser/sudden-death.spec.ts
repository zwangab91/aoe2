import { test, expect } from '@playwright/test';

for (const touch of [false, true]) test(`Sudden Death ${touch ? 'touch' : 'desktop'} setup, recruitment, Continue and Town Center loss use the visible rules`, async ({ browser }) => {
  const context = await browser.newContext({ viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 }, hasTouch: touch });
  const page = await context.newPage(), errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click();
    await page.locator('#victory-type').selectOption('standard'); await page.locator('#map-type').selectOption('nomad');
    await page.locator('#game-mode').selectOption('suddenDeath');
    await expect(page.locator('#map-type')).toHaveValue('arabia'); await expect(page.locator('#map-type option[value="nomad"]')).toBeDisabled();
    await expect(page.locator('#start-type')).toBeDisabled(); await expect(page.locator('#victory-type')).toBeDisabled();
    await expect(page.locator('#victory-type')).toHaveValue('conquest'); await expect(page.locator('#victory-type option:checked')).toHaveText('Destroy the enemy Town Center');
    await expect(page.locator('#mode-description')).toContainText('Additional Town Centers cannot be built');
    await page.locator('#game-mode').selectOption('randomMap'); await expect(page.locator('#victory-type')).toBeEnabled(); await expect(page.locator('#victory-type option:checked')).toHaveText('Conquest');
    await page.locator('#game-mode').selectOption('suddenDeath'); await page.getByRole('button', { name: 'Begin your reign', exact: true }).click(); await page.keyboard.press('Space');
    await expect(page.locator('#objective-body h1')).toHaveText('Protect your Town Center'); await expect(page.locator('#objective-list')).toContainText('Destroy the enemy Town Center');
    await expect(page.locator('#age-name')).toHaveText('Dark Age'); await page.getByRole('button', { name: 'Train villager', exact: true }).click();
    await expect(page.locator('#resource-food')).toHaveText('150'); await page.keyboard.press('Control+s'); await page.reload();
    await page.getByRole('button', { name: 'Continue saved game', exact: true }).click(); await page.keyboard.press('Space');
    await expect(page.locator('.campaign-type')).toHaveText('Sudden Death'); await expect(page.locator('.queue-item')).toHaveCount(1);
    await page.evaluate(() => { const g = (window as any).__rts.game; g.aiEnabled = false; for (let i = 0; i < 260; i++) g.tick(.1); });
    expect(await page.evaluate(() => (window as any).__rts.game.units(1).filter((u: any) => u.kind === 'villager').length)).toBe(4);
    const point = await page.evaluate(() => { const d = (window as any).__rts, worker = d.game.units(1).find((u: any) => u.kind === 'villager'); return d.renderer.worldToScreen(worker.x, worker.y, 17); });
    const box = (await page.locator('#world').boundingBox())!;
    if (touch) await page.touchscreen.tap(box.x + point.x, box.y + point.y); else await page.mouse.click(box.x + point.x, box.y + point.y);
    await expect(page.locator('#selection-content h2')).toHaveText('Villager');
    await expect(page.getByRole('button', { name: 'Town Center', exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Town Center', exact: true })).toHaveAttribute('aria-description', /cannot be built in Sudden Death/);
    await expect(page.locator('#minimap')).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
    await page.keyboard.press('h'); await page.getByRole('button', { name: 'Delete building', exact: true }).click();
    await page.getByRole('button', { name: 'Delete selection', exact: true }).click(); await page.evaluate(() => (window as any).__rts.game.tick(.1));
    await expect(page.locator('#dialog-title')).toHaveText('A crown, unclaimed.');
    expect(await page.evaluate(() => (window as any).__rts.game.units(1).length)).toBe(5); expect(errors).toEqual([]);
  } finally { await context.close(); }
});
