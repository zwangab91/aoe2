import { unitCharge } from './game/naval-fire';
import { technologyTree, connectTechnologyTree } from './ui/technology-tree';
import { GAME_MODES, SCENARIOS, SCENARIO_ORDER, scenarioObjectives } from './game/scenarios';
import { menuLandscape, campaignMap } from './ui/chronicle';
import './style.css';
import './ui/hud.css';
import './ui/multiplayer.css';
import { applyCommand } from './game/commands';
import type { CommandMode, GameCommand } from './game/commands';
import { RoomClient, savedRoom } from './network/client';
import type { RoomAction, RoomSettings } from './network/protocol';
import { multiplayerHome, roomLobby } from './ui/multiplayer';
import { deUI } from './ui/de-ui';
import { Game } from './game/engine';
import { TREASON_GOLD, TREASON_SECONDS } from './game/intelligence';
import { AGE_NAMES, BUILDINGS, CIVILIZATIONS, NODE_NAMES, RESOURCE_NAMES, TECHS, UNITS } from './game/data';
import { researchTime, unitHasProducer, trebuchetSetupTime, isGate, isAnimalCarcass, tributeRate, canHoldProduction, garrisonHealRate, standardVictoryDuration, relicGoldRate } from './game/rules';
import { constructionRate, isMonk, productionRate, buildingStats, buildingName, buildingLevel, buildingRequirement, cargoCapacity, garrisonCapacity, resolvedUnit, upgradedUnit, techRequirement, unitRequirement, unitStats } from './game/rules';
import type { Building, BuildingKind, Civilization, Cost, Difficulty, Entity, Formation, GameMode, MatchOptions, ScenarioId, Point, Resource, Stance, Tech, Unit, UnitKind } from './game/types';
import { deAssets } from './render/de-assets';
import { Renderer } from './render/renderer';
import { buildingVolley } from './game/rules';
import { createPortrait } from './render/art';
import { buildingIcon, icon, unitIcon } from './ui/icons';
import { AudioManager } from './ui/audio';

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const CAMPAIGN_KEY = 'crown-and-conquest:campaign:v1';
const campaignProgress = (): ScenarioId[] => { try { const data=JSON.parse(localStorage.getItem(CAMPAIGN_KEY) ?? '[]'); return Array.isArray(data) ? data.filter(id=>SCENARIO_ORDER.includes(id)) : []; } catch { return []; } };
const SAVE_KEY = 'crown-and-conquest:save:v1';
const costHTML = (cost: Cost) => Object.entries(cost).map(([r, n]) => `<span class="cost cost-${r}">${deUI.image('resource:'+r,icon(r))}${n}</span>`).join('');
const timeText = (time: number) => `${Math.floor(time / 60).toString().padStart(2, '0')}:${Math.floor(time % 60).toString().padStart(2, '0')}`;
const compactResource = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const portraitCache = new Map<string, string>();
const portrait = (kind: UnitKind | BuildingKind, owner = 1, level = 0, civ:Civilization='britons',age=3) => { const key = `${kind}:${owner}:${level}:${civ}:${age}:${deAssets.revision}`; if(portraitCache.size>400)portraitCache.clear(); if (!portraitCache.has(key)) portraitCache.set(key, createPortrait(kind, owner,level,civ,age)); return portraitCache.get(key)!; };

$('#app').innerHTML = `
  <header class="topbar" aria-label="Game resources and menu">
    <div class="resources" aria-label="Resources">${(['wood', 'food', 'gold', 'stone'] as Resource[]).map(r => `<div class="resource resource-${r}" title="${RESOURCE_NAMES[r]}"><span class="resource-icon">${deUI.image('resource:'+r,icon(r))}</span><div><span class="resource-label">${RESOURCE_NAMES[r]}</span><strong id="resource-${r}">0</strong></div><small id="workers-${r}" title="Workers gathering this resource">0</small></div>`).join('')}</div>
    <div class="population resource" title="Population / housing capacity"><span class="resource-icon">${icon('population')}</span><div><span class="resource-label">Population</span><strong id="population">9 <em>/ 20</em></strong></div></div>
    <button class="age-badge" data-action="town" title="Go to your town center (H)"><span id="age-numeral">I</span><div><strong id="age-name">Dark Age</strong></div></button>
    <div class="top-actions"><button class="icon-button" data-action="tech-tree" aria-label="Tech tree" title="Technology tree">${icon('gear')}</button><button class="icon-button" data-action="help" aria-label="Field guide" title="Help">${icon('help')}</button><button class="icon-button" data-action="audio" aria-label="Mute sound" title="Sound" id="audio-button">${icon('sound')}</button><button class="icon-button menu-button" data-action="menu" aria-label="Open game menu" title="Menu (F10)">${icon('menu')}</button></div>
  </header>
  <main id="battlefield">
    <section id="global-queue" aria-label="Global production queue" hidden></section>
    <div class="campaign-bar"><div class="campaign-title"><span class="tiny-diamond"></span><span>BRITONS</span><span class="campaign-divider">/</span><span class="campaign-type">Random Map</span></div><div class="match-info"><span id="difficulty-label">Standard skirmish</span><button data-action="speed" id="speed-button" title="Change game speed">1.7×</button><span id="clock">00:00</span><button class="icon-button small" id="pause-button" data-action="pause" aria-label="Pause game" title="Pause (Space)">${icon('pause')}</button></div></div>
    <canvas id="world" tabindex="0" aria-label="Isometric battlefield. Click to select; right-click to move, gather, build, or attack."></canvas>
    <section class="objectives" aria-label="Objectives"><button class="objectives-heading" data-action="objectives" aria-expanded="false"><span>${icon('scroll')} Objectives</span>${icon('plus')}</button><div id="objective-body" hidden><span class="eyebrow">CHAPTER I</span><h1>A kingdom begins</h1><p>From a quiet village,<br>an empire will rise.</p><ol id="objective-list"></ol></div></section>
    <div class="kingdoms"><div><span class="kingdom-color blue"></span><span id="player-label">1: You (Britons)</span><strong id="player-score">0</strong></div><div><span class="kingdom-color red"></span><span id="enemy-label">2: Computer (Franks)</span><strong id="enemy-score">—</strong></div></div>
    <div id="notifications" aria-live="polite" aria-atomic="false"></div>
    <div id="placement-hint" class="placement-hint" hidden></div>
    <div class="map-tools"><button data-action="idle" id="idle-button" title="Select an idle villager (.)">${icon('idle')}<span id="idle-count">6</span><span class="idle-label">idle villagers</span></button><div class="zoom-tools"><button data-action="zoom-out" aria-label="Zoom out">${icon('minus')}</button><span id="zoom-label">100%</span><button data-action="zoom-in" aria-label="Zoom in">${icon('plus')}</button></div></div>
    <div id="paused-banner" hidden>${icon('pause')} GAME PAUSED <small>Press Space to resume</small></div>
  </main>
  <footer class="command-deck">
    <section class="selection-panel" aria-label="Selected unit"><div id="selection-content"></div><div id="garrison-units" role="group" aria-label="Garrisoned units; select a portrait to release that unit"></div><div id="production-queue"></div></section>
    <section class="actions-panel" aria-label="Commands"><div class="actions-heading"><div id="action-tabs"></div><span id="action-caption"></span></div><div id="action-grid" tabindex="0" aria-label="Available commands; scroll for more"></div><span class="command-scroll-hint" aria-hidden="true">Scroll for more ▾</span></section>
    <section class="minimap-panel" aria-label="Minimap"><div class="minimap-header"><span>${icon('flag')} THE RIVER VALLEY</span><span>60 × 60</span></div><canvas id="minimap" aria-label="Minimap. Click or drag to move the camera."></canvas><div class="minimap-footer"><span><i class="legend-blue"></i>You</span><span><i class="legend-red"></i>Enemy</span><button data-action="town" title="Center on town (H)">${icon('target')}</button></div></section>
  </footer>
  <div class="keybar"><span><kbd>LEFT CLICK</kbd> Select <i>·</i> <kbd>RIGHT CLICK</kbd> Command <i>·</i> <kbd>DRAG</kbd> Select group</span><span><kbd>WASD</kbd> Pan <i>·</i> <kbd>SCROLL</kbd> Zoom <button data-action="help">${icon('help')} Field guide</button></span></div>
  <dialog id="dialog" aria-labelledby="dialog-title"><div id="dialog-content"></div></dialog>
  <div id="command-tooltip" role="tooltip" hidden></div>
  <div id="toast" role="status" hidden></div>
`;

class App {
  game = new Game();
  renderer = new Renderer($('#world'), $('#minimap'));
  audio = new AudioManager();
  selected = new Set<number>();
  hover: number | null = null;
  placement: BuildingKind | null = null;
  attackMove = false;
  forceMove = false;
  commandMode: CommandMode | { shipId: number; unitId: number } | undefined;
  mouse: Point = { x: 0, y: 0 };
  drag: { start: Point; end: Point } | null = null;
  pointer: { button: number; start: Point; last: Point; moved: boolean; touch: boolean } | null = null;
  keys = new Set<string>();
  groups = new Map<number, number[]>();
  lastGroup = { number: -1, time: 0 };
  marker: { x: number; y: number; time: number; attack: boolean } | null = null;
  paused = false;
  started = false;
  speed = 1.7;
  tab = 'commands';
  tributeAmount: 100 | 500 = 100;
  signature = '';
  accumulator = 0;
  lastFrame = performance.now();
  realTime = 0;
  lastUI = 0;
  lastEvent = 0;
  lastAutosave = 0;
  notifiedEnd = false;
  dialog = $<HTMLDialogElement>('#dialog');
  toastTimeout = 0;
  activeModal = '';
  tooltipButton: HTMLButtonElement | null = null;
  tooltipContent = '';
  roomBusy = false;
  network = new RoomClient({ room: () => this.roomChanged(), state: (game, first) => { if (first) this.beginGame(game); this.updateOnlineStatus(); }, connection: message => { this.updateOnlineStatus(); if (message) this.toast(message, true); if (this.activeModal === 'room') this.showRoom(); } });
  constructor() {
    this.select([this.game.buildings(1).find(b => b.kind === 'townCenter')!.id]);
    this.bindInput(); this.updateUI(); this.showHome();
    void deAssets.ready.then(async()=>{menuLandscape();await deAssets.settle();const home=document.querySelector<HTMLElement>('.home-screen');if(home)home.style.backgroundImage=`url('${menuLandscape()}')`;});
    void deUI.ready.then(() => {
      deUI.hydrate(); this.signature = ''; this.updateUI();
      const paper = deUI.url('texture:parchment');
      if (paper) $('#app').style.setProperty('--hud-paper', `url("${new URL(paper, document.baseURI).href}")`);
    });
    new ResizeObserver(() => this.renderer.resize()).observe($('#battlefield'));
    window.addEventListener('blur', () => { this.keys.clear(); this.pointer = null; this.drag = null; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.keys.clear(); this.accumulator = 0; } this.lastFrame = performance.now(); });
    requestAnimationFrame(time => this.frame(time));
  }

  select(ids: number[]) {
    this.selected = new Set(ids.filter(id => { const entity = this.game.get(id); return entity && this.game.isSelectable(entity); }));
    const entity = this.firstSelected();
    this.tab = entity?.entity === 'unit' && ['villager','fishingShip'].includes(entity.kind) && entity.owner === 1 ? 'build' : 'commands';
    this.placement = null; this.attackMove = false; this.forceMove = false; this.commandMode = undefined; this.signature = ''; this.updateUI();
  }
  firstSelected(): Entity | undefined { const entity = this.game.get([...this.selected][0]); return entity && this.game.isSelectable(entity) ? entity : undefined; }
  selectedUnits(): Unit[] { return [...this.selected].map(id => this.game.get(id)).filter((e): e is Unit => e?.entity === 'unit' && e.owner === 1); }
  hasSelectedSheep(): boolean { return [...this.selected].some(id => { const e = this.game.get(id); return e?.entity === 'resource' && e.kind === 'sheep' && e.owner === 1 && e.hp! > 0 && e.amount > 0; }); }
  toast(message: string, error = false) {
    const el = $('#toast'); el.textContent = message; el.classList.toggle('error', error); el.hidden = false;
    clearTimeout(this.toastTimeout); this.toastTimeout = window.setTimeout(() => { el.hidden = true; }, 3200);
    if (error) this.audio.play('error');
  }
  actionResult(result: string | null, success = 'order') {
    if (result) this.toast(result, true); else this.audio.play(success as 'order'); this.signature = ''; this.updateUI();
  }
  centerTown() {
    const town = this.game.buildings(1).find(b => b.kind === 'townCenter');
    const anchor = town ?? this.game.units(1).find(u => u.kind === 'villager') ?? this.game.units(1)[0];
    if (anchor) { this.select([anchor.id]); this.renderer.center(anchor); }
  }
  idleVillager() {
    const idle = this.game.units(1).filter(u => u.kind === 'villager' && u.order.type === 'idle');
    const current = idle.findIndex(u => this.selected.has(u.id));
    const unit = idle[(current + 1) % idle.length];
    if (unit) { this.select([unit.id]); this.renderer.center(unit); } else this.toast('All villagers are working.');
  }
  issueCommand(point: Point, target?: Entity) {
    if (!this.selected.size || this.game.state.status !== 'playing') return;
    const unloadingOne = typeof this.commandMode === 'object';
    const command: GameCommand = typeof this.commandMode === 'object'
      ? {type:'unloadUnit', id:this.commandMode.shipId, unitId:this.commandMode.unitId, point, queued:this.keys.has('shift')}
      : { type: 'command', ids: [...this.selected], point, target: this.forceMove ? undefined : target?.id, attackMove: this.attackMove, queued: this.keys.has('shift'), mode: this.commandMode };
    this.execute(command, error => { if (error) this.toast(error, true); });
    this.marker = { ...point, time: this.realTime, attack: this.attackMove || !unloadingOne && target?.entity !== 'resource' && target?.owner === 2 };
    this.attackMove = false; this.forceMove = false; this.commandMode = undefined; this.audio.play(this.marker.attack ? 'attack' : 'order');
    this.signature = ''; this.updateUI();
  }
  placementAt(point: Point) {
    const half = BUILDINGS[this.placement!].size / 2;
    return { x: Math.floor(point.x - half + .5) + half, y: Math.floor(point.y - half + .5) + half };
  }

  bindInput() {
    document.addEventListener('change',event=>{
      const target=event.target as HTMLSelectElement;
      if(target.id!=='tribute-amount')return;
      this.tributeAmount=target.value==='500'?500:100;this.signature='';this.updateUI();$('#tribute-amount')?.focus();
    });
    document.addEventListener('change',event=>{ const target=event.target as HTMLSelectElement; if (target.id.startsWith('room-')) { this.changeRoomSetting(target.id); return; }if(target.id==='tree-civilization'||target.id==='tree-building'){this.showTechTree($<HTMLSelectElement>('#tree-civilization').value as Civilization,$<HTMLSelectElement>('#tree-building').value as BuildingKind|'all');} if(['game-mode','map-type'].includes(target.id))this.updateMatchSetup(); });
    document.addEventListener('click', event => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target || target instanceof HTMLButtonElement && target.disabled) return;
      this.audio.unlock(); this.handleAction(target.dataset.action!, target.dataset.kind, target.dataset.index);
    });
    document.addEventListener('pointerover', event => {
      const card = (event.target as HTMLElement).closest<HTMLButtonElement>('.command-card');
      if (card) this.showCommandTooltip(card);
    });
    document.addEventListener('focusin', event => {
      const card = (event.target as HTMLElement).closest<HTMLButtonElement>('.command-card');
      if (card) this.showCommandTooltip(card);
    });
    document.addEventListener('pointerout', event => {
      const card = (event.target as HTMLElement).closest('.command-card');
      if (card && !card.contains(event.relatedTarget as Node)) $('#command-tooltip').hidden = true;
    });
    document.addEventListener('focusout', () => { $('#command-tooltip').hidden = true; });
    $('#action-grid').addEventListener('scroll', () => { $('#command-tooltip').hidden = true; });
    const canvas = this.renderer.canvas;
    canvas.addEventListener('contextmenu', event => event.preventDefault());
    canvas.addEventListener('pointerdown', event => {
      if (!this.started || this.dialog.open) return;
      this.audio.unlock(); canvas.focus({ preventScroll: true });
      const rect = canvas.getBoundingClientRect(), point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      this.mouse = point;
      this.pointer = { button: event.button, start: point, last: point, moved: false, touch: event.pointerType === 'touch' };
      canvas.setPointerCapture(event.pointerId);
      if (event.button === 2) {
        if (this.placement) { this.placement = null; this.updateUI(); return; }
        this.issueCommand(this.renderer.screenToWorld(point.x, point.y), this.renderer.hitTest(this.game, point.x, point.y));
      }
    });
    canvas.addEventListener('pointermove', event => {
      const rect = canvas.getBoundingClientRect(), point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      this.mouse = point;
      if (this.pointer) {
        const distance = Math.hypot(point.x - this.pointer.start.x, point.y - this.pointer.start.y);
        if (distance > 5) this.pointer.moved = true;
        if (this.pointer.button === 1 || this.pointer.touch && this.pointer.moved) this.renderer.pan(this.pointer.last.x - point.x, this.pointer.last.y - point.y);
        else if (this.pointer.button === 0 && this.pointer.moved && !this.placement) this.drag = { start: this.pointer.start, end: point };
        this.pointer.last = point;
      }
      this.hover = this.renderer.hitTest(this.game, point.x, point.y)?.id ?? null;
    });
    canvas.addEventListener('pointerup', event => {
      if (!this.pointer) return;
      const pointer = this.pointer;
      this.pointer = null;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
      if (pointer.button !== 0 || this.dialog.open) { this.drag = null; return; }
      const world = this.renderer.screenToWorld(this.mouse.x, this.mouse.y);
      if (this.placement && (this.placement === 'wall' || this.placement === 'palisade') && pointer.moved) {
        this.execute({ type: 'wall', kind: this.placement, from: this.renderer.screenToWorld(pointer.start.x, pointer.start.y), to: world, ids: [...this.selected], queued: event.shiftKey }, error => { this.actionResult(error); if (!error && !event.shiftKey) this.placement = null; });
      } else if (this.placement && !pointer.moved) {
        const p = this.placementAt(world);
        this.execute({ type: 'place', kind: this.placement, point: p, ids: [...this.selected], queued: event.shiftKey }, error => {
          if (error) this.toast(error, true); else { this.audio.play('build'); if (!event.shiftKey) this.placement = null; this.signature = ''; }
        });
      } else if (pointer.moved && this.drag) {
        const minX = Math.min(this.drag.start.x, this.drag.end.x), maxX = Math.max(this.drag.start.x, this.drag.end.x), minY = Math.min(this.drag.start.y, this.drag.end.y), maxY = Math.max(this.drag.start.y, this.drag.end.y);
        const ids = this.game.units(1).filter(u => { const p = this.renderer.worldToScreen(u.x, u.y, 15); return !u.garrisonedIn && p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY; }).map(u => u.id);
        this.select(event.shiftKey ? [...this.selected, ...ids] : ids); if (ids.length) this.audio.play('select');
      } else if (!pointer.moved) {
        const entity = this.renderer.hitTest(this.game, this.mouse.x, this.mouse.y);
        if (this.attackMove || this.forceMove || this.commandMode || pointer.touch && (this.selectedUnits().length || this.hasSelectedSheep()) && (!entity || entity.entity === 'resource' || entity.owner === 2)) this.issueCommand(world, entity);
        else if (entity) {
          if (event.shiftKey && entity.entity === 'unit' && entity.owner === 1) {
            const selection = new Set(this.selectedUnits().map(u => u.id)); if (selection.has(entity.id)) selection.delete(entity.id); else selection.add(entity.id); this.select([...selection]);
          } else this.select([entity.id]);
          this.audio.play('select');
        } else this.select([]);
      }
      this.drag = null; this.updateUI();
    });
    canvas.addEventListener('pointercancel', () => { this.pointer = null; this.drag = null; });
    canvas.addEventListener('dblclick', () => {
      const entity = this.renderer.hitTest(this.game, this.mouse.x, this.mouse.y);
      if (entity?.entity === 'unit' && entity.owner === 1) this.select(this.game.units(1).filter(u => { const p = this.renderer.worldToScreen(u.x, u.y); return u.kind === entity.kind && p.x >= 0 && p.x <= this.renderer.width && p.y >= 0 && p.y <= this.renderer.height; }).map(u => u.id));
    });
    canvas.addEventListener('wheel', event => { event.preventDefault(); this.renderer.setZoom(this.renderer.zoom * (event.deltaY > 0 ? .92 : 1.08), this.mouse); }, { passive: false });
    let miniDragging = false;
    const mini = this.renderer.minimap;
    const moveMinimap = (event: PointerEvent) => {
      const rect = mini.getBoundingClientRect(), point = this.renderer.miniToWorld(event.clientX - rect.left, event.clientY - rect.top);
      if (event.button === 2) this.issueCommand(point); else this.renderer.center(point);
    };
    mini.addEventListener('contextmenu', e => e.preventDefault());
    mini.addEventListener('pointerdown', event => { if (!this.started || this.dialog.open) return; miniDragging = event.button === 0; mini.setPointerCapture(event.pointerId); moveMinimap(event); });
    mini.addEventListener('pointermove', event => { if (miniDragging) moveMinimap(event); });
    mini.addEventListener('pointerup', () => { miniDragging = false; });
    mini.addEventListener('pointercancel', () => { miniDragging = false; });
    window.addEventListener('keydown', event => this.keydown(event));
    window.addEventListener('keyup', event => this.keys.delete(event.key.toLowerCase()));
    this.dialog.addEventListener('cancel', event => {
      if (!this.started || this.activeModal === 'room') { event.preventDefault(); return; }
      this.activeModal = ''; this.keys.clear();
    });
    this.dialog.addEventListener('close', () => {
      // Opening/canceling clears held keys synchronously. A queued close event
      // must preserve fresh battlefield input and leave a newly opened dialog alone.
      if (this.dialog.open) return;
      this.activeModal = ''; $('#world').focus({ preventScroll: true });
    });
  }

  keydown(event: KeyboardEvent) {
    const key = event.key.toLowerCase();
    if (this.dialog.open || event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) return;
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'f10'].includes(key) || event.ctrlKey && key === 's') event.preventDefault();
    if (event.ctrlKey && key === 's') { this.save(); return; }
    if (!this.started) return;
    if (/^[0-9]$/.test(key)) {
      const number = Number(key);
      if (event.ctrlKey) { event.preventDefault(); this.groups.set(number, [...this.selected]); this.toast(`Control group ${number} assigned.`); }
      else if (this.groups.has(number)) {
        this.select(this.groups.get(number)!);
        if (this.lastGroup.number === number && performance.now() - this.lastGroup.time < 350 && this.firstSelected()) this.renderer.center(this.firstSelected()!);
        this.lastGroup = { number, time: performance.now() };
      }
      return;
    }
    if (event.repeat && !['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) return;
    if (key === 'escape') { this.placement = null; this.attackMove = false; this.forceMove = false; this.commandMode = undefined; this.updateUI(); return; }
    if (key === ' ') { this.togglePause(); return; }
    if (key === 'f10') { this.showMenu(); return; }
    if (key === '?' || key === 'f1') { event.preventDefault(); this.showHelp(); return; }
    if (key === '.') { this.idleVillager(); return; }
    if (event.shiftKey && this.tab === 'build' && this.selectedUnits().some(u => ['villager','fishingShip'].includes(u.kind))) {
      const kind = (Object.keys(BUILDINGS) as BuildingKind[]).find(k => BUILDINGS[k].hotkey.toLowerCase() === key && this.selectedUnits().some(u => u.kind === (BUILDINGS[k].builder ?? 'villager')));
      if (kind) { this.handleAction('build', kind); return; }
    }
    if (key === 'z') { this.select(this.game.units(1).filter(u => u.kind !== 'villager' && (UNITS[u.kind].attack > 0 || isMonk(u.kind)) && !u.garrisonedIn).map(u => u.id)); return; }
    if (key === 'u' && !event.shiftKey && this.selectedUnits().some(u => UNITS[u.kind].cargo)) { this.commandMode = 'unload'; this.updateUI(); return; }
    if (key === 'r' && !event.shiftKey && this.selectedUnits().some(u => UNITS[u.kind].attackGround)) { this.commandMode = 'attackGround'; this.updateUI(); return; }
    if (key === 'g' && this.selectedUnits().length) { this.commandMode = 'garrison'; this.updateUI(); return; }
    if (key === 'p' && !event.shiftKey && this.selectedUnits().length) { this.commandMode = 'patrol'; this.updateUI(); return; }
    if (key === 'h' && !event.shiftKey) { this.centerTown(); return; }
    if (key === 'b' && !event.shiftKey && this.selectedUnits().some(u => ['villager','fishingShip'].includes(u.kind))) { this.tab = 'build'; this.signature = ''; this.updateUI(); return; }
    if (key === 'x') { this.handleAction('stop'); return; }
    if (key === 'delete' && this.firstSelected()?.entity !== 'resource') { this.handleAction('delete'); return; }
    if (key === 'q' && this.selectedUnits().length) { this.handleAction('attack-move'); this.updateUI(); return; }
    const entity = this.firstSelected();
    if (entity?.entity === 'building' && entity.owner === 1) {
      const civilization = this.game.state.players[1].civilization, civ = CIVILIZATIONS[civilization];
      const kind = (Object.keys(UNITS) as UnitKind[]).find(k => !UNITS[k].scenarioOnly && !UNITS[k].base && !civ.unavailableUnits.includes(k) && unitHasProducer(k, entity.kind) && (!UNITS[k].civilization || UNITS[k].civilization === civilization) && UNITS[k].hotkey.toLowerCase() === key);
      if (kind) { this.execute({ type: 'train', id: entity.id, kind }); return; }
    }
    this.keys.add(key);
  }

  handleAction(action: string, kind?: string, index?: string) {
    if (action.startsWith('room-')) { void this.roomAction(action); return; }
    if (this.network.session && ['single-player','campaigns','launch-scenario','start','new','home','load'].includes(action)) { this.leaveRoomPrompt(); return; }
    if (action === 'multiplayer') this.showMultiplayer();
    else if (action === 'menu') this.showMenu();
    else if (action === 'help') this.showHelp();
    else if (action === 'tech-tree') this.showTechTree();
    else if (action === 'tree-detail') {const [type,id]=kind!.split(':');
      if(type==='building'){const d=BUILDINGS[id as BuildingKind],c=CIVILIZATIONS[$<HTMLSelectElement>('#tree-civilization').value as Civilization],requirements=[...(d.requires??[]).map(k=>BUILDINGS[k].name),...(d.requiresTechs??[]).map(t=>TECHS[t].name)];$('#tree-info').textContent=d.name+': '+d.description+' Available in '+AGE_NAMES[d.age-1]+'.'+(requirements.length?' Requires '+requirements.join(', ')+'.':'')+(c.unavailableBuildings?.includes(id as BuildingKind)?' Unavailable to '+c.name+'.':'');return;}
      const d=type==='unit'?UNITS[id as UnitKind]:TECHS[id as Tech],requirements=[...(d.requires??[])];if(type==='unit'&&UNITS[id as UnitKind].upgrade)requirements.push(UNITS[id as UnitKind].upgrade!);$('#tree-info').textContent=d.name+': '+d.description+(type==='unit'?Object.entries(UNITS[id as UnitKind].additionalBuildings??{}).map(([b,t])=>' '+BUILDINGS[b as BuildingKind].name+' production requires '+TECHS[t].name+'.').join(''):'')+(requirements.length?' Requires '+[...new Set(requirements)].map(t=>TECHS[t].name).join(', ')+'.':'');}
    else if (action === 'close') {if(this.started)this.dialog.close();else this.showHome();}
    else if (action === 'start') this.startNew();
    else if (action === 'home') this.showHome();
    else if (action === 'credits') this.openDialog(`<div class="help-body"><h2 id="dialog-title">Credits</h2><p>Age of Empires II: Definitive Edition artwork © Microsoft Corporation. Optional sprite exports curated from <a href="https://github.com/sk8erlucas/aoe2-replays" target="_blank" rel="noopener">AoE2 Replays</a>; interface icons from <a href="https://github.com/SiegeEngineers/aoe2techtree" target="_blank" rel="noopener">Siege Engineers’ AoE2 Tech Tree</a>. This independent project is not endorsed by Microsoft.</p><p>Browser engine, interface, procedural fallback art, and Loire mission layouts are original to Crown & Conquest.</p><button class="primary-button" data-action="home">Main menu</button></div>`,'credits');
    else if (action === 'single-player') this.showBriefing(this.started);
    else if (action === 'campaigns') this.showCampaigns(kind as ScenarioId | undefined);
    else if (action === 'launch-scenario') this.startScenario(kind as ScenarioId);
    else if (action === 'new') this.showHome();
    else if (action === 'save') this.save();
    else if (action === 'load') this.load();
    else if (action === 'audio') {
      this.audio.enabled = !this.audio.enabled; if (this.audio.enabled) this.audio.unlock();
      $('#audio-button').innerHTML = icon(this.audio.enabled ? 'sound' : 'muted'); $('#audio-button').setAttribute('aria-label', this.audio.enabled ? 'Mute sound' : 'Enable sound');
    } else if (action === 'pause') this.togglePause();
    else if (action === 'speed' && this.network.session) this.toast('Multiplayer uses the shared 1.7× game speed.');
    else if (action === 'speed') { this.speed = this.speed === 1 ? 1.7 : this.speed === 1.7 ? 2 : this.speed === 2 ? 4 : 1; $('#speed-button').textContent = `${this.speed}×`; }
    else if (action === 'town') this.centerTown();
    else if (action === 'idle') this.idleVillager();
    else if (action === 'army') this.select(this.game.units(1).filter(u => u.kind !== 'villager' && (UNITS[u.kind].attack > 0 || isMonk(u.kind)) && !u.garrisonedIn).map(u => u.id));
    else if (action === 'zoom-in') this.renderer.setZoom(this.renderer.zoom * 1.15);
    else if (action === 'zoom-out') this.renderer.setZoom(this.renderer.zoom / 1.15);
    else if (action === 'objectives') {
      $('#objective-body').hidden = !$('#objective-body').hidden;
      const button = $('.objectives-heading'); button.setAttribute('aria-expanded', String(!$('#objective-body').hidden)); button.innerHTML = `<span>${icon('scroll')} Objectives</span>${icon($('#objective-body').hidden ? 'plus' : 'minus')}`;
    } else if (action === 'tab') { this.tab = kind!; this.placement = null; this.signature = ''; }
    else if (action === 'train') { const e = this.firstSelected(); if (e) this.execute({ type: 'train', id: e.id, kind: kind as UnitKind }); }
    else if (action === 'research') { const e = this.firstSelected(); if (e) this.execute({ type: 'research', id: e.id, kind: kind as Tech }, error => this.actionResult(error, 'success')); }
    else if (action === 'build') {
      if (!this.selectedUnits().some(u => u.kind === (BUILDINGS[kind as BuildingKind].builder ?? 'villager'))) this.toast('Select the correct builder.', true);
      else if (buildingRequirement(kind as BuildingKind,1,this.game.state)) this.toast(buildingRequirement(kind as BuildingKind,1,this.game.state)!,true);
      else if (!this.game.canAfford(this.game.cost('building', kind as BuildingKind))) this.toast('Not enough resources.', true);
      else { this.placement = kind as BuildingKind; this.attackMove = false; this.forceMove = false; this.audio.play('select'); }
    } else if (action === 'pack' || action === 'unpack') { const ids = this.selectedUnits().filter(u => u.kind === 'trebuchet').map(u => u.id); if (ids.length) this.execute({ type: action, ids }); this.signature = ''; }
    else if (action === 'stop') { if (this.selected.size) this.execute({ type: 'stop', ids: [...this.selected] }); this.placement = null; this.attackMove = false; this.forceMove = false; this.commandMode = undefined; this.audio.play('order'); }
    else if (action === 'attack-move') { this.attackMove = this.selectedUnits().some(u => UNITS[u.kind].attack > 0); this.forceMove = false; this.placement = null; this.commandMode = undefined; }
    else if (action === 'move') { this.forceMove = true; this.attackMove = false; this.placement = null; this.commandMode = undefined; }
    else if (action === 'cancel-queue') { const e = this.firstSelected(); if (e) this.execute({ type: 'cancel', id: e.id, index: Number(index) }); }
    else if (action === 'production-building') {
      const building = this.game.get(Number(kind));
      if (building?.entity === 'building' && building.owner === 1 && building.hp > 0) { this.select([building.id]); this.renderer.center(building); }
    }
    else if (action === 'select-one') this.select([Number(kind)]);
    else if (action === 'attackGround' || action === 'unload' || action === 'garrison' || action === 'patrol' || action === 'guard' || action === 'follow') { this.commandMode = action; this.placement = null; this.attackMove = false; this.forceMove = false; }
    else if (action === 'stance') { this.execute({ type: 'stance', ids: [...this.selected], stance: kind as Stance }); this.signature = ''; }
    else if (action === 'formation') { this.execute({ type: 'formation', ids: [...this.selected], formation: kind as Formation }); this.signature = ''; }
    else if (action === 'hold-production') {
      const b = this.firstSelected();
      if (b?.entity === 'building' && canHoldProduction(b.kind)) {
        const inside = b.rallyTarget !== b.id, point = inside ? { x: b.x, y: b.y } : { x: b.x, y: Math.min(this.game.state.size - .5, b.y + BUILDINGS[b.kind].size / 2 + 1) };
        this.execute({ type: 'command', ids: [b.id], point, ...(inside ? { target: b.id } : {}) });
      }
      this.signature = '';
    }
    else if (action === 'ungarrison') { const b = this.firstSelected(); if (b) this.execute({ type: 'ungarrison', id: b.id }); this.signature = ''; }
    else if (action === 'town-bell') { const b = this.firstSelected(); if (b) this.execute({ type: 'townBell', id: b.id }, error => this.actionResult(error)); this.signature = ''; }
    else if (action === 'release-one') { const host = this.firstSelected(); if (host) this.execute({ type: 'ungarrison', id: host.id, unitId: Number(kind) }); }
    else if (action === 'unload-one') {
      const ship = this.firstSelected();
      if (ship?.entity === 'unit' && ship.kind === 'transportShip' && ship.owner === 1 && ship.cargo.includes(Number(kind))) {
        this.commandMode = {shipId:ship.id, unitId:Number(kind)}; this.placement = null; this.attackMove = this.forceMove = false;
      }
    }
    else if (action === 'gate') { const b = this.firstSelected(); if (b) this.execute({ type: 'gate', id: b.id }); this.signature = ''; }
    else if (action === 'reseed') { const b = this.firstSelected(); if (b?.entity === 'building') this.execute({ type: 'reseed', id: b.id }); this.signature = ''; }
    else if (action === 'trade-buy' || action === 'trade-sell') { this.execute({ type: 'trade', resource: kind as 'food' | 'wood' | 'stone', buy: action === 'trade-buy' }); this.signature = ''; }
    else if (action === 'treason') { const b=this.firstSelected();if(b)this.execute({type:'treason',id:b.id}); }
    else if (action === 'tribute') { this.execute({ type: 'tribute', resource: kind as Resource, amount: this.tributeAmount }, error => this.actionResult(error,'success')); }
    else if (action === 'delete') {
      if (this.activeModal === 'delete') { this.execute({ type: 'delete', ids: [...this.selected] }, error => { this.actionResult(error); if (!error) { this.dialog.close(); this.select([]); } }); }
      else if ([...this.selected].some(id => { const e=this.game.get(id);return e?.entity !== 'resource' && e?.owner === 1; })) this.openDialog('<div class="menu-body"><h2 id="dialog-title">Delete selected units or buildings?</h2><p>Completed units and buildings are removed without a resource refund. Unfinished construction refunds its unused portion.</p><button class="primary-button" data-action="delete">Delete selection</button><button class="text-button" data-action="close">Keep selection</button></div>','delete');
    }
    else if (action === 'resign') { this.openDialog('<div class="menu-body"><h2 id="dialog-title">Resign this match?</h2><p>Your opponent will win this skirmish.</p><button class="primary-button" data-action="confirm-resign">Resign</button><button class="text-button" data-action="close">Keep playing</button></div>', 'resign'); }
    else if (action === 'confirm-resign') { this.dialog.close(); this.execute({ type: 'resign' }); }
    this.updateUI();
  }

  togglePause() {
    if (!this.started || this.dialog.open || this.game.state.status !== 'playing') return;
    if (this.network.session) { void this.sendRoomAction({ type: 'pause', paused: !this.network.room?.paused }); return; }
    this.paused = !this.paused;
    $('#pause-button').innerHTML = icon(this.paused ? 'play' : 'pause'); $('#pause-button').setAttribute('aria-label', this.paused ? 'Resume game' : 'Pause game');
    $('#paused-banner').hidden = !this.paused;
  }

  execute(command: GameCommand, result: (error: string | null) => void = error => this.actionResult(error)) {
    if (this.network.session) { const session = this.network.session; void this.network.command(command).then(error => { if (this.network.session === session) result(error); }); }
    else result(applyCommand(this.game, 1, command));
  }
  showMultiplayer() {
    if (this.network.session) { if (this.network.room?.phase === 'lobby' || !this.network.game) this.showRoom(); else this.showMenu(); return; }
    this.openDialog(multiplayerHome(savedRoom()), 'multiplayer');
  }
  showRoom() {
    if (this.network.session) this.openDialog(roomLobby(this.network.room, this.network.session, this.network.connection), 'room');
  }
  roomChanged() {
    if (this.network.room?.phase === 'lobby') this.showRoom();
    this.updateOnlineStatus();
  }
  updateOnlineStatus() {
    if (!this.network.session) return;
    this.paused = this.network.connection !== 'connected' || !!this.network.room?.paused;
    const waiting = this.network.room?.waitingFor ?? [];
    $('#paused-banner').hidden = !this.started || !this.paused || this.game.state.status !== 'playing';
    $('#paused-banner').innerHTML = `${icon('pause')} ${this.network.connection !== 'connected' ? 'CONNECTION INTERRUPTED' : waiting.length ? 'WAITING FOR PLAYER' : 'GAME PAUSED'}<small>${this.network.connection === 'replaced' ? 'This player is connected in another tab. Use the menu to leave this view.' : this.network.connection === 'closed' ? 'This room has closed. Return to the main menu.' : this.network.connection !== 'connected' ? 'Reconnecting… Orders are disabled.' : waiting.length ? escape(waiting.join(', ')) + ' must reconnect to continue.' : 'Press Space to resume for both players'}</small>`;
    $('#pause-button').innerHTML = icon(this.paused ? 'play' : 'pause'); $('#pause-button').setAttribute('aria-label', this.paused ? 'Resume game' : 'Pause game');
  }
  async sendRoomAction(action: RoomAction) {
    try { const error = await this.network.action(action); if (error) this.toast(error, true); }
    catch (error) { this.toast(error instanceof Error ? error.message : 'The room request failed.', true); }
  }
  changeRoomSetting(id: string) {
    if (!this.network.session || !this.network.room || this.network.room.phase !== 'lobby') return;
    if (id === 'room-own-civ') { void this.sendRoomAction({ type: 'civilization', civilization: $<HTMLSelectElement>('#room-own-civ').value as Civilization }); return; }
    if (!['room-mode','room-map','room-victory','room-population','room-seed'].includes(id)) return;
    const settings: RoomSettings = { mode: $<HTMLSelectElement>('#room-mode').value as RoomSettings['mode'], map: $<HTMLSelectElement>('#room-map').value as RoomSettings['map'], victory: $<HTMLSelectElement>('#room-victory').value as RoomSettings['victory'], seed: Number($<HTMLInputElement>('#room-seed').value), populationLimit: Number($<HTMLSelectElement>('#room-population').value) as RoomSettings['populationLimit'] };
    if (settings.map === 'nomad' && settings.mode !== 'randomMap') settings.map = 'arabia';
    void this.sendRoomAction({ type: 'settings', settings });
  }
  leaveRoomPrompt() {
    if (this.network.game?.state.status === 'playing' && !['closed','replaced'].includes(this.network.connection)) {
      this.openDialog('<div class="menu-body"><h2 id="dialog-title">Leave this multiplayer match?</h2><p>Leaving concedes the match to your opponent.</p><button class="primary-button" data-action="room-confirm-leave">Leave and concede</button><button class="text-button" data-action="close">Keep playing</button></div>', 'room-leave');
    } else void this.roomAction('room-confirm-leave');
  }
  async roomAction(action: string) {
    if (this.roomBusy) return;
    if (action === 'room-leave') { this.leaveRoomPrompt(); return; }
    this.roomBusy = true;
    try {
      if (action === 'room-create' || action === 'room-join') {
        const name = $<HTMLInputElement>('#room-name').value, civ = $<HTMLSelectElement>('#room-civilization').value as Civilization;
        if (action === 'room-create') await this.network.create(name, civ);
        else await this.network.join($<HTMLInputElement>('#room-code').value, name, civ);
        this.showRoom();
      } else if (action === 'room-rejoin') {
        const session = savedRoom(); if (!session) throw Error('No room session is saved in this tab.'); this.network.attach(session); this.showRoom();
      } else if (action === 'room-ready') await this.sendRoomAction({ type: 'ready', ready: !this.network.room?.seats.find(s => s.owner === this.network.session?.owner)?.ready });
      else if (action === 'room-start') await this.sendRoomAction({ type: 'start' });
      else if (action === 'room-copy') { if (navigator.clipboard) { await navigator.clipboard.writeText(this.network.session!.code); this.toast('Room code copied.'); } else this.toast(`Room code: ${this.network.session!.code}`); }
      else if (action === 'room-confirm-leave') {
        if (['closed','replaced'].includes(this.network.connection)) this.network.detach(true); else await this.network.leave();
        this.started = false; this.paused = false; this.selected.clear(); this.groups.clear(); this.notifiedEnd = true;
        $('#paused-banner').hidden = true; this.game = new Game(); this.showHome(); this.updateUI();
      }
    } catch (error) { this.toast(error instanceof Error ? error.message : 'The room request failed.', true); }
    finally { this.roomBusy = false; }
  }

  openDialog(html: string, name: string) {
    this.keys.clear(); this.activeModal = name; this.dialog.dataset.modal = name; $('#dialog-content').innerHTML = html; deUI.hydrate($('#dialog-content')); $('#command-tooltip').hidden = true;
    if (!this.dialog.open) this.dialog.showModal();
  }
  showHome() {
    let saved=false;try{saved=!!localStorage.getItem(SAVE_KEY);}catch{}
    this.openDialog(`<div class="home-screen" style="background-image:url('${menuLandscape()}')"><div class="home-heading"><span class="eyebrow">A CHRONICLE OF EMPIRES</span><h2 id="dialog-title">Crown <i>&</i><br>Conquest</h2><span class="home-rule"></span><p>Build a kingdom. Write its history.</p></div><nav class="home-choices" aria-label="Main menu"><button data-action="single-player"><span>${icon('castle')}</span><div>Single Player<small>Random Map · Special game modes</small></div>${icon('chevron')}</button><button data-action="multiplayer"><span>${icon('sword')}</span><div>Multiplayer<small>Host or join a two-player match</small></div>${icon('chevron')}</button><button data-action="campaigns"><span>${icon('scroll')}</span><div>Historical Campaigns<small>The Loire campaign · France, 1429</small></div>${icon('chevron')}</button><button data-action="help"><span>${icon('shield')}</span><div>Learn to Play<small>Commands, economy, and battlefield tactics</small></div>${icon('chevron')}</button><button data-action="tech-tree"><span>${icon('gear')}</span><div>Technology Tree<small>Explore civilizations and advancement</small></div>${icon('chevron')}</button></nav><div class="home-footer">${this.started?'<button data-action="close">Return to current match</button>':''}${saved?'<button data-action="load">Continue saved game</button>':''}<span>Two-player rooms available</span><button data-action="credits">Credits</button></div><div class="home-caption"><span>THE KINGDOM AWAITS</span><p>Original browser RTS · Definitive Edition parity work in progress</p></div></div>`,'home');
  }
  showCampaigns(selected:ScenarioId='orleansRoad') {
    if(!SCENARIO_ORDER.includes(selected))selected='orleansRoad';
    const completed=campaignProgress(),index=SCENARIO_ORDER.indexOf(selected),unlocked=index===0||completed.includes(SCENARIO_ORDER[index-1]),mission=SCENARIOS[selected];
    this.openDialog(`<div class="campaign-screen"><header><button class="text-button" data-action="home">← Main menu</button><span>HISTORICAL CAMPAIGNS</span>${this.started?'<button class="text-button" data-action="close">Return to match</button>':''}</header><div class="campaign-heading"><span class="eyebrow">FRANCE · 1429</span><h2 id="dialog-title">The Loire Campaign</h2><p>Three original missions inspired by the relief of Orléans.</p></div><div class="campaign-map">${campaignMap()}${SCENARIO_ORDER.map((id,i)=>`<button class="map-pin pin-${i} ${id===selected?'selected':''} ${completed.includes(id)?'completed':''}" data-action="campaigns" data-kind="${id}" aria-label="Select ${SCENARIOS[id].title}">${completed.includes(id)?'✓':i+1}</button>`).join('')}</div><div class="campaign-missions">${SCENARIO_ORDER.map((id,i)=>`<button data-action="campaigns" data-kind="${id}" class="${id===selected?'active':''}"><span>${completed.includes(id)?'✓':String(i+1).padStart(2,'0')}</span><strong>${SCENARIOS[id].title}</strong><small>${completed.includes(id)?'Completed':i===0||completed.includes(SCENARIO_ORDER[i-1])?'Ready to play':'Complete the previous mission'}</small></button>`).join('')}</div><section class="mission-briefing"><div><span class="eyebrow">${mission.year.toUpperCase()} · ${mission.subtitle}</span><h3>${mission.title}</h3><p>${mission.briefing}</p><small>Original scenario layouts and narrative; the DE campaign set is not yet recreated.</small></div><button class="primary-button" data-action="launch-scenario" data-kind="${selected}" ${unlocked?'':'disabled'}>${unlocked?'Begin mission':'Mission locked'} ${icon('chevron')}</button></section></div>`,'campaigns');
  }
  startScenario(id:ScenarioId) {
    const index=SCENARIO_ORDER.indexOf(id);if(index<0||index>0&&!campaignProgress().includes(SCENARIO_ORDER[index-1]))return;
    this.beginGame(new Game(SCENARIOS[id].seed,'standard',{mode:'campaign',scenario:id}));this.toast(SCENARIOS[id].hint);
  }
  beginGame(game:Game) {
    this.game=game;this.started=true;this.paused=false;this.speed=1.7;this.accumulator=0;this.groups.clear();this.notifiedEnd=false;this.lastEvent=0;this.lastAutosave=0;this.signature='';this.renderer.zoom=window.innerWidth<=700?.75:1;
    $('#notifications').innerHTML='';$('#paused-banner').hidden=true;$('#pause-button').innerHTML=icon('pause');$('#speed-button').textContent='1.7×';
    const hero=game.state.scenario?game.get(game.state.scenario.heroId):null;
    if(hero){this.select([hero.id]);this.renderer.center(hero);}else this.centerTown();
    this.dialog.close();this.audio.unlock();this.audio.play('success');this.updateUI();
  }
  showBriefing(restart: boolean) {
    let saved = false; try { saved = !!localStorage.getItem(SAVE_KEY); } catch { /* storage can be disabled */ }
    this.openDialog(`<div class="briefing-header"><span class="briefing-seal">${icon('crown')}</span><span class="eyebrow">CROWN & CONQUEST</span>${this.started ? `<button class="icon-button dialog-close" data-action="close" aria-label="Close">${icon('close')}</button>` : ''}</div><div class="briefing-body"><button class="text-button back-home" data-action="home">← Main menu</button><span class="chapter-label">SINGLE PLAYER · LAND & SEA</span><h2 id="dialog-title">Choose your battlefield</h2><label class="mode-select">GAME MODE<select id="game-mode">${Object.entries(GAME_MODES).filter(([id])=>id!=='campaign').map(([id,m])=>`<option value="${id}">${m.name}</option>`).join('')}</select></label><p class="briefing-copy" id="mode-description">${GAME_MODES.randomMap.description}</p><div class="briefing-options match-options"><label>YOUR CIVILIZATION<select id="civilization">${Object.entries(CIVILIZATIONS).map(([key,civ]) => `<option value="${key}">${civ.name}</option>`).join('')}</select></label><label>RIVAL CIVILIZATION<select id="enemy-civilization">${Object.entries(CIVILIZATIONS).map(([key,civ]) => `<option value="${key}" ${key === 'franks' ? 'selected' : ''}>${civ.name}</option>`).join('')}</select></label><label>MAP<select id="map-type"><option value="arabia">Arabia · open land</option><option value="blackForest">Black Forest · dense woodland</option><option value="rivers">Rivers · three crossings</option><option value="coastal">Coastal · land and sea</option><option value="islands">Islands · naval crossings</option><option value="nomad">Nomad · build your first settlement</option></select></label><label>AI DIFFICULTY<select id="difficulty"><option value="relaxed">Relaxed</option><option value="standard" selected>Standard</option><option value="veteran">Veteran</option></select></label><label>START<select id="start-type"><option value="standard">Standard · 3 villagers</option><option value="settlement">Established river settlement</option></select></label><label>VICTORY<select id="victory-type"><option value="conquest">Conquest</option><option value="standard">Standard · conquest, relics, wonder</option><option value="strongholds">Destroy strongholds</option></select></label><label>POPULATION LIMIT<select id="population-limit"><option value="200">200</option><option value="100">100</option><option value="75">75</option><option value="50">50</option></select></label><label>MAP SEED<input id="seed" type="number" min="1" max="999999" value="803" /></label></div>${restart ? '<p class="restart-note">Starting a new skirmish replaces this battlefield. Save from the menu to keep your current match.</p>' : ''}<button class="primary-button begin-button" data-action="start">${icon('flag')} ${restart ? 'Start a new skirmish' : 'Begin your reign'} ${icon('chevron')}</button>${saved ? '<button class="text-button continue-button" data-action="load">Continue saved game</button>' : ''}<p class="briefing-footnote">Land and sea development build · Best with a mouse and keyboard</p></div>`, 'briefing');
  }
  updateMatchSetup() {
    const mode = $<HTMLSelectElement>('#game-mode').value as GameMode, map = $<HTMLSelectElement>('#map-type'), start = $<HTMLSelectElement>('#start-type'), victory = $<HTMLSelectElement>('#victory-type');
    const option = map.querySelector<HTMLOptionElement>('[value="nomad"]')!; option.disabled = mode !== 'randomMap';
    if (option.disabled && map.value === 'nomad') map.value = 'arabia';
    const nomad = map.value === 'nomad'; start.disabled = mode !== 'randomMap' || nomad; if (start.disabled) start.value = 'standard';
    victory.disabled = mode === 'regicide' || mode === 'suddenDeath';
    if (victory.disabled) victory.value = 'conquest';
    victory.querySelector<HTMLOptionElement>('[value="conquest"]')!.textContent = mode === 'suddenDeath' ? 'Destroy the enemy Town Center' : mode === 'regicide' ? 'Defeat the enemy King' : 'Conquest';
    const strongholds = victory.querySelector<HTMLOptionElement>('[value="strongholds"]'); if (strongholds) strongholds.disabled = nomad;
    if (nomad && victory.value === 'strongholds') victory.value = 'conquest';
    $('#mode-description').textContent = nomad ? 'Start with three scattered villagers and extra wood and stone. Explore the coast, choose a site, and build your first Town Center.' : GAME_MODES[mode].description;
  }
  startNew() {
    const difficulty = $<HTMLSelectElement>('#difficulty').value as Difficulty;
    const seedInput = Number($<HTMLInputElement>('#seed').value);
    const seed = Number.isFinite(seedInput) ? Math.max(1, Math.min(999999, Math.floor(seedInput))) : 803;
    const options: MatchOptions = { mode: $<HTMLSelectElement>('#game-mode').value as GameMode, scenario: null, civilization: $<HTMLSelectElement>('#civilization').value as Civilization, enemyCivilization: $<HTMLSelectElement>('#enemy-civilization').value as Civilization, map: $<HTMLSelectElement>('#map-type').value as MatchOptions['map'], start: $<HTMLSelectElement>('#start-type').value as MatchOptions['start'], victory: $<HTMLSelectElement>('#victory-type').value as MatchOptions['victory'], populationLimit: Number($<HTMLSelectElement>('#population-limit').value) };
    this.beginGame(new Game(seed,difficulty,options));
  }

  showMenu() {
    if (!this.started) { this.showHome(); return; }
    if (this.network.session) {
      this.openDialog(`<div class="modal-heading"><span class="eyebrow">MULTIPLAYER · ROOM ${escape(this.network.session.code)}</span><h2 id="dialog-title">The war council</h2></div><div class="menu-body"><p>The shared match continues while this menu is open. Close the menu and press Space to pause for both players.</p><button class="primary-button" data-action="close">Return to the battlefield</button><div class="menu-grid"><button data-action="tech-tree">Technology tree</button><button data-action="help">Field guide</button><button data-action="resign">Resign</button><button data-action="room-leave">Leave room</button></div><p class="menu-note">If you reload this tab, choose Multiplayer → Rejoin room. The game pauses when a player disconnects. Rooms are kept for ten minutes after both players disconnect and are lost if the server restarts.</p></div>`, 'menu'); return;
    }
    let saved = false; try { saved = !!localStorage.getItem(SAVE_KEY); } catch { /* optional storage */ }
    this.openDialog(`<div class="modal-heading"><span class="eyebrow">CROWN & CONQUEST</span><h2 id="dialog-title">The war council</h2><button class="icon-button dialog-close" data-action="close" aria-label="Close menu">${icon('close')}</button></div><div class="menu-body"><p>Your battlefield is paused while the council is open.</p><button class="primary-button" data-action="close">${icon('play')} Return to the battlefield</button><div class="menu-grid"><button data-action="save">${icon('save')}<span>Save game<small>Stored in this browser</small></span></button><button data-action="load" ${saved ? '' : 'disabled'}>${icon('load')}<span>Load game<small>Resume your last save</small></span></button><button data-action="new">${icon('flag')}<span>Main menu<small>Choose a mode or campaign</small></span></button><button data-action="help">${icon('scroll')}<span>Field guide<small>Controls & strategy</small></span></button><button data-action="tech-tree">${icon('gear')}<span>Technology tree<small>Your civilization’s upgrades</small></span></button><button data-action="resign">${icon('flag')}<span>Resign<small>Concede this match</small></span></button></div><p class="menu-note">Autosaves every 30 game seconds. One save slot per browser.<br>Battle time ${timeText(this.game.state.time)} · Map seed ${this.game.state.seed}</p></div>`, 'menu');
  }
  showHelp() {
    this.openDialog(`<div class="modal-heading"><span class="eyebrow">THE COMMANDER’S COMPANION</span><h2 id="dialog-title">A field guide</h2><button class="icon-button dialog-close" data-action="close" aria-label="Close field guide">${icon('close')}</button></div><div class="help-body"><div class="help-goal">${icon('crown')}<p><strong>Claim the Borderlands.</strong> Conquest requires eliminating enemy units and non-wall buildings. Standard also allows a Wonder or all relics held for 200 years. Strongholds mode targets Town Centers and the rival Castle.</p></div><div class="help-columns"><section><h3>Command your people</h3><dl><dt>Click / drag</dt><dd>Select a unit / group</dd><dt>Shift + click</dt><dd>Add or remove a unit</dd><dt>Double-click</dt><dd>Select visible units of one type</dd><dt>Right-click / Shift</dt><dd>Context command / queue orders</dd><dt>G / P / U</dt><dd>Garrison / patrol / unload transport</dd><dt>Q / X</dt><dd>Attack-move / stop</dd><dt>WASD / arrows</dt><dd>Pan the camera</dd><dt>Middle-drag / wheel</dt><dd>Pan / zoom</dd><dt>H / . / Z</dt><dd>Town center / idle villager / army</dd><dt>Ctrl + 1…9 / 1…9</dt><dd>Assign / recall a control group</dd><dt>Space / Esc</dt><dd>Pause / cancel placement</dd><dt>Ctrl + S / F10</dt><dd>Save / menu</dd></dl></section><section><h3>Establish your kingdom</h3><ol><li>Select villagers and right-click berries or trees. They carry resources to the nearest matching drop-off.</li><li>Select your town center to train villagers. Houses add five population spaces.</li><li>Select a villager to build. Click a command card, then a clear, explored site. Hold Shift to place several.</li><li>Build two different age-appropriate buildings and gather 500 food for Feudal Age. Castle Age costs 800 food and 200 gold; Imperial costs 1,000 food and 800 gold before civilization discounts.</li><li>Train an army at your barracks, archery range, and stable. Spears counter cavalry; rams break buildings.</li><li>Use monks to heal, convert, and collect relics. Drag walls, garrison villagers, repair damaged buildings, and research the upgrades that suit your army. Ring the Town Bell at your Town Center to shelter nearby villagers; ring again to resume their previous work.</li><li>Build a Dock across a shoreline, then train Fishing Ships. Land units board transports by right-clicking them at the shore; select the transport and right-click land to unload. Trade carts and cogs earn gold by visiting another player’s market or dock.</li></ol></section></div><p class="help-note">Touch: tap to select, then tap a target to command; drag the battlefield to pan. Use the + / − buttons to zoom. Construction hotkeys use Shift + the letter shown on the card. Select a production building and press its unit’s letter to train.</p><button class="primary-button" data-action="close">Return to the battlefield ${icon('chevron')}</button></div>`, 'help');
  }
  showTechTree(civilization:Civilization=this.game.state.players[1].civilization,filter:BuildingKind|'all'='all') {
    this.openDialog(technologyTree(this.game,civilization,filter),'tech-tree');
    requestAnimationFrame(()=>connectTechnologyTree(filter!=='all'));
  }
  showResult() {
    const victory = this.game.state.status === 'victory', player = this.game.state.players[1], scenario=this.game.state.scenario;
    if(victory&&scenario) {try{localStorage.setItem(CAMPAIGN_KEY,JSON.stringify([...new Set([...campaignProgress(),scenario.id])]));}catch{this.toast('Campaign progress could not be saved in this browser.',true);} }
    const next=scenario?SCENARIO_ORDER[SCENARIO_ORDER.indexOf(scenario.id)+1]:undefined;
    this.openDialog(`<div class="result-body"><span class="result-crown">${icon(victory ? 'crown' : 'shield')}</span><span class="eyebrow">${victory ? 'THE BORDERLANDS ARE YOURS' : 'THE BANNERS HAVE FALLEN'}</span><h2 id="dialog-title">${victory ? 'A kingdom, forged.' : 'A crown, unclaimed.'}</h2><p>${victory ? 'You have fulfilled this match’s victory condition.' : 'Your opponent has fulfilled this match’s victory condition.'}</p><div class="result-stats"><div><strong>${timeText(this.game.state.time)}</strong><small>Battle duration</small></div><div><strong>${player.kills}</strong><small>Enemies defeated</small></div><div><strong>${Math.floor(Object.values(player.gathered).reduce((a, b) => a + b, 0))}</strong><small>Resources gathered</small></div></div><button class="primary-button" data-action="${scenario?'campaigns':'new'}" data-kind="${victory&&next?next:scenario?.id??''}">${scenario?'Return to campaign map':'Return to main menu'} ${icon('chevron')}</button><button class="text-button" data-action="close">View the battlefield</button></div>`, 'result');
  }
  save(automatic = false) {
    if (this.network.session) { if (!automatic) this.toast('This shared match stays on the server. Use Multiplayer → Rejoin room after reloading this tab.'); return; }
    if (!this.started || this.game.state.status !== 'playing') return;
    try { localStorage.setItem(SAVE_KEY, this.game.serialize()); if (!automatic) { this.toast('Your chronicle has been saved in this browser.'); this.audio.play('success'); if (this.activeModal === 'menu') this.showMenu(); } }
    catch { if (!automatic) this.toast('This browser could not store the save. Check its storage permissions.', true); }
  }
  load() {
    try {
      const json = localStorage.getItem(SAVE_KEY); if (!json) { this.toast('No saved game was found.', true); return; }
      const game = Game.deserialize(json); this.game = game; this.started = true; this.paused = false; this.notifiedEnd = false;
      this.accumulator = 0; this.lastEvent = game.state.eventId - 1; this.lastAutosave = game.state.time;
      this.groups.clear(); this.placement = null; this.signature = ''; $('#notifications').innerHTML = ''; $('#paused-banner').hidden = true; $('#pause-button').innerHTML = icon('pause');
      this.centerTown(); this.dialog.close(); this.toast('Your saved chronicle has been restored.'); this.audio.play('success'); this.updateUI();
    } catch (error) { this.toast(error instanceof Error ? error.message : 'The save could not be loaded.', true); }
  }

  frame(now: number) {
    const elapsed = Math.min(.15, (now - this.lastFrame) / 1000); this.lastFrame = now; this.realTime = now / 1000;
    if (this.network.session) this.network.frame(now);
    if (!this.network.session && this.started && !this.dialog.open && !this.paused && !document.hidden && this.game.state.status === 'playing') {
      this.accumulator += elapsed * this.speed;
      while (this.accumulator >= .05) { this.game.tick(.05); this.accumulator -= .05; }
      if (this.game.state.time - this.lastAutosave >= 30) { this.save(true); this.lastAutosave = this.game.state.time; }
    } else this.accumulator = 0;
    if (!this.dialog.open) {
      const distance = 650 * elapsed;
      this.renderer.pan(((this.keys.has('d') || this.keys.has('arrowright') ? 1 : 0) - (this.keys.has('a') || this.keys.has('arrowleft') ? 1 : 0)) * distance, ((this.keys.has('s') || this.keys.has('arrowdown') ? 1 : 0) - (this.keys.has('w') || this.keys.has('arrowup') ? 1 : 0)) * distance);
    }
    let placement = null;
    if (this.placement) { const point = this.placementAt(this.renderer.screenToWorld(this.mouse.x, this.mouse.y)); placement = { ...point, kind: this.placement, valid: !this.game.canPlace(this.placement, point.x, point.y) }; }
    this.renderer.draw(this.game, { selected: this.selected, hover: this.hover, placement, drag: this.drag, marker: this.marker, showHealth: this.keys.has('alt') }, this.realTime);
    this.renderer.canvas.classList.toggle('command-cursor', !!this.placement || this.attackMove || this.forceMove || !!this.commandMode);
    this.renderer.canvas.classList.toggle('hover-cursor', this.hover !== null);
    if (now - this.lastUI > 150) { this.updateUI(); this.lastUI = now; }
    if (this.started && this.game.state.status !== 'playing' && !this.notifiedEnd) { this.notifiedEnd = true; this.showResult(); }
    requestAnimationFrame(time => this.frame(time));
  }

  updateUI() {
    const { state } = this.game, player = state.players[1];
    for (const resource of ['food', 'wood', 'gold', 'stone'] as Resource[]) {
      const amount = Math.floor(player.resources[resource]), label = `${RESOURCE_NAMES[resource]}: ${amount.toLocaleString()}`, el = $(`#resource-${resource}`);
      el.textContent = window.innerWidth <= 560 && amount >= 10000 ? compactResource.format(amount) : amount.toLocaleString();
      el.closest<HTMLElement>('.resource')!.title = label; el.setAttribute('aria-label', label);
      const workers = this.game.units(1).filter(u => {
        if (!['villager','fishingShip'].includes(u.kind)) return false;
        if (u.order.type === 'return') return u.carryKind === resource;
        if (u.order.type !== 'gather') return false;
        const target = this.game.get(u.order.target); return target?.entity === 'resource' ? target.resource === resource : target?.entity === 'building' && ['farm','fishTrap'].includes(target.kind) && resource === 'food';
      }).length;
      $(`#workers-${resource}`).textContent = `${workers}`;
    }
    $('#population').innerHTML = `${this.game.population(1)} <em>/ ${this.game.capacity(1)}</em>`;
    $('.population').classList.toggle('at-capacity', this.game.reservedPopulation(1) >= this.game.capacity(1));
    $('#age-name').textContent = AGE_NAMES[player.age - 1];
    const ageKey = ['dark','feudal','castle','imperial'][player.age - 1];
    if ($('#age-numeral').dataset.age !== `${ageKey}:${deUI.revision}`) {
      $('#age-numeral').dataset.age = `${ageKey}:${deUI.revision}`;
      $('#age-numeral').innerHTML = deUI.image('age:'+ageKey,['I','II','III','IV'][player.age-1]);
      deUI.hydrate($('#age-numeral'));
    }
    $('#player-label').textContent = `1: You (${CIVILIZATIONS[player.civilization].name})`;
    $('#enemy-label').textContent = `2: Computer (${CIVILIZATIONS[state.players[2].civilization].name})`;
    $('#clock').textContent = timeText(state.time); $('#difficulty-label').textContent = `${state.difficulty[0].toUpperCase() + state.difficulty.slice(1)} skirmish`;
    $('.campaign-title>span:nth-child(2)').textContent = CIVILIZATIONS[player.civilization].name.toUpperCase();
    $('.campaign-type').textContent = (this.network.session ? 'Multiplayer · ' : '') + GAME_MODES[state.options.mode].name;
    if (this.network.session) {
      const self = this.network.room?.seats.find(s => s.owner === this.network.session!.owner), rival = this.network.room?.seats.find(s => s.owner !== this.network.session!.owner);
      $('#player-label').textContent = `${self?.name ?? 'You'} (${CIVILIZATIONS[player.civilization].name})`;
      $('#enemy-label').textContent = `${rival?.name ?? 'Opponent'} (${CIVILIZATIONS[state.players[2].civilization].name})`;
      $('#difficulty-label').textContent = this.network.connection === 'connected' ? `Room ${this.network.session.code}` : 'Reconnecting…';
    }
    const scenario = state.scenario ? SCENARIOS[state.scenario.id] : null;
    $('#objective-body>.eyebrow').textContent = scenario ? scenario.year.toUpperCase() : GAME_MODES[state.options.mode].name.toUpperCase();
    $('#objective-body>h1').textContent = scenario ? scenario.title : state.options.mode === 'regicide' ? 'Protect the crown' : state.options.mode === 'suddenDeath' ? 'Protect your Town Center' : state.options.mode === 'deathMatch' ? 'Empires at war' : 'A kingdom begins';
    $('#objective-body>p').textContent = scenario ? scenario.hint : state.options.mode === 'regicide' ? 'Your King must survive. Find and defeat the enemy King.' : state.options.mode === 'suddenDeath' ? 'Losing your Town Center ends the match. You cannot build another.' : 'Gather your people. Build your empire.';
    $('.minimap-header>span:first-child').textContent = state.options.start === 'settlement' ? 'THE BORDERLANDS' : state.options.map === 'blackForest' ? 'BLACK FOREST' : state.options.map.toUpperCase();
    $('.minimap-header>span:last-child').textContent = `${state.size} × ${state.size}`;
    $('#zoom-label').textContent = `${Math.round(this.renderer.zoom * 100)}%`;
    $('#idle-count').textContent = `${this.game.units(1).filter(u => u.kind === 'villager' && u.order.type === 'idle').length}`;
    $('#player-score').textContent = `${Math.floor(this.game.population(1) * 10 + this.game.buildings(1).length * 20 + Object.values(player.resources).reduce((a, b) => a + b, 0) / 10)}`;
    const visibleEnemies = this.game.units(2).filter(u => !u.garrisonedIn && this.game.isVisible(u)).length;
    $('#enemy-score').textContent = visibleEnemies ? `${visibleEnemies} seen` : '—';
    const objectives = state.options.mode === 'suddenDeath' ? [
      { text: 'Keep your Town Center standing', done: this.game.buildings(1).some(b => b.kind === 'townCenter') },
      { text: 'Destroy the enemy Town Center', done: state.status === 'victory' },
    ] : this.network.session ? [{ text: state.options.mode === 'regicide' ? 'Keep your King alive and defeat the enemy King' : state.options.victory === 'standard' ? 'Win by conquest, relics, or Wonder' : 'Eliminate the rival civilization', done: state.status === 'victory' }] : state.scenario ? scenarioObjectives(this.game) : state.options.mode === 'regicide' ? [{text:'Keep your King alive',done:this.game.units(1).some(u=>u.kind==='king')},{text:'Defeat the enemy King',done:!this.game.units(2).some(u=>u.kind==='king')}] : [
      { text: 'Put your villagers to work', done: Object.values(player.gathered).reduce((a, b) => a + b, 0) >= 20 },
      { text: 'Advance to the Feudal Age', done: player.age >= 2 },
      { text: 'Reach the Imperial Age', done: player.age >= 4 },
      { text: state.options.victory === 'strongholds' ? 'Destroy the rival strongholds' : state.options.victory === 'standard' ? 'Conquest, relics, or Wonder' : 'Eliminate the rival civilization', done: state.status === 'victory' },
    ];
    if (state.options.victory === 'standard' && !['campaign', 'regicide', 'suddenDeath'].includes(state.options.mode)) {
      const duration = state.observedVictoryDuration ?? standardVictoryDuration(state);
      for (const owner of [1, 2] as const) for (const kind of ['wonder', 'relic'] as const) {
        const elapsed = state.victoryTimers[owner][kind];
        if (elapsed > 0) objectives.push({ text: `${owner === 1 ? 'Your' : 'Opponent’s'} ${kind === 'wonder' ? 'Wonder' : 'relic'} victory: ${Math.max(0, Math.ceil((duration - elapsed) / 5))} years remaining`, done: elapsed >= duration });
      }
    }
    $('#objective-list').innerHTML = objectives.map((o, i) => `<li class="${o.done ? 'complete' : ''}"><span>${o.done ? icon('check') : `${i + 1}`}</span>${o.text}</li>`).join('');
    for (const id of this.selected) { const entity = this.game.get(id); if (!entity || !this.game.isSelectable(entity)) this.selected.delete(id); }
    const selected = this.firstSelected();
    if (typeof this.commandMode === 'object') {
      const unit = this.game.get(this.commandMode.unitId);
      if (this.selected.size !== 1 || selected?.entity !== 'unit' || selected.id !== this.commandMode.shipId || selected.owner !== 1 || unit?.entity !== 'unit' || unit.owner !== 1 || unit.hp <= 0 || unit.garrisonedIn !== selected.id || !selected.cargo.includes(unit.id)) this.commandMode = undefined;
    }
    const selectedPlayer = selected && selected.entity !== 'resource' ? state.players[selected.owner] : null;
    const signature = JSON.stringify({ relicRate: selected?.entity==='building'&&selected.kind==='monastery'&&selected.owner===1 ? state.observedRelicGoldRate ?? relicGoldRate(state,1) : null, spies: selected?.entity==='building'&&selected.kind==='castle'&&state.options.mode!=='regicide'&&!player.techs.includes('spies')?this.game.cost('tech','spies').gold:null, resourceDead:selected?.entity==='resource'&&isAnimalCarcass(selected), art:deUI.revision ? 0 : deAssets.revision, ui:deUI.revision, ids: [...this.selected].map(id => { const e = this.game.get(id); return [id, e?.kind, e?.owner ?? 0]; }), kind: selected?.kind, ownerAge: selectedPlayer?.age, ownerTechs: selectedPlayer?.techs, tab: this.tab, age: player.age, techs: player.techs, research: player.research, done: selected?.entity === 'building' ? [selected.progress === 1, selected.garrison.length, selected.rallyTarget === selected.id, selected.attackTarget, selected.gateLocked, selected.autoReseed, selected.relics.length, selected.bellRinging] : selected?.entity === 'unit' ? [selected.stance, selected.formation, selected.garrisonedIn, selected.cargo.length,selected.packed,selected.militaryKills,selected.observedCombat] : true, market: selected?.entity === 'building' && selected.kind === 'market' ? state.market : null, status: state.status });
    if (signature !== this.signature) { this.signature = signature; this.renderSelection(selected); this.renderActions(selected); deUI.hydrate(); }
    if (selected && selected.entity !== 'resource') {
      const hp = $('#selected-hp'); if (hp) hp.textContent = `${Math.ceil(selected.hp)} / ${selected.maxHp}`;
      const shots = $('#selected-projectiles'); if (shots && selected.entity === 'building') shots.textContent = String(buildingVolley(selected, state));
      const bar = $('#selected-health-fill'); if (bar) bar.style.width = `${Math.max(0, selected.hp / selected.maxHp) * 100}%`;
      const order = $('#selected-status'); if (order) order.textContent = selected.owner === 2 ? selected.entity === 'building' ? selected.progress < 1 ? `Constructing · ${Math.floor(selected.progress * 100)}%` : 'Enemy building' : 'Enemy unit' : selected.entity === 'building' ? selected.progress < 1 ? `Constructing · ${Math.floor(selected.progress * 100)}%` : selected.queue.length ? `Producing · ${selected.queue.length} queued` : ['farm','fishTrap'].includes(selected.kind) ? `${Math.floor(selected.amount)} food remaining` : selected.attackTarget ? 'Focusing selected enemy' : 'Ready for your command' : this.unitStatus(selected);
      if (order && selected.entity === 'building' && selected.owner === 1 && (selected.garrison.length || selected.rallyTarget === selected.id && canHoldProduction(selected.kind))) order.textContent += ` · ${selected.garrison.length} / ${garrisonCapacity(selected.kind, state.players[selected.owner])} garrisoned`;
      if (order && selected.entity === 'building' && selected.owner === 1 && selected.bellRinging) order.textContent += ' · Town Bell ringing';
      if (order && selected.entity === 'building' && selected.owner === 1 && selected.kind === 'monastery' && selected.relics.length) order.textContent = `${selected.queue.length ? `Producing · ${selected.queue.length} queued · ` : ''}${selected.relics.length} ${selected.relics.length === 1 ? 'relic' : 'relics'} · ${(selected.relics.length * (state.observedRelicGoldRate ?? relicGoldRate(state, 1))).toFixed(2)} gold per game second`;
      if (order && selected.entity === 'unit' && selected.owner === 1) {
        const charge = unitCharge(selected.kind, state.players[selected.owner]);
        if (charge) order.textContent += (selected.charge ?? charge.maximum) >= charge.maximum ? ' · Charge ready' : ` · Charge ${Math.floor((selected.charge ?? 0) / charge.maximum * 100)}%`;
      }
    } else if (selected?.entity === 'resource') { const amount = $('#selected-status'); if (amount) amount.textContent = selected.kind === 'relic' ? 'Collect with a monk' : `${Math.ceil(selected.amount)} ${RESOURCE_NAMES[selected.resource].toLowerCase()} remaining${selected.kind === 'sheep' && selected.owner === 1 && selected.hp! > 0 ? selected.destination ? ' · Moving' + (selected.herdQueue?.length ? ` · ${selected.herdQueue.length} queued` : '') : ' · Idle' : ''}`; }
    this.renderGarrison(selected); this.updateGroupHealth(); this.updateCommandAvailability(); this.renderQueue(selected); this.renderGlobalQueue();
    if (!$('#command-tooltip').hidden && this.tooltipButton?.isConnected) this.showCommandTooltip(this.tooltipButton);
    const grid = $('#action-grid'); $('.command-scroll-hint').hidden = grid.scrollHeight <= grid.clientHeight + 2;
    const hint = $('#placement-hint');
    hint.hidden = !this.placement && !this.attackMove && !this.forceMove && !this.commandMode;
    const passenger = typeof this.commandMode === 'object' ? this.game.get(this.commandMode.unitId) : undefined;
    hint.innerHTML = this.placement ? `${icon('hammer')} Place ${BUILDINGS[this.placement].name.toLowerCase()} <span>Click or drag walls · Shift to queue · Esc to cancel</span>` : passenger?.entity === 'unit' ? `${icon('arrow')} Unload ${UNITS[passenger.kind].name} <span>Choose a reachable shore · Shift to queue · Esc to cancel</span>` : `${icon(this.attackMove ? 'sword' : 'arrow')} ${this.commandMode ?? (this.attackMove ? 'Attack-move' : this.forceMove && selected?.entity === 'building' ? 'Set rally point' : 'Move')} <span>Click or tap a destination · Esc to cancel</span>`;
    for (const event of state.events.filter(e => e.id > this.lastEvent && (e.owner ?? 1) === 1)) {
      this.lastEvent = event.id;
      if (!this.started) continue;
      const el = document.createElement('div'); el.className = `notification ${event.type}`; el.innerHTML = `${icon(event.type === 'battle' ? 'sword' : event.type === 'success' ? 'check' : 'flag')}<span>${escape(event.text)}</span>`;
      $('#notifications').append(el); while ($('#notifications').children.length > 3) $('#notifications').firstElementChild?.remove();
      window.setTimeout(() => el.remove(), event.type === 'battle' ? 11000 : 6500);
      if (event.type === 'success') this.audio.play('success');
    }
  }

  unitStatus(unit: Unit) {
    const order = unit.order;
    if (unit.shelter) return unit.shelter.returning ? 'Waiting for a free exit to resume work' : unit.garrisonedIn ? 'Sheltered by the Town Bell' : 'Responding to the Town Bell';
    if (unit.garrisonedIn) { const host=this.game.get(unit.garrisonedIn); return host?.entity === 'unit' ? 'Aboard carrier' : host?.entity === 'building' && garrisonHealRate(host.kind, this.game.state.players[host.owner]) > 0 ? 'Garrisoned · healing' : 'Garrisoned'; }
    if (UNITS[unit.kind].cargo) return `${unit.cargo.length} / ${cargoCapacity(unit.kind,this.game.state.players[unit.owner])} passengers · ${order.type}`;
    if (order.type === 'trade') return order.returning ? order.loaded > 0 ? `Returning with ${order.loaded} gold` : `Returning to home ${unit.kind === 'tradeCog' ? 'dock' : 'market'}` : 'Traveling to trading partner';
    if (order.type === 'board') return 'Boarding carrier';
    if (order.type === 'attackGround') return 'Bombarding ground';
    if (order.type === 'pack' || order.type === 'unpack') return `${order.type === 'pack' ? 'Packing' : 'Deploying'} · ${Math.min(100,Math.floor(unit.work / trebuchetSetupTime(this.game.state.players[unit.owner]) * 100))}%`;
    if (unit.kind === 'trebuchet' && order.type === 'idle') return unit.packed ? 'Packed · ready to move' : 'Deployed · ready to fire';
    if (isMonk(unit.kind)) return `${unit.relicId ? 'Carrying relic · ' : ''}${order.type} · ${Math.floor(unit.faith)}% faith`;
    if (order.type === 'idle') return 'Awaiting orders';
    if (order.type === 'gather') {
      const source = this.game.get(order.target);
      if (source?.entity === 'building' && ['farm', 'fishTrap'].includes(source.kind) && source.autoReseed && source.progress === 1 && source.amount <= 0)
        return 'Waiting for wood to reseed';
      return `Gathering ${RESOURCE_NAMES[unit.carryKind].toLowerCase()} · carrying ${Math.floor(unit.carrying)}`;
    }
    if (order.type === 'return') return `Delivering ${Math.floor(unit.carrying)} ${unit.carryKind}`;
    if (order.type === 'build') return 'Constructing a building';
    if (order.type === 'attack') return 'Engaging the enemy';
    return order.type === 'attackMove' ? 'Advancing with weapons ready' : 'On the move';
  }

  renderSelection(entity?: Entity) {
    const el = $('#selection-content');
    el.classList.remove('multi-selection');
    if (!entity) {
      el.innerHTML = `<div class="empty-selection"><h2>No selection</h2><p>Click a unit or building to view its commands.</p></div>`; return;
    }
    if (entity.entity === 'resource') {
      el.innerHTML = `<div class="selection-heading"><span class="eyebrow">Resource</span><h2>${NODE_NAMES[entity.kind]}</h2></div><div class="resource-detail">${icon(entity.resource)}<div><strong>${entity.kind === 'relic' ? 'Monastery treasure' : isAnimalCarcass(entity) ? 'Carcass' : entity.kind === 'sheep' ? 'Herdable food' : RESOURCE_NAMES[entity.resource] + ' source'}</strong><p id="selected-status">${Math.floor(entity.amount)} remaining</p></div></div><p class="selection-description">${entity.kind === 'relic' ? 'Right-click with a monk to collect and deliver to a Monastery.' : isAnimalCarcass(entity) ? 'Select a villager and right-click to gather food before it decays.' : entity.kind === 'deepFish' || entity.kind === 'shoreFish' ? 'Right-click with a fishing ship. Shore fish can also be gathered by villagers.' : entity.kind === 'sheep' ? entity.owner === 1 ? 'Right-click to herd. Shift queues destinations; X stops movement. Villagers gather its food.' : 'Bring a unit close to claim this sheep, then select it to herd.' : entity.kind === 'deer' ? 'Deer flee from nearby units. Approach from behind to push them toward your hunters. Select a villager and right-click to hunt.' : 'Select a villager and right-click to gather.'}</p>`; return;
    }
    const def = entity.entity === 'building' ? BUILDINGS[entity.kind] : UNITS[entity.kind];
    const name = entity.entity === 'building' ? buildingName(entity.kind,this.game.state.players[entity.owner]) : def.name;
    const units = [...this.selected].map(id => this.game.get(id)).filter((e): e is Unit => e?.entity === 'unit');
    if (units.length > 1) {
      el.classList.add('multi-selection');
      el.innerHTML = `<div class="selection-heading"><span class="eyebrow">${this.network.session ? entity.owner === 1 ? 'You' : escape(this.network.room?.seats.find(s => s.owner !== this.network.session!.owner)?.name ?? 'Opponent') : entity.owner === 1 ? '1: You' : '2: Computer'} · ${CIVILIZATIONS[this.game.state.players[entity.owner].civilization].name}</span><h2>${units.length} units selected</h2></div><div class="group-units" aria-label="Selected units; scroll for all portraits">${units.map(u => `<button data-action="select-one" data-kind="${u.id}" data-unit-id="${u.id}"><span class="group-portrait">${deUI.image('unit:'+u.kind,icon(unitIcon[u.kind]))}</span><span class="group-health" role="meter" aria-label="Health" aria-valuemin="0"><i></i></span></button>`).join('')}</div>`;
      return;
    }
    const stats = { ...(entity.entity === 'unit' ? unitStats(entity.kind, this.game.state.players[entity.owner], entity) : buildingStats(entity.kind, this.game.state.players[entity.owner])), ...entity.observedCombat };
    el.innerHTML = `<div class="selection-heading"><span class="eyebrow">${this.network.session ? entity.owner === 1 ? 'You' : escape(this.network.room?.seats.find(s => s.owner !== this.network.session!.owner)?.name ?? 'Opponent') : entity.owner === 1 ? '1: You' : '2: Computer'} · ${CIVILIZATIONS[this.game.state.players[entity.owner].civilization].name}</span><h2>${name}<span class="owner-dot ${entity.owner === 1 ? 'blue' : 'red'}"></span></h2></div><div class="selection-detail"><div class="portrait-frame">${deUI.image(`${entity.entity}:${entity.kind}`, `<img src="${portrait(entity.kind, entity.owner,entity.entity === 'building' ? buildingLevel(entity.kind,this.game.state.players[entity.owner]) : 0,this.game.state.players[entity.owner].civilization,this.game.state.players[entity.owner].age)}" alt="${def.name}" />`)}</div><div class="selection-stats"><div class="health-label">${icon('shield')}<span id="selected-hp">${Math.ceil(entity.hp)} / ${entity.maxHp}</span></div><div class="health-track"><span id="selected-health-fill" style="width:${entity.hp / entity.maxHp * 100}%"></span></div><span id="selected-status"></span><div class="combat-stats">${stats.attack ? `<span title="Attack">${icon('sword')} ${stats.attack}</span>` : ''}<span title="Armor">${icon('shield')} ${stats.armor}/${stats.pierceArmor}</span>${stats.range ? `<span title="Range">${icon('target')} ${stats.range}</span>` : ''}${entity.entity === 'building' && entity.owner === 1 && stats.attack ? `<span title="Projectiles per volley" aria-label="Projectiles per volley">${icon('arrow')} <b id="selected-projectiles">${buildingVolley(entity, this.game.state)}</b></span>` : ''}</div></div></div>`;
  }

  updateGroupHealth() {
    $('.selection-panel').querySelectorAll<HTMLButtonElement>('[data-unit-id]').forEach(button => {
      const unit = this.game.get(Number(button.dataset.unitId)); if (unit?.entity !== 'unit') return;
      const health = Math.max(0, Math.ceil(unit.hp)), fraction = Math.max(0, Math.min(1, unit.hp / unit.maxHp));
      const label = button.dataset.action === 'unload-one' ? `Unload ${UNITS[unit.kind].name}: ${health} / ${unit.maxHp} HP. Choose a shore.` : button.dataset.action === 'release-one' ? `Release ${UNITS[unit.kind].name}: ${health} / ${unit.maxHp} HP.` : `${UNITS[unit.kind].name}: ${health} / ${unit.maxHp} HP. Select this unit.`;
      button.title = label; button.setAttribute('aria-label', label);
      if (button.dataset.action === 'unload-one') button.setAttribute('aria-pressed', String(typeof this.commandMode === 'object' && this.commandMode.unitId === unit.id));
      button.dataset.health = fraction < 1/3 ? 'low' : fraction < 2/3 ? 'medium' : 'high';
      const meter = button.querySelector<HTMLElement>('.group-health')!;
      meter.setAttribute('aria-valuenow', String(health)); meter.setAttribute('aria-valuemax', String(unit.maxHp));
      meter.firstElementChild!.setAttribute('style', `width:${fraction * 100}%`);
    });
  }

  renderGarrison(entity?: Entity) {
    const el = $('#garrison-units');
    if (!entity || entity.entity === 'resource' || entity.owner !== 1 || this.selected.size !== 1) { el.innerHTML = ''; el.dataset.garrison = ''; return; }
    const ids = entity.entity === 'building' ? entity.garrison : UNITS[entity.kind].cargo ? entity.cargo : [];
    const units = ids.map(id => this.game.get(id)).filter((u): u is Unit => u?.entity === 'unit' && u.hp > 0 && u.owner === 1 && u.garrisonedIn === entity.id);
    if (!units.length) { el.innerHTML = ''; el.dataset.garrison = ''; return; }
    const capacity = entity.entity === 'building' ? garrisonCapacity(entity.kind, this.game.state.players[1]) : cargoCapacity(entity.kind, this.game.state.players[1]);
    const signature = `${deUI.revision}:${entity.id}:${capacity}:` + units.map(u => `${u.id}:${u.kind}`).join('|');
    if (el.dataset.garrison === signature) return;
    el.dataset.garrison = signature;
    const ship = entity.entity === 'unit' && entity.kind === 'transportShip';
    el.setAttribute('aria-label', ship ? 'Passengers; select a portrait then choose a shore to unload that unit' : 'Garrisoned units; select a portrait to release that unit');
    el.innerHTML = `<span class="garrison-label">${ship ? 'Passengers' : 'Garrison'}<strong>${units.length} / ${capacity}</strong></span><div class="garrison-portraits">${units.map(u => `<button class="garrison-unit" data-action="${ship ? 'unload-one' : 'release-one'}" data-kind="${u.id}" data-unit-id="${u.id}"><span class="group-portrait">${deUI.image('unit:'+u.kind,icon(unitIcon[u.kind]))}</span><span class="group-health" role="meter" aria-label="Health" aria-valuemin="0"><i></i></span></button>`).join('')}</div>`;
    deUI.hydrate(el);
  }

  commandCard(action: string, kind: string, label: string, description: string, glyph: string, cost: Cost = {}, hotkey = '', extra = '') {
    const key = action === 'treason' ? 'tech:spies' : action === 'train' ? `unit:${kind}` : action === 'build' ? `building:${kind}` : action === 'research' ? `tech:${kind}` : (action.startsWith('trade-') || action === 'tribute') ? `resource:${kind}` : '';
    const fallback = action === 'build' || action === 'train' ? `<img src="${portrait(kind as UnitKind | BuildingKind,1,0,this.game.state.players[1].civilization,this.game.state.players[1].age)}" alt=""/>` : icon(action === 'formation' ? `formation-${kind}` : action === 'stance' ? `stance-${kind}` : glyph);
    return `<button class="command-card ${extra}" data-action="${action}" data-kind="${kind}" data-description="${escape(description)}" data-hotkey="${escape(hotkey)}" title="${escape(label + ' — ' + description)}" aria-label="${escape(label)}">${hotkey ? `<kbd>${hotkey}</kbd>` : ''}<span class="command-art">${key ? deUI.image(key,fallback) : fallback}</span><span class="command-name">${label}</span><span class="command-cost">${costHTML(cost)}</span><span class="command-lock" hidden></span></button>`;
  }

  showCommandTooltip(button: HTMLButtonElement) {
    if (this.tooltipButton !== button) this.tooltipButton?.removeAttribute('aria-describedby');
    this.tooltipButton = button; button.setAttribute('aria-describedby', 'command-tooltip');
    const tooltip = $('#command-tooltip'), reason = button.querySelector<HTMLElement>('.command-lock');
    const content = `<strong>${escape(button.getAttribute('aria-label')!)}${button.dataset.hotkey ? `<kbd>${escape(button.dataset.hotkey)}</kbd>` : ''}</strong><div class="tooltip-cost">${button.querySelector('.command-cost')?.innerHTML ?? ''}</div><p>${escape(button.dataset.description ?? '')}</p>${reason && !reason.hidden ? `<p class="tooltip-requirement">${escape(reason.textContent ?? '')}</p>` : ''}${button.dataset.queueWait ? `<p class="tooltip-requirement">${escape(button.dataset.queueWait)}</p>` : ''}`;
    if (content !== this.tooltipContent) { this.tooltipContent = content; tooltip.innerHTML = content; deUI.hydrate(tooltip); }
    tooltip.hidden = false;
    tooltip.style.bottom = `${window.innerHeight - $('.command-deck').getBoundingClientRect().top + 8}px`;
  }

  renderActions(entity?: Entity) {
    $('#command-tooltip').hidden = true;
    const tabs = $('#action-tabs'), grid = $('#action-grid'), player = this.game.state.players[1], civ = CIVILIZATIONS[player.civilization];
    const workers = this.selectedUnits().some(u => ['villager','fishingShip'].includes(u.kind));
    const ownedBuilding = entity?.entity === 'building' && entity.owner === 1;
    tabs.innerHTML = (workers ? `<button class="deck-tab ${this.tab === 'commands' ? 'active' : ''}" data-action="tab" data-kind="commands">Orders</button><button class="deck-tab ${this.tab === 'build' ? 'active' : ''}" data-action="tab" data-kind="build">Build</button>` : ownedBuilding ? `<button class="deck-tab ${this.tab !== 'research' && this.tab !== 'tribute' ? 'active' : ''}" data-action="tab" data-kind="commands">Production</button><button class="deck-tab ${this.tab === 'research' ? 'active' : ''}" data-action="tab" data-kind="research">Research</button>${entity?.kind==='market'&&entity.progress===1?`<button class="deck-tab ${this.tab==='tribute'?'active':''}" data-action="tab" data-kind="tribute">Tribute</button>`:''}` : '<span class="deck-title">Commands</span>');
    $('#action-caption').textContent = workers && this.tab === 'build' ? 'Scroll for buildings · Shift queues construction' : ownedBuilding ? 'Right-click enemy to focus fire, or ground to rally' : 'Shift queues orders';
    grid.className = workers && this.tab === 'build' ? 'building-grid' : '';
    if (entity?.entity === 'resource' && entity.kind === 'sheep' && entity.owner === 1 && entity.hp! > 0 && entity.amount > 0) {
      $('#action-caption').textContent = 'Right-click to herd · Shift queues destinations';
      grid.innerHTML = this.commandCard('move', '', 'Move', 'Click a destination. Shift queues another destination.', 'arrow') + this.commandCard('stop', '', 'Stop', 'Stop herding and clear queued destinations.', 'shield', {}, 'X'); return;
    }
    if (!entity || entity.entity === 'resource' || entity.owner === 2) {
      grid.innerHTML = this.commandCard('town', '', 'Town Center', 'Return to your settlement.', 'crown', {}, 'H') + this.commandCard('idle', '', 'Idle villagers', 'Find an idle worker.', 'idle', {}, '.') + this.commandCard('army', '', 'Select army', 'Select military units.', 'sword', {}, 'Z') + this.commandCard('help', '', 'Field guide', 'Controls and strategy.', 'scroll', {}, '?'); return;
    }
    if (workers && this.tab === 'build') {
      grid.innerHTML = (Object.keys(BUILDINGS) as BuildingKind[]).filter(kind => this.selectedUnits().some(u => u.kind === (BUILDINGS[kind].builder ?? 'villager'))).map(kind => { const d = BUILDINGS[kind]; return this.commandCard('build', kind, buildingName(kind,player), `${d.description} Build time: ${Math.round(d.buildTime / constructionRate(kind, player, d.builder ?? 'villager') * 10) / 10}s with one builder. Shift+${d.hotkey}.`, buildingIcon[kind], this.game.cost('building', kind), d.hotkey); }).join(''); return;
    }
    if (entity.entity === 'building') {
      if (entity.progress < 1) { grid.innerHTML = `<div class="construction-message">${icon('hammer')}<div><strong>Under construction</strong><p>Assign villagers to finish this ${BUILDINGS[entity.kind].name}. Additional builders work with diminishing returns.</p></div></div>` + this.commandCard('delete','','Cancel building','Refund the unfinished portion.','close'); return; }
      if(entity.kind==='market'&&this.tab==='tribute'){
        grid.classList.add('tribute-grid');
        const name=this.network.session?this.network.room?.seats.find(s=>s.owner!==this.network.session!.owner)?.name??'Opponent':'Computer';
        const recipient=`${name} (${CIVILIZATIONS[this.game.state.players[2].civilization].name})`,amount=this.tributeAmount,cost=this.game.tributeCost(amount),fee=Math.round(tributeRate(player)*100);
        $('#action-caption').textContent='The recipient receives the full amount';
        grid.innerHTML=`<div class="tribute-summary"><strong>Send to ${escape(recipient)}</strong><span>Opponent · ${fee}% tribute fee</span><label>Amount <select id="tribute-amount" aria-label="Tribute amount"><option value="100" ${amount===100?'selected':''}>100</option><option value="500" ${amount===500?'selected':''}>500</option></select></label></div>`+
          (['food','wood','gold','stone'] as const).map(resource=>this.commandCard('tribute',resource,`Send ${amount} ${resource}`,`${recipient} receives ${amount} ${resource}. You pay ${cost} ${resource}, including a ${cost-amount} tribute fee.`,resource,{[resource]:cost})).join('');return;
      }
      let html = '';
      if (this.tab === 'research') {
        for (const tech of Object.keys(TECHS) as Tech[]) {
          const d = TECHS[tech];
          if (tech==='spies'&&this.game.state.options.mode==='regicide' || d.legacy || d.building !== entity.kind || player.techs.includes(tech) || civ.unavailable.includes(tech) || d.civilization && d.civilization !== player.civilization) continue;
          html += this.commandCard('research', tech, d.name, `${d.description} Research time: ${Math.round(researchTime(tech, player) * 10) / 10}s.`, 'gear', this.game.cost('tech', tech), '', 'technology-card');
        }
      } else {
        for (const base of Object.keys(UNITS) as UnitKind[]) {
          if (UNITS[base].scenarioOnly || UNITS[base].base || !unitHasProducer(base, entity.kind) || civ.unavailableUnits.includes(base) || UNITS[base].civilization && UNITS[base].civilization !== player.civilization) continue;
          const kind = resolvedUnit(base, player), d = UNITS[kind];
          html += this.commandCard('train', kind, `Train ${d.name.toLowerCase()}`, `${d.description} Training time: ${Math.round(d.trainTime / productionRate(entity.kind, this.game.state.players[entity.owner], 'unit', kind) * 10) / 10}s.`, unitIcon[kind], this.game.cost('unit',kind), d.hotkey);
        }
        if (entity.kind === 'townCenter') {
          const age: Tech | null = player.age === 1 ? 'feudal' : player.age === 2 ? 'castleAge' : player.age === 3 ? 'imperialAge' : null;
          if (age) html += this.commandCard('research',age,TECHS[age].name,TECHS[age].description,'crown',this.game.cost('tech',age),'','technology-card');
          if (!player.techs.includes('loom')) html += this.commandCard('research','loom','Loom',TECHS.loom.description,'shield',this.game.cost('tech','loom'),'','technology-card');
          html += this.commandCard('town-bell','',entity.bellRinging ? 'Return villagers to work' : 'Ring Town Bell',entity.bellRinging ? 'Release villagers recalled by this Town Center and resume their previous tasks. Blocked exits wait until clear.' : 'Recall nearby villagers to available Town Centers, towers and Castles within 25 tiles. Ring again to resume their work.','bell');
        }
        if (entity.kind === 'market') for (const r of ['food','wood','stone'] as const) {
          html += this.commandCard('trade-buy',r,`Buy 100 ${r}`,`Spend ${this.game.marketPrice(r,true)} gold. Market prices change after every trade.`,'gold',{gold:this.game.marketPrice(r,true)}) + this.commandCard('trade-sell',r,`Sell 100 ${r}`,`Receive ${this.game.marketPrice(r,false)} gold.`,r,{[r]:100});
        }
        if (canHoldProduction(entity.kind)) html += this.commandCard('hold-production','',entity.rallyTarget === entity.id ? 'Train outside' : 'Train inside',entity.rallyTarget === entity.id ? 'Send future recruits outside. Units already inside stay until you release them.' : `Keep new recruits inside, up to ${garrisonCapacity(entity.kind, this.game.state.players[1])} units. When full, recruits appear outside if an exit is free. You can also right-click this building to set its rally point inside.`, 'castle');
        if (BUILDINGS[entity.kind].garrison) html += this.commandCard('move','','Set rally point','Choose a destination for newly trained or released units.','flag') + this.commandCard('ungarrison','',`Ungarrison (${entity.garrison.length})`,'Release units through free exits and follow the current rally point. Blocked units stay inside.','arrow');
        if (isGate(entity.kind)) html += this.commandCard('gate','',entity.gateLocked ? 'Unlock gate' : 'Lock gate','Control friendly passage.','shield');
        if (entity.kind === 'farm' || entity.kind === 'fishTrap') html += this.commandCard('reseed','',entity.autoReseed ? 'Auto-reseed: on' : 'Auto-reseed: off',`Reseeding costs ${this.game.cost('building',entity.kind,entity.owner).wood} wood.`,'food');
        html += this.commandCard('delete','','Delete building','Remove the selected building.','close',{},'Del');
      }
      if(entity.kind==='castle'&&this.game.state.options.mode==='regicide')html+=this.commandCard('treason','','Treason',`Reveal enemy Kings with flashing minimap markers for ${TREASON_SECONDS} seconds. Each use costs ${TREASON_GOLD} gold.`,'target',{gold:TREASON_GOLD});
      grid.innerHTML = html || `<div class="construction-message">${icon(buildingIcon[entity.kind])}<div><strong>${BUILDINGS[entity.kind].name}</strong><p>${this.tab === 'research' ? 'No further technologies are available here for this civilization.' : BUILDINGS[entity.kind].description}</p>${entity.relics.length ? `<p>${entity.relics.length} relics · ${(entity.relics.length*(this.game.state.observedRelicGoldRate??relicGoldRate(this.game.state,1))).toFixed(2)} gold per game second</p>` : ''}</div></div>`;
    } else {
      const card = (action: string, kind: string, name: string, desc: string, glyph: string, key = '') => this.commandCard(action,kind,name,desc,glyph,{},key);
      grid.innerHTML = (entity.kind === 'trebuchet' ? card(entity.packed ? 'unpack' : 'pack','',entity.packed ? 'Deploy' : 'Pack',`Takes ${trebuchetSetupTime(this.game.state.players[entity.owner])} seconds.`,'hammer') : '') + (UNITS[entity.kind].attackGround ? card('attackGround','','Attack ground','Click the impact point. Can damage friendly troops.','target','R') : '') + (UNITS[entity.kind].cargo ? card('unload','',`Unload (${entity.cargo.length})`,entity.kind === 'siegeTower' ? 'Click a wall to cross it, or clear ground to release passengers.' : 'Click a destination to release passengers.','arrow','U') : '') + card('move','','Move','Click a destination.','arrow') + card('attack-move','','Attack-move','Fight along the route.','sword','Q') + card('stop','','Stop','Clear all queued orders.','shield','X') + card('garrison','','Garrison','Click a defensive building, transport, siege tower (foot units), or ram (infantry).','castle','G') + card('patrol','','Patrol','Click the other end of a patrol route.','flag','P') + card('guard','','Guard','Click a friendly unit or building.','shield') + card('follow','','Follow','Follow a friendly unit.','arrow') +
        (['aggressive','defensive','standGround','noAttack'] as Stance[]).map(stance => card('stance',stance,({aggressive:'Aggressive',defensive:'Defensive',standGround:'Stand ground',noAttack:'No attack'})[stance] + (entity.stance === stance ? ' ✓' : ''),({aggressive:'Automatically engage nearby enemies and pursue them.',defensive:'Engage nearby enemies, pursue briefly, then return to your post or route.',standGround:'Attack enemies within weapon range without pursuing them.',noAttack:'Do not attack automatically. Explicit attack orders still work.'})[stance],'sword')).join('') +
        (['line','box','spread','flank'] as Formation[]).map(f => card('formation',f,`${f[0].toUpperCase()+f.slice(1)}${entity.formation === f ? ' ✓' : ''}`,'Use this formation on the next move.','population')).join('') + card('delete','','Delete selection','Remove selected units.','close','Del');
    }
  }

  updateCommandAvailability() {
    const player = this.game.state.players[1], entity = this.firstSelected();
    for (const button of document.querySelectorAll<HTMLButtonElement>('.command-card')) {
      const action = button.dataset.action, kind = button.dataset.kind!; let error = '';
      if (action === 'build' || action === 'train' || action === 'research') {
        if (action === 'research') error = techRequirement(kind as Tech,1,this.game.state) ?? '';
        else if (action === 'train') error = unitRequirement(kind as UnitKind,player,entity?.entity === 'building' ? entity.kind : undefined) ?? '';
        else error = buildingRequirement(kind as BuildingKind,1,this.game.state) ?? '';
        if (!error && !this.game.canAfford(this.game.cost(action === 'build' ? 'building' : action === 'train' ? 'unit' : 'tech', kind as UnitKind))) error = 'Need resources';
        if (!error && action !== 'build' && entity?.entity === 'building' && entity.queue.length >= 15) error = 'Queue full';
        if (this.game.state.status !== 'playing') error = 'Battle ended';
      }
      if (action === 'trade-buy' && !this.game.canAfford({gold:this.game.marketPrice(kind as 'food',true)})) error = 'Need gold';
      if (action === 'trade-sell' && !this.game.canAfford({[kind]:100})) error = 'Need resources';
      if (action === 'treason') error = this.game.treasonRequirement(entity?.id??0) ?? '';
      if (action === 'tribute') error = this.game.tributeRequirement(kind as Resource,this.tributeAmount) ?? '';
      if (action === 'attack-move' && !this.selectedUnits().some(u => UNITS[u.kind].attack > 0)) error = 'Selected units cannot attack.';
      button.disabled = !!error;
      button.dataset.queueWait = !error && action === 'train' && this.game.population(1) >= this.game.capacity(1) ? 'Queued units wait for population space.' : '';
      button.setAttribute('aria-description', [button.dataset.description, error, button.dataset.queueWait].filter(Boolean).join(' '));
      button.classList.toggle('command-active', (action === 'stance' && entity?.entity === 'unit' && entity.stance === kind) || (action === 'formation' && entity?.entity === 'unit' && entity.formation === kind));
      const lock = button.querySelector<HTMLElement>('.command-lock')!; lock.hidden = !error; lock.textContent = error;
    }
  }

  queueKind(job: Building['queue'][number]) { return job.type === 'unit' ? upgradedUnit(job.kind as UnitKind, this.game.state.players[1]) : job.kind; }

  renderQueue(entity?: Entity) {
    const el = $('#production-queue');
    if (entity?.entity !== 'building' || entity.owner !== 1 || !entity.queue.length) { el.innerHTML = ''; el.dataset.queue = ''; return; }
    const signature = `${deUI.revision}:${entity.id}:` + entity.queue.map(q => `${q.type}:${this.queueKind(q)}:${q.duration}`).join('|');
    if (el.dataset.queue !== signature) {
      el.dataset.queue = signature;
      el.innerHTML = `<span class="queue-label">PRODUCTION</span>${entity.queue.map((q, i) => `<button class="queue-item" data-action="cancel-queue" data-index="${i}"><span>${deUI.image(`${q.type === 'unit' ? 'unit' : 'tech'}:${this.queueKind(q)}`,icon(q.type === 'unit' ? unitIcon[this.queueKind(q)] : 'crown'))}</span><span class="queue-time"></span><i></i></button>`).join('')}<span class="queue-hint">Click to cancel & refund</span>`;
      deUI.hydrate(el);
    }
    el.querySelectorAll<HTMLButtonElement>('.queue-item').forEach((button, i) => {
      const q = entity.queue[i], def = q.type === 'unit' ? UNITS[this.queueKind(q) as UnitKind] : TECHS[q.kind as Tech];
      const remaining = Math.max(0, Math.ceil(q.duration - q.elapsed));
      button.title = `${def.name}: ${remaining}s remaining. Click to cancel and refund.`;
      button.setAttribute('aria-label', `Cancel ${def.name.toLowerCase()} (${remaining}s remaining)`);
      button.querySelector('.queue-time')!.textContent = i === 0 ? `${remaining}s` : String(i + 1);
      button.querySelector('i')!.style.width = `${Math.min(100, q.elapsed / q.duration * 100)}%`;
    });
  }

  renderGlobalQueue() {
    const el = $('#global-queue'), buildings = this.game.buildings(1).filter(b => b.progress === 1 && b.queue.length);
    el.hidden = !buildings.length;
    const signature = `${deUI.revision}:` + buildings.map(b => `${b.id}:${b.queue[0].type}:${this.queueKind(b.queue[0])}:${b.queue.length}`).join('|');
    if (el.dataset.queue !== signature) {
      el.dataset.queue = signature;
      el.innerHTML = buildings.map(b => {
        const q = b.queue[0];
        return `<button class="global-queue-item" data-action="production-building" data-kind="${b.id}">${deUI.image(`${q.type === 'unit' ? 'unit' : 'tech'}:${this.queueKind(q)}`,icon(q.type === 'unit' ? unitIcon[this.queueKind(q)] : 'crown'))}<span class="global-queue-count">${b.queue.length}</span><span class="global-queue-progress" role="progressbar" aria-label="Production progress" aria-valuemin="0" aria-valuemax="100"><i></i></span></button>`;
      }).join('');
      deUI.hydrate(el);
    }
    el.querySelectorAll<HTMLButtonElement>('.global-queue-item').forEach((button, i) => {
      const b = buildings[i], q = b.queue[0], def = q.type === 'unit' ? UNITS[this.queueKind(q) as UnitKind] : TECHS[q.kind as Tech];
      const percent = Math.min(100, q.elapsed / q.duration * 100), remaining = Math.max(0, Math.ceil(q.duration - q.elapsed));
      const blocked = q.type === 'unit' && this.game.population(1) >= this.game.capacity(1) ? 'Population limit' : q.type === 'unit' && percent >= 100 ? 'Waiting for a free exit' : '';
      const label = `${BUILDINGS[b.kind].name}: ${def.name}, ${blocked || `${remaining}s remaining`}, ${b.queue.length} queued. Select and go to building.`;
      button.title = label; button.setAttribute('aria-label', label); button.classList.toggle('queue-blocked', !!blocked);
      const progress = button.querySelector<HTMLElement>('.global-queue-progress')!;
      progress.setAttribute('aria-valuenow', String(Math.floor(percent))); progress.setAttribute('aria-valuetext', blocked || `${remaining} seconds remaining`);
      progress.firstElementChild!.setAttribute('style', `width:${percent}%`);
    });
  }

}

const app = new App();
// Opt-in development-only inspection for repeatable browser tests; omitted from production.
if (import.meta.env.DEV && new URLSearchParams(location.search).has('test')) {
  Object.defineProperty(window, '__rts', { value: { get game() { return app.game; }, get renderer() { return app.renderer; }, select: (ids: number[]) => app.select(ids), get paused() { return app.paused; } } });
}
