import './style.css';
import { Game } from './game/engine';
import { AGE_NAMES, BUILDINGS, NODE_NAMES, RESOURCE_NAMES, TECHS, UNITS } from './game/data';
import type { Building, BuildingKind, Cost, Difficulty, Entity, Point, Resource, Tech, Unit, UnitKind } from './game/types';
import { Renderer } from './render/renderer';
import { createPortrait } from './render/art';
import { buildingIcon, icon, unitIcon } from './ui/icons';
import { AudioManager } from './ui/audio';

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const escape = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const SAVE_KEY = 'crown-and-conquest:save:v1';
const costHTML = (cost: Cost) => Object.entries(cost).map(([r, n]) => `<span class="cost cost-${r}">${icon(r)}${n}</span>`).join('');
const timeText = (time: number) => `${Math.floor(time / 60).toString().padStart(2, '0')}:${Math.floor(time % 60).toString().padStart(2, '0')}`;
const portraitCache = new Map<string, string>();
const portrait = (kind: UnitKind | BuildingKind, owner = 1) => { const key = `${kind}:${owner}`; if (!portraitCache.has(key)) portraitCache.set(key, createPortrait(kind, owner)); return portraitCache.get(key)!; };

$('#app').innerHTML = `
  <header class="topbar">
    <a class="wordmark" href="#" aria-label="Crown and Conquest menu"><span class="brand-seal">${icon('crown')}</span><span>CROWN <i>&</i> CONQUEST<small>A REAL-TIME STRATEGY GAME</small></span></a>
    <div class="resources" aria-label="Resources">${(['food', 'wood', 'gold', 'stone'] as Resource[]).map(r => `<div class="resource resource-${r}" title="${RESOURCE_NAMES[r]}"><span class="resource-icon">${icon(r)}</span><div><span class="resource-label">${RESOURCE_NAMES[r]}</span><strong id="resource-${r}">0</strong></div><small id="workers-${r}" title="Villagers gathering this resource">0</small></div>`).join('')}</div>
    <div class="population resource" title="Population / housing capacity"><span class="resource-icon">${icon('population')}</span><div><span class="resource-label">Population</span><strong id="population">9 <em>/ 20</em></strong></div></div>
    <button class="age-badge" data-action="town" title="Go to your town center (H)"><span id="age-numeral">I</span><div><small>YOUR KINGDOM</small><strong id="age-name">Dark Age</strong></div></button>
    <div class="top-actions"><button class="icon-button" data-action="audio" aria-label="Mute sound" title="Sound" id="audio-button">${icon('sound')}</button><button class="icon-button menu-button" data-action="menu" aria-label="Open game menu" title="Menu (F10)">${icon('menu')}</button></div>
  </header>
  <div class="campaign-bar"><div class="campaign-title"><span class="tiny-diamond"></span><span>THE BORDERLANDS</span><span class="campaign-divider">/</span><span class="campaign-type">Conquest</span></div><div class="match-info"><span class="status-dot"></span><span id="difficulty-label">Standard skirmish</span><span class="bar-divider"></span><button data-action="speed" id="speed-button" title="Change game speed">1×</button><span id="clock">00:00</span><button class="icon-button small" id="pause-button" data-action="pause" aria-label="Pause game" title="Pause (Space)">${icon('pause')}</button></div></div>
  <main id="battlefield">
    <canvas id="world" tabindex="0" aria-label="Isometric battlefield. Click to select; right-click to move, gather, build, or attack."></canvas>
    <section class="objectives" aria-label="Objectives"><button class="objectives-heading" data-action="objectives" aria-expanded="true"><span>${icon('scroll')} YOUR CHRONICLE</span>${icon('minus')}</button><div id="objective-body"><span class="eyebrow">CHAPTER I</span><h1>A kingdom begins</h1><p>From a quiet village,<br>an empire will rise.</p><ol id="objective-list"></ol></div></section>
    <div class="kingdoms"><div><span class="kingdom-color blue"></span><span>The Azure Crown<small>You</small></span><strong id="player-score">0</strong></div><div><span class="kingdom-color red"></span><span>The Ashen Order<small>Rival kingdom</small></span><strong id="enemy-score">—</strong></div></div>
    <div class="compass" aria-hidden="true"><span>N</span><div>✧</div></div>
    <div id="notifications" aria-live="polite" aria-atomic="false"></div>
    <div id="placement-hint" class="placement-hint" hidden></div>
    <div class="map-tools"><button data-action="idle" id="idle-button" title="Select an idle villager (.)">${icon('idle')}<span id="idle-count">6</span><span class="idle-label">idle villagers</span></button><div class="zoom-tools"><button data-action="zoom-out" aria-label="Zoom out">${icon('minus')}</button><span id="zoom-label">100%</span><button data-action="zoom-in" aria-label="Zoom in">${icon('plus')}</button></div></div>
    <div id="paused-banner" hidden>${icon('pause')} THE CHRONICLE PAUSES <small>Press Space to resume</small></div>
  </main>
  <footer class="command-deck">
    <section class="selection-panel" aria-label="Selected unit"><div id="selection-content"></div></section>
    <section class="actions-panel" aria-label="Commands"><div class="actions-heading"><div id="action-tabs"></div><span id="action-caption"></span></div><div id="action-grid"></div><div id="production-queue"></div></section>
    <section class="minimap-panel" aria-label="Minimap"><div class="minimap-header"><span>${icon('flag')} THE RIVER VALLEY</span><span>60 × 60</span></div><canvas id="minimap" aria-label="Minimap. Click or drag to move the camera."></canvas><div class="minimap-footer"><span><i class="legend-blue"></i>Your kingdom</span><span><i class="legend-red"></i>Enemy</span><button data-action="town" title="Center on town (H)">${icon('target')}</button></div></section>
  </footer>
  <div class="keybar"><span><kbd>LEFT CLICK</kbd> Select <i>·</i> <kbd>RIGHT CLICK</kbd> Command <i>·</i> <kbd>DRAG</kbd> Select group</span><span><kbd>WASD</kbd> Pan <i>·</i> <kbd>SCROLL</kbd> Zoom <button data-action="help">${icon('help')} Field guide</button></span></div>
  <dialog id="dialog" aria-labelledby="dialog-title"><div id="dialog-content"></div></dialog>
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
  mouse: Point = { x: 0, y: 0 };
  drag: { start: Point; end: Point } | null = null;
  pointer: { button: number; start: Point; last: Point; moved: boolean; touch: boolean } | null = null;
  keys = new Set<string>();
  groups = new Map<number, number[]>();
  lastGroup = { number: -1, time: 0 };
  marker: { x: number; y: number; time: number; attack: boolean } | null = null;
  paused = false;
  started = false;
  speed = 1;
  tab = 'commands';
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
  constructor() {
    this.select([this.game.buildings(1).find(b => b.kind === 'townCenter')!.id]);
    this.bindInput(); this.updateUI(); this.showBriefing(false);
    if (window.innerWidth <= 700) this.handleAction('objectives');
    new ResizeObserver(() => this.renderer.resize()).observe($('#battlefield'));
    window.addEventListener('blur', () => { this.keys.clear(); this.pointer = null; this.drag = null; });
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.keys.clear(); this.accumulator = 0; } this.lastFrame = performance.now(); });
    requestAnimationFrame(time => this.frame(time));
  }

  select(ids: number[]) {
    this.selected = new Set(ids.filter(id => !!this.game.get(id)));
    const entity = this.firstSelected();
    this.tab = entity?.entity === 'unit' && entity.kind === 'villager' && entity.owner === 1 ? 'build' : 'commands';
    this.placement = null; this.attackMove = false; this.forceMove = false; this.signature = ''; this.updateUI();
  }
  firstSelected(): Entity | undefined { return this.game.get([...this.selected][0]); }
  selectedUnits(): Unit[] { return [...this.selected].map(id => this.game.get(id)).filter((e): e is Unit => e?.entity === 'unit' && e.owner === 1); }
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
    if (town) { this.select([town.id]); this.renderer.center(town); }
  }
  idleVillager() {
    const idle = this.game.units(1).filter(u => u.kind === 'villager' && u.order.type === 'idle');
    const current = idle.findIndex(u => this.selected.has(u.id));
    const unit = idle[(current + 1) % idle.length];
    if (unit) { this.select([unit.id]); this.renderer.center(unit); } else this.toast('All villagers are working.');
  }
  issueCommand(point: Point, target?: Entity) {
    if (!this.selected.size || this.game.state.status !== 'playing') return;
    this.game.command([...this.selected], point, this.forceMove ? undefined : target?.id, this.attackMove);
    this.marker = { ...point, time: this.realTime, attack: this.attackMove || target?.entity !== 'resource' && target?.owner === 2 };
    this.attackMove = false; this.forceMove = false; this.audio.play(this.marker.attack ? 'attack' : 'order');
    this.signature = ''; this.updateUI();
  }
  placementAt(point: Point) {
    const half = BUILDINGS[this.placement!].size / 2;
    return { x: Math.floor(point.x - half + .5) + half, y: Math.floor(point.y - half + .5) + half };
  }

  bindInput() {
    document.addEventListener('click', event => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (!target || target instanceof HTMLButtonElement && target.disabled) return;
      this.audio.unlock(); this.handleAction(target.dataset.action!, target.dataset.kind, target.dataset.index);
    });
    $('.wordmark').addEventListener('click', e => { e.preventDefault(); this.showMenu(); });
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
      if (this.placement && !pointer.moved) {
        const p = this.placementAt(world);
        const result = this.game.place(this.placement, p.x, p.y, [...this.selected]);
        if (typeof result === 'string') this.toast(result, true);
        else { this.audio.play('build'); if (!event.shiftKey) this.placement = null; this.signature = ''; }
      } else if (pointer.moved && this.drag) {
        const minX = Math.min(this.drag.start.x, this.drag.end.x), maxX = Math.max(this.drag.start.x, this.drag.end.x), minY = Math.min(this.drag.start.y, this.drag.end.y), maxY = Math.max(this.drag.start.y, this.drag.end.y);
        const ids = this.game.units(1).filter(u => { const p = this.renderer.worldToScreen(u.x, u.y, 15); return p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY; }).map(u => u.id);
        this.select(event.shiftKey ? [...this.selected, ...ids] : ids); if (ids.length) this.audio.play('select');
      } else if (!pointer.moved) {
        const entity = this.renderer.hitTest(this.game, this.mouse.x, this.mouse.y);
        if (this.attackMove || this.forceMove || pointer.touch && this.selectedUnits().length && (!entity || entity.entity === 'resource' || entity.owner === 2)) this.issueCommand(world, entity);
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
      if (!this.started) { event.preventDefault(); return; }
      this.activeModal = ''; this.keys.clear();
    });
    this.dialog.addEventListener('close', () => { this.keys.clear(); this.activeModal = ''; $('#world').focus({ preventScroll: true }); });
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
    if (key === 'escape') { this.placement = null; this.attackMove = false; this.forceMove = false; this.updateUI(); return; }
    if (key === ' ') { this.togglePause(); return; }
    if (key === 'f10') { this.showMenu(); return; }
    if (key === '?' || key === 'f1') { event.preventDefault(); this.showHelp(); return; }
    if (key === '.') { this.idleVillager(); return; }
    if (key === 'z') { this.select(this.game.units(1).filter(u => u.kind !== 'villager').map(u => u.id)); return; }
    if (key === 'h' && !event.shiftKey) { this.centerTown(); return; }
    if (key === 'b' && !event.shiftKey && this.selectedUnits().some(u => u.kind === 'villager')) { this.tab = 'build'; this.signature = ''; this.updateUI(); return; }
    if (key === 'x') { this.selectedUnits().forEach(u => this.game.setOrder(u, { type: 'idle' })); this.signature = ''; return; }
    if (key === 'q' && this.selectedUnits().length) { this.attackMove = true; this.updateUI(); return; }
    const entity = this.firstSelected();
    if (entity?.entity === 'building' && entity.owner === 1) {
      const kind = (Object.keys(UNITS) as UnitKind[]).find(k => UNITS[k].building === entity.kind && UNITS[k].hotkey.toLowerCase() === key);
      if (kind) { this.actionResult(this.game.train(entity.id, kind)); return; }
    }
    if (event.shiftKey && this.tab === 'build' && this.selectedUnits().some(u => u.kind === 'villager')) {
      const kind = (Object.keys(BUILDINGS) as BuildingKind[]).find(k => BUILDINGS[k].hotkey.toLowerCase() === key);
      if (kind) { this.handleAction('build', kind); return; }
    }
    this.keys.add(key);
  }

  handleAction(action: string, kind?: string, index?: string) {
    if (action === 'menu') this.showMenu();
    else if (action === 'help') this.showHelp();
    else if (action === 'close') this.dialog.close();
    else if (action === 'start') this.startNew();
    else if (action === 'new') this.showBriefing(true);
    else if (action === 'save') this.save();
    else if (action === 'load') this.load();
    else if (action === 'audio') {
      this.audio.enabled = !this.audio.enabled; if (this.audio.enabled) this.audio.unlock();
      $('#audio-button').innerHTML = icon(this.audio.enabled ? 'sound' : 'muted'); $('#audio-button').setAttribute('aria-label', this.audio.enabled ? 'Mute sound' : 'Enable sound');
    } else if (action === 'pause') this.togglePause();
    else if (action === 'speed') { this.speed = this.speed === 1 ? 1.5 : this.speed === 1.5 ? 2 : 1; $('#speed-button').textContent = `${this.speed}×`; }
    else if (action === 'town') this.centerTown();
    else if (action === 'idle') this.idleVillager();
    else if (action === 'army') this.select(this.game.units(1).filter(u => u.kind !== 'villager').map(u => u.id));
    else if (action === 'zoom-in') this.renderer.setZoom(this.renderer.zoom * 1.15);
    else if (action === 'zoom-out') this.renderer.setZoom(this.renderer.zoom / 1.15);
    else if (action === 'objectives') {
      $('#objective-body').hidden = !$('#objective-body').hidden;
      const button = $('.objectives-heading'); button.setAttribute('aria-expanded', String(!$('#objective-body').hidden)); button.innerHTML = `<span>${icon('scroll')} YOUR CHRONICLE</span>${icon($('#objective-body').hidden ? 'plus' : 'minus')}`;
    } else if (action === 'tab') { this.tab = kind!; this.placement = null; this.signature = ''; }
    else if (action === 'train') { const e = this.firstSelected(); if (e) this.actionResult(this.game.train(e.id, kind as UnitKind)); }
    else if (action === 'research') { const e = this.firstSelected(); if (e) this.actionResult(this.game.research(e.id, kind as Tech), 'success'); }
    else if (action === 'build') {
      const def = BUILDINGS[kind as BuildingKind];
      if (!this.selectedUnits().some(u => u.kind === 'villager')) this.toast('Select a villager to build.', true);
      else if (this.game.state.players[1].age < def.age) this.toast(`Requires ${AGE_NAMES[def.age - 1]}.`, true);
      else if (!this.game.canAfford(def.cost)) this.toast('Not enough resources.', true);
      else { this.placement = kind as BuildingKind; this.attackMove = false; this.forceMove = false; this.audio.play('select'); }
    } else if (action === 'stop') { this.selectedUnits().forEach(u => this.game.setOrder(u, { type: 'idle' })); this.placement = null; this.attackMove = false; this.forceMove = false; this.audio.play('order'); }
    else if (action === 'attack-move') { this.attackMove = true; this.forceMove = false; this.placement = null; }
    else if (action === 'move') { this.forceMove = true; this.attackMove = false; this.placement = null; }
    else if (action === 'cancel-queue') { const e = this.firstSelected(); if (e) this.game.cancelProduction(e.id, Number(index)); }
    else if (action === 'select-one') this.select([Number(kind)]);
    this.updateUI();
  }

  togglePause() {
    if (!this.started || this.dialog.open || this.game.state.status !== 'playing') return;
    this.paused = !this.paused;
    $('#pause-button').innerHTML = icon(this.paused ? 'play' : 'pause'); $('#pause-button').setAttribute('aria-label', this.paused ? 'Resume game' : 'Pause game');
    $('#paused-banner').hidden = !this.paused;
  }

  openDialog(html: string, name: string) {
    this.keys.clear(); this.activeModal = name; $('#dialog-content').innerHTML = html;
    if (!this.dialog.open) this.dialog.showModal();
  }
  showBriefing(restart: boolean) {
    let saved = false; try { saved = !!localStorage.getItem(SAVE_KEY); } catch { /* storage can be disabled */ }
    this.openDialog(`<div class="briefing-header"><span class="briefing-seal">${icon('crown')}</span><span class="eyebrow">CROWN & CONQUEST</span>${this.started ? `<button class="icon-button dialog-close" data-action="close" aria-label="Close">${icon('close')}</button>` : ''}</div><div class="briefing-body"><span class="chapter-label">THE BORDERLANDS · A CONQUEST SKIRMISH</span><h2 id="dialog-title">Every kingdom begins<br>with a village.</h2><p class="briefing-copy">Beyond the river, a rival crown lays claim to your lands.<br>Gather your people. Raise your banners. Write your history.</p><div class="briefing-steps"><div>${icon('food')}<strong>Gather</strong><span>Put your villagers to work.</span></div><div>${icon('house')}<strong>Build</strong><span>Grow through three ages.</span></div><div>${icon('sword')}<strong>Conquer</strong><span>Raze both enemy strongholds.</span></div></div><div class="briefing-options"><label>OPPONENT<select id="difficulty"><option value="relaxed">Relaxed · time to learn</option><option value="standard" selected>Standard · a fair challenge</option><option value="veteran">Veteran · early pressure</option></select></label><label>MAP SEED<input id="seed" type="number" min="1" max="999999" value="803" /></label></div>${restart ? '<p class="restart-note">Starting a new skirmish replaces this battlefield. Save your current game from the menu first if you want to keep it.</p>' : ''}<button class="primary-button begin-button" data-action="start">${icon('flag')} ${restart ? 'Start a new skirmish' : 'Begin your reign'} ${icon('chevron')}</button>${saved ? '<button class="text-button continue-button" data-action="load">Continue saved game</button>' : ''}<p class="briefing-footnote">An original medieval strategy game · Best with a mouse and keyboard</p></div>`, 'briefing');
  }
  startNew() {
    const difficulty = $<HTMLSelectElement>('#difficulty').value as Difficulty;
    const seedInput = Number($<HTMLInputElement>('#seed').value);
    const seed = Number.isFinite(seedInput) ? Math.max(1, Math.min(999999, Math.floor(seedInput))) : 803;
    this.game = new Game(seed, difficulty); this.started = true; this.paused = false; this.speed = 1; this.accumulator = 0;
    this.groups.clear(); this.notifiedEnd = false; this.lastEvent = 0; this.lastAutosave = 0; this.signature = ''; this.renderer.camera = { x: 15.5, y: 28 }; this.renderer.zoom = window.innerWidth <= 700 ? .75 : 1;
    $('#notifications').innerHTML = ''; $('#paused-banner').hidden = true; $('#pause-button').innerHTML = icon('pause'); $('#speed-button').textContent = '1×';
    this.centerTown(); this.dialog.close(); this.audio.unlock(); this.audio.play('success');
    this.toast('Select a villager, then right-click berries, trees, or a mine to gather.'); this.updateUI();
  }
  showMenu() {
    if (!this.started) { this.showBriefing(false); return; }
    let saved = false; try { saved = !!localStorage.getItem(SAVE_KEY); } catch { /* optional storage */ }
    this.openDialog(`<div class="modal-heading"><span class="eyebrow">CROWN & CONQUEST</span><h2 id="dialog-title">The war council</h2><button class="icon-button dialog-close" data-action="close" aria-label="Close menu">${icon('close')}</button></div><div class="menu-body"><p>Your battlefield is paused while the council is open.</p><button class="primary-button" data-action="close">${icon('play')} Return to the battlefield</button><div class="menu-grid"><button data-action="save">${icon('save')}<span>Save game<small>Stored in this browser</small></span></button><button data-action="load" ${saved ? '' : 'disabled'}>${icon('load')}<span>Load game<small>Resume your last save</small></span></button><button data-action="new">${icon('flag')}<span>New skirmish<small>Begin another chronicle</small></span></button><button data-action="help">${icon('scroll')}<span>Field guide<small>Controls & strategy</small></span></button></div><p class="menu-note">Autosaves every 30 game seconds. One save slot per browser.<br>Battle time ${timeText(this.game.state.time)} · Map seed ${this.game.state.seed}</p></div>`, 'menu');
  }
  showHelp() {
    this.openDialog(`<div class="modal-heading"><span class="eyebrow">THE COMMANDER’S COMPANION</span><h2 id="dialog-title">A field guide</h2><button class="icon-button dialog-close" data-action="close" aria-label="Close field guide">${icon('close')}</button></div><div class="help-body"><div class="help-goal">${icon('crown')}<p><strong>Claim the Borderlands.</strong> Destroy the enemy town center and keep across the river. Protect your own town center.</p></div><div class="help-columns"><section><h3>Command your people</h3><dl><dt>Click / drag</dt><dd>Select a unit / group</dd><dt>Shift + click</dt><dd>Add or remove a unit</dd><dt>Double-click</dt><dd>Select visible units of one type</dd><dt>Right-click</dt><dd>Move, gather, build, or attack</dd><dt>Q / X</dt><dd>Attack-move / stop</dd><dt>WASD / arrows</dt><dd>Pan the camera</dd><dt>Middle-drag / wheel</dt><dd>Pan / zoom</dd><dt>H / . / Z</dt><dd>Town center / idle villager / army</dd><dt>Ctrl + 1…9 / 1…9</dt><dd>Assign / recall a control group</dd><dt>Space / Esc</dt><dd>Pause / cancel placement</dd><dt>Ctrl + S / F10</dt><dd>Save / menu</dd></dl></section><section><h3>Establish your kingdom</h3><ol><li>Select villagers and right-click berries or trees. They carry resources to the nearest matching drop-off.</li><li>Select your town center to train villagers. Houses add five population spaces.</li><li>Select a villager to build. Click a command card, then a clear, explored site. Hold Shift to place several.</li><li>Gather 350 food to reach the Feudal Age. Research the Castle Age for knights, keeps, and siege.</li><li>Train an army at your barracks, archery range, and stable. Spears counter cavalry; rams break buildings.</li><li>Cross the river and destroy both rival strongholds. Use attack-move to fight along the way.</li></ol></section></div><p class="help-note">Touch: tap to select, then tap a target to command; drag the battlefield to pan. Use the + / − buttons to zoom. Construction hotkeys use Shift + the letter shown on the card. Select a production building and press its unit’s letter to train.</p><button class="primary-button" data-action="close">Return to the battlefield ${icon('chevron')}</button></div>`, 'help');
  }
  showResult() {
    const victory = this.game.state.status === 'victory', player = this.game.state.players[1];
    this.openDialog(`<div class="result-body"><span class="result-crown">${icon(victory ? 'crown' : 'shield')}</span><span class="eyebrow">${victory ? 'THE BORDERLANDS ARE YOURS' : 'THE BANNERS HAVE FALLEN'}</span><h2 id="dialog-title">${victory ? 'A kingdom, forged.' : 'A crown, unclaimed.'}</h2><p>${victory ? 'Your rival’s strongholds lie in ruins. A new chapter begins under the Azure Crown.' : 'Your town center has fallen. Gather what you have learned and return to the valley.'}</p><div class="result-stats"><div><strong>${timeText(this.game.state.time)}</strong><small>Battle duration</small></div><div><strong>${player.kills}</strong><small>Enemies defeated</small></div><div><strong>${Math.floor(Object.values(player.gathered).reduce((a, b) => a + b, 0))}</strong><small>Resources gathered</small></div></div><button class="primary-button" data-action="new">Begin a new chronicle ${icon('chevron')}</button><button class="text-button" data-action="close">View the battlefield</button></div>`, 'result');
  }
  save(automatic = false) {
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
    if (this.started && !this.dialog.open && !this.paused && !document.hidden && this.game.state.status === 'playing') {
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
    this.renderer.canvas.classList.toggle('command-cursor', !!this.placement || this.attackMove || this.forceMove);
    this.renderer.canvas.classList.toggle('hover-cursor', this.hover !== null);
    if (now - this.lastUI > 150) { this.updateUI(); this.lastUI = now; }
    if (this.started && this.game.state.status !== 'playing' && !this.notifiedEnd) { this.notifiedEnd = true; this.showResult(); }
    requestAnimationFrame(time => this.frame(time));
  }

  updateUI() {
    const { state } = this.game, player = state.players[1];
    for (const resource of ['food', 'wood', 'gold', 'stone'] as Resource[]) {
      $(`#resource-${resource}`).textContent = Math.floor(player.resources[resource]).toLocaleString();
      const workers = this.game.units(1).filter(u => {
        if (u.kind !== 'villager') return false;
        if (u.order.type === 'return') return u.carryKind === resource;
        if (u.order.type !== 'gather') return false;
        const target = this.game.get(u.order.target); return target?.entity === 'resource' ? target.resource === resource : target?.entity === 'building' && target.kind === 'farm' && resource === 'food';
      }).length;
      $(`#workers-${resource}`).textContent = `${workers}`;
    }
    $('#population').innerHTML = `${this.game.population(1)} <em>/ ${this.game.capacity(1)}</em>`;
    $('.population').classList.toggle('at-capacity', this.game.reservedPopulation(1) >= this.game.capacity(1));
    $('#age-name').textContent = AGE_NAMES[player.age - 1]; $('#age-numeral').textContent = ['I', 'II', 'III'][player.age - 1];
    $('#clock').textContent = timeText(state.time); $('#difficulty-label').textContent = `${state.difficulty[0].toUpperCase() + state.difficulty.slice(1)} skirmish`;
    $('#zoom-label').textContent = `${Math.round(this.renderer.zoom * 100)}%`;
    $('#idle-count').textContent = `${this.game.units(1).filter(u => u.kind === 'villager' && u.order.type === 'idle').length}`;
    $('#player-score').textContent = `${Math.floor(this.game.population(1) * 10 + this.game.buildings(1).length * 20 + Object.values(player.resources).reduce((a, b) => a + b, 0) / 10)}`;
    const visibleEnemies = this.game.units(2).filter(u => this.game.isVisible(u)).length;
    $('#enemy-score').textContent = visibleEnemies ? `${visibleEnemies} seen` : '—';
    const objectives = [
      { text: 'Put your villagers to work', done: Object.values(player.gathered).reduce((a, b) => a + b, 0) >= 20 },
      { text: 'Advance to the Feudal Age', done: player.age >= 2 },
      { text: 'Raise an army of 12', done: this.game.units(1).filter(u => u.kind !== 'villager').length >= 12 },
      { text: 'Destroy the rival strongholds', done: state.status === 'victory' },
    ];
    $('#objective-list').innerHTML = objectives.map((o, i) => `<li class="${o.done ? 'complete' : ''}"><span>${o.done ? icon('check') : `${i + 1}`}</span>${o.text}</li>`).join('');
    for (const id of this.selected) if (!this.game.get(id)) this.selected.delete(id);
    const selected = this.firstSelected();
    const signature = JSON.stringify({ ids: [...this.selected], tab: this.tab, age: player.age, techs: player.techs, research: player.research, done: selected?.entity === 'building' ? selected.progress === 1 : true, status: state.status });
    if (signature !== this.signature) { this.signature = signature; this.renderSelection(selected); this.renderActions(selected); }
    if (selected && selected.entity !== 'resource') {
      const hp = $('#selected-hp'); if (hp) hp.textContent = `${Math.ceil(selected.hp)} / ${selected.maxHp}`;
      const bar = $('#selected-health-fill'); if (bar) bar.style.width = `${Math.max(0, selected.hp / selected.maxHp) * 100}%`;
      const order = $('#selected-status'); if (order) order.textContent = selected.entity === 'building' ? selected.progress < 1 ? `Constructing · ${Math.floor(selected.progress * 100)}%` : selected.queue.length ? `Producing · ${selected.queue.length} queued` : selected.kind === 'farm' ? `${Math.floor(selected.amount)} food remaining` : 'Ready for your command' : this.unitStatus(selected);
    } else if (selected?.entity === 'resource') { const amount = $('#selected-status'); if (amount) amount.textContent = `${Math.ceil(selected.amount)} ${RESOURCE_NAMES[selected.resource].toLowerCase()} remaining`; }
    this.updateCommandAvailability(); this.renderQueue(selected);
    const hint = $('#placement-hint');
    hint.hidden = !this.placement && !this.attackMove && !this.forceMove;
    hint.innerHTML = this.placement ? `${icon('hammer')} Place ${BUILDINGS[this.placement].name.toLowerCase()} <span>Click to build · Shift for multiple · Esc to cancel</span>` : `${icon(this.attackMove ? 'sword' : 'arrow')} ${this.attackMove ? 'Attack-move' : 'Move'} <span>Click a destination · Esc to cancel</span>`;
    for (const event of state.events.filter(e => e.id > this.lastEvent)) {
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
    if (order.type === 'idle') return 'Awaiting orders';
    if (order.type === 'gather') return `Gathering ${RESOURCE_NAMES[unit.carryKind].toLowerCase()} · carrying ${Math.floor(unit.carrying)}`;
    if (order.type === 'return') return `Delivering ${Math.floor(unit.carrying)} ${unit.carryKind}`;
    if (order.type === 'build') return 'Constructing a building';
    if (order.type === 'attack') return 'Engaging the enemy';
    return order.type === 'attackMove' ? 'Advancing with weapons ready' : 'On the move';
  }

  renderSelection(entity?: Entity) {
    const el = $('#selection-content');
    if (!entity) {
      el.innerHTML = `<div class="empty-selection"><span class="empty-crest">${icon('crown')}</span><h2>Your kingdom awaits</h2><p>Select a unit or building<br>to give your command.</p></div>`; return;
    }
    if (entity.entity === 'resource') {
      el.innerHTML = `<div class="selection-heading"><span class="eyebrow">THE BORDERLANDS</span><h2>${NODE_NAMES[entity.kind]}</h2></div><div class="resource-detail">${icon(entity.resource)}<div><strong>${RESOURCE_NAMES[entity.resource]} source</strong><p id="selected-status">${Math.floor(entity.amount)} remaining</p></div></div><p class="selection-description">Select a villager and right-click this resource to begin gathering.</p>`; return;
    }
    const def = entity.entity === 'building' ? BUILDINGS[entity.kind] : UNITS[entity.kind];
    const group = this.selected.size > 1;
    el.innerHTML = `<div class="selection-heading"><span class="eyebrow">${entity.owner === 1 ? 'THE AZURE CROWN' : 'THE ASHEN ORDER'}</span><h2>${group ? `${this.selected.size} units selected` : def.name}<span class="owner-dot ${entity.owner === 1 ? 'blue' : 'red'}"></span></h2></div><div class="selection-detail"><div class="portrait-frame"><img src="${portrait(entity.kind, entity.owner)}" alt="${def.name}" />${group ? `<span class="group-count">${this.selected.size}</span>` : ''}</div><div class="selection-stats"><div class="health-label">${icon('shield')}<span id="selected-hp">${Math.ceil(entity.hp)} / ${entity.maxHp}</span></div><div class="health-track"><span id="selected-health-fill" style="width:${entity.hp / entity.maxHp * 100}%"></span></div><span id="selected-status"></span>${entity.entity === 'unit' ? `<div class="combat-stats"><span title="Attack">${icon('sword')} ${UNITS[entity.kind].attack}</span><span title="Armor">${icon('shield')} ${UNITS[entity.kind].armor}</span><span title="Range">${icon('target')} ${UNITS[entity.kind].range}</span></div>` : `<div class="selection-flavor">${entity.kind === 'townCenter' ? 'The heart of your settlement' : def.description.split('.')[0]}</div>`}</div></div>${group ? `<div class="group-units">${[...this.selected].slice(0, 10).map(id => { const u = this.game.get(id) as Unit; return `<button data-action="select-one" data-kind="${id}" title="Select ${UNITS[u.kind].name}">${icon(unitIcon[u.kind])}</button>`; }).join('')}${this.selected.size > 10 ? `<span>+${this.selected.size - 10}</span>` : ''}</div>` : ''}`;
  }

  commandCard(action: string, kind: string, label: string, description: string, glyph: string, cost: Cost = {}, hotkey = '', extra = '') {
    return `<button class="command-card ${extra}" data-action="${action}" data-kind="${kind}" title="${escape(description)}" aria-label="${escape(label)}">${hotkey ? `<kbd>${hotkey}</kbd>` : ''}<span class="command-art">${action === 'build' || action === 'train' ? `<img src="${portrait(kind as UnitKind | BuildingKind)}" alt="" />` : icon(glyph)}</span><span class="command-name">${label}</span><span class="command-cost">${costHTML(cost) || `<span class="command-word">${description.split('.')[0]}</span>`}</span><span class="command-lock" hidden></span></button>`;
  }
  renderActions(entity?: Entity) {
    const tabs = $('#action-tabs'), grid = $('#action-grid');
    const workers = this.selectedUnits().some(u => u.kind === 'villager');
    tabs.innerHTML = workers ? `<button class="deck-tab ${this.tab === 'commands' ? 'active' : ''}" data-action="tab" data-kind="commands">Orders</button><button class="deck-tab ${this.tab === 'build' ? 'active' : ''}" data-action="tab" data-kind="build">${icon('hammer')} Build</button>` : `<span class="deck-title">${entity?.entity === 'building' && entity.owner === 1 ? 'SETTLEMENT COMMANDS' : 'YOUR COMMAND'}</span>`;
    $('#action-caption').textContent = workers && this.tab === 'build' ? 'Choose a building, then place it on the map' : entity?.entity === 'building' ? 'Right-click the map to set a rally point' : 'Every order shapes your kingdom';
    grid.className = workers && this.tab === 'build' ? 'building-grid' : '';
    if (!entity || entity.entity === 'resource' || entity.owner === 2) {
      grid.innerHTML = this.commandCard('town', '', 'Town center', 'Return to your settlement.', 'crown', {}, 'H') + this.commandCard('idle', '', 'Idle villagers', 'Find a villager awaiting orders.', 'idle', {}, '.') + this.commandCard('army', '', 'Select army', 'Gather your military units.', 'sword', {}, 'Z') + this.commandCard('help', '', 'Field guide', 'Controls and strategy.', 'scroll', {}, '?');
      return;
    }
    if (workers && this.tab === 'build') {
      grid.innerHTML = (['house', 'farm', 'lumberCamp', 'miningCamp', 'mill', 'barracks', 'archery', 'stable', 'blacksmith', 'tower', 'castle', 'townCenter'] as BuildingKind[]).map(kind => { const def = BUILDINGS[kind]; return this.commandCard('build', kind, def.name, `${def.description} Build time: ${def.buildTime}s. Shift+${def.hotkey}.`, buildingIcon[kind], def.cost, def.hotkey); }).join('');
      return;
    }
    if (entity.entity === 'building') {
      if (entity.progress < 1) { grid.innerHTML = `<div class="construction-message">${icon('hammer')}<div><strong>Building a stronger kingdom</strong><p>Your villagers are constructing this ${BUILDINGS[entity.kind].name.toLowerCase()}. Assign more villagers to finish sooner.</p></div></div>`; return; }
      let html = '';
      for (const kind of Object.keys(UNITS) as UnitKind[]) if (UNITS[kind].building === entity.kind) {
        const def = UNITS[kind]; html += this.commandCard('train', kind, `Train ${def.name.toLowerCase()}`, `${def.description} Training time: ${def.trainTime}s.`, unitIcon[kind], def.cost, def.hotkey);
      }
      for (const tech of Object.keys(TECHS) as Tech[]) {
        const def = TECHS[tech];
        if (def.building !== entity.kind || this.game.state.players[1].techs.includes(tech) || tech === 'castleAge' && this.game.state.players[1].age < 2) continue;
        html += this.commandCard('research', tech, def.name, `${def.description} Research time: ${def.time}s.`, tech === 'feudal' || tech === 'castleAge' ? 'crown' : tech === 'forging' ? 'sword' : tech === 'fletching' ? 'bow' : 'hammer', def.cost, '', 'technology-card');
      }
      grid.innerHTML = html || `<div class="construction-message">${icon(buildingIcon[entity.kind])}<div><strong>${BUILDINGS[entity.kind].name}</strong><p>${BUILDINGS[entity.kind].description}</p><small>${entity.kind === 'farm' ? 'Select a villager and right-click the farm to gather food.' : entity.kind === 'house' ? '+5 population capacity when completed.' : 'This building is serving your settlement.'}</small></div></div>`;
    } else {
      grid.innerHTML = this.commandCard('move', '', 'Move', 'Click a destination.', 'arrow', {}, '') + this.commandCard('attack-move', '', 'Attack-move', 'Fight enemies along the route.', 'sword', {}, 'Q') + this.commandCard('stop', '', 'Stop', 'Cancel the current order.', 'shield', {}, 'X') + this.commandCard('army', '', 'Select army', 'Select all military units.', 'flag', {}, 'Z');
    }
  }

  updateCommandAvailability() {
    const player = this.game.state.players[1], entity = this.firstSelected();
    for (const button of document.querySelectorAll<HTMLButtonElement>('.command-card')) {
      const action = button.dataset.action, kind = button.dataset.kind!;
      let error = '';
      if (action === 'build' || action === 'train' || action === 'research') {
        const def = action === 'build' ? BUILDINGS[kind as BuildingKind] : action === 'train' ? UNITS[kind as UnitKind] : TECHS[kind as Tech];
        if (player.age < def.age) error = AGE_NAMES[def.age - 1];
        else if (action === 'research' && player.research.includes(kind as Tech)) error = 'Researching';
        else if (!this.game.canAfford(def.cost)) error = 'Need resources';
        else if (action === 'train' && this.game.reservedPopulation(1) >= this.game.capacity(1)) error = 'Build houses';
        else if ((action === 'train' || action === 'research') && entity?.entity === 'building' && entity.queue.length >= 5) error = 'Queue full';
        if (this.game.state.status !== 'playing') error = 'Battle ended';
      }
      button.disabled = !!error;
      const lock = button.querySelector<HTMLElement>('.command-lock')!; lock.hidden = !error; lock.textContent = error;
    }
  }

  renderQueue(entity?: Entity) {
    const el = $('#production-queue');
    if (entity?.entity !== 'building' || entity.owner !== 1 || !entity.queue.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<span class="queue-label">PRODUCTION</span>${entity.queue.map((q, i) => {
      const def = q.type === 'unit' ? UNITS[q.kind as UnitKind] : TECHS[q.kind as Tech], percent = Math.min(100, q.elapsed / q.duration * 100);
      return `<button class="queue-item" data-action="cancel-queue" data-index="${i}" title="${def.name}: ${Math.max(0, Math.ceil(q.duration - q.elapsed))}s remaining. Click to cancel and refund."><span>${icon(q.type === 'unit' ? unitIcon[q.kind] : 'crown')}</span><span>${i === 0 ? `${Math.max(0, Math.ceil(q.duration - q.elapsed))}s` : i + 1}</span><i style="width:${percent}%"></i></button>`;
    }).join('')}<span class="queue-hint">Click to cancel & refund</span>`;
  }
}

const app = new App();
// Opt-in development-only inspection for repeatable browser tests; omitted from production.
if (import.meta.env.DEV && new URLSearchParams(location.search).has('test')) {
  Object.defineProperty(window, '__rts', { value: { get game() { return app.game; }, get renderer() { return app.renderer; }, select: (ids: number[]) => app.select(ids), get paused() { return app.paused; } } });
}
