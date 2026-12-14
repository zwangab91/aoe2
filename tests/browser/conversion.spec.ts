import { test, expect, type Page } from '@playwright/test';
import { existsSync } from 'node:fs';
const step = async (page: Page, seconds: number) => page.evaluate(s => { for(let i=0;i<Math.round(s*10);i++) (window as any).__rts.game.tick(.1); }, seconds);
const select = async (page: Page, id: number) => page.evaluate(id => (window as any).__rts.select([id]), id);

test('paid Devotion, Faith and Heresy affect Monk HP and stop a saved conversion through the normal research HUD', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('/?test=1'); await page.getByRole('button', { name: /^Single Player/ }).click(); await page.locator('#civilization').selectOption('aztecs');
  await page.getByRole('button', { name: 'Begin your reign' }).click(); await page.keyboard.press('Space');
  const ids = await page.evaluate(() => {
    const d=(window as any).__rts,g=d.game;g.state.ai.nextThink=g.state.ai.nextRaid=g.state.fogTimer=1e9;
    g.state.nodes=[];g.state.units=[];g.state.terrain.fill(0);g.state.fog.fill(2);g.state.opponentView.fog.fill(2);
    g.state.players[1].resources={food:10000,wood:10000,gold:10000,stone:10000};g.completeResearch(1,'imperialAge');
    const temple=g.addBuilding('monastery',1,38.5,40.5),monk=g.addUnit('monk',1,39,45),eagle=g.addUnit('eagleWarrior',1,44,46),rival=g.addUnit('monk',2,48,46);
    eagle.stance='noAttack';g.addBuilding('house',1,30,50);g.rebuildGrid();d.select([temple.id]);d.renderer.center(temple);
    return {temple:temple.id,monk:monk.id,eagle:eagle.id,rival:rival.id};
  });
  await page.getByRole('button',{name:'Research',exact:true}).click();
  const faith=page.getByRole('button',{name:'Faith',exact:true});await expect(faith).toBeDisabled();await expect(faith).toHaveAttribute('aria-description',/Requires Devotion/);
  const devotion=page.getByRole('button',{name:'Devotion',exact:true});
  if(existsSync('public/de-ui/pack.json'))await expect(devotion.locator('[data-ui-icon="tech:devotion"]')).toHaveClass(/de-icon-ready/);
  await devotion.click();await expect(faith).toBeDisabled();await step(page,40);await expect(faith).toBeEnabled();await faith.click();
  await page.getByRole('button',{name:'Heresy',exact:true}).click();await step(page,120);
  await select(page,ids.monk);await expect(page.locator('#selected-hp')).toHaveText('45 / 45');
  await select(page,ids.temple);await page.getByRole('button',{name:'Train monk',exact:true}).click();await step(page,51);
  expect(await page.evaluate(()=> (window as any).__rts.game.state.players[1].resources)).toEqual({food:9350,wood:10000,gold:7950,stone:10000});
  await page.evaluate(ids=>{const g=(window as any).__rts.game;g.command([ids.rival],g.get(ids.eagle),ids.eagle,false,false,undefined,2);},ids);
  await step(page,5);await page.keyboard.press('Control+s');await page.reload();
  await page.evaluate(()=>window.addEventListener('click',()=>window.dispatchEvent(new KeyboardEvent('keydown',{key:' '})),{once:true}));
  await page.getByRole('button',{name:'Continue saved game'}).click();
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id).work,ids.rival)).toBeCloseTo(5);
  await step(page,12);
  expect(await page.evaluate(id=>(window as any).__rts.game.get(id)??null,ids.eagle)).toBeNull();
  expect(await page.evaluate(()=> (window as any).__rts.game.state.players[1].lost)).toBe(1);
  expect(await page.evaluate(()=> (window as any).__rts.game.units(2).filter((u:any)=>u.kind==='eagleWarrior').length)).toBe(0);
  await select(page,ids.temple);await page.getByRole('button',{name:'Research',exact:true}).click();await expect(page.getByRole('button',{name:'Heresy',exact:true})).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('phone Monastery trees show Faith’s Devotion dependency and civilization-specific Heresy availability', async ({ page }) => {
  await page.setViewportSize({width:390,height:844});await page.goto('/');await page.getByRole('button',{name:/^Technology Tree/}).click();
  await page.locator('#tree-building').selectOption('monastery');await page.locator('#tree-civilization').selectOption('aztecs');
  await expect(page.locator('[data-node="tech-faith"]')).toHaveAttribute('data-parents','tech-devotion');
  const heresy=page.locator('[data-node="tech-heresy"]');await expect(heresy).not.toHaveClass(/unavailable/);await heresy.click();await expect(page.locator('#tree-info')).toContainText('die instead of joining');
  if(existsSync('public/de-ui/pack.json'))await expect(heresy.locator('[data-ui-icon="tech:heresy"]')).toHaveClass(/de-icon-ready/);
  for(const civ of ['britons','goths']){await page.locator('#tree-civilization').selectOption(civ);await expect(heresy).toHaveClass(/unavailable/);await expect(page.locator('[data-node="tech-devotion"]')).not.toHaveClass(/unavailable/);}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
