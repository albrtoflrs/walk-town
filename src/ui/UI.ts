import { Game, Dialogue } from '../game/Game';
import { RES_KEYS, RES_NAMES, Resources, ResKey, SaveData } from '../game/types';
import { icon } from './icons';
import { buildingDef, costFor, EXPANSION_SALON } from '../data/buildings';
import { quality, savedLevel, setSavedLevel, detectLevel, QUALITY_NAMES, QualityLevel } from '../gfx/quality';
import { questById } from '../data/quests';
import { WARDROBE, SLOT_NAMES, DYES, Slot } from '../data/wardrobe';
import { portrait, LivePreview, buildingThumb } from './Portrait';
import { HAMLET_SLOTS, HAMLET_KINDS, HAMLET_COST, HAMLET_SALON, HAMLET_MAX_LEVEL, hamletKind } from '../data/hamlets';
import type { Appearance } from '../goblins/GoblinModel';
import { PERSONALITY_NAMES, styleById } from '../data/styles';
import { speciesById } from '../data/species';
import { NEIGHBORS } from '../data/neighbors';
import { MAX_EXPANSIONS, rowsFor } from '../world/layout';
import { MINIGAMES, MgId, SKINS, BALLOONS, EXPEDITIONS, skinDef } from '../data/activities';
import type { Minigame } from '../minigames/types';
import { EVENT_DEFS } from '../game/Events';
import { WEATHERS, WeatherKind } from '../world/Weather';
import { BIOMES } from '../data/biomes';
import { STYLES } from '../data/styles';
import { freeSpots } from '../minigames/types';
import { cloud, cloudError, CloudNeighbor, CloudVisitor, de } from '../net/cloud';

export function el<T extends HTMLElement = HTMLElement>(html: string): T {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as T;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const appearanceOf = (d: { species: string; skin: number; outfit: Appearance['outfit']; colors: Appearance['colors']; personality: Appearance['personality'] }): Appearance =>
  ({ species: d.species, skin: d.skin, outfit: { ...d.outfit }, colors: { ...d.colors }, scale: 1, personality: d.personality });

function costHtml(cost: Partial<Resources>, have: Resources) {
  return `<div class="cost">${Object.entries(cost).map(([k, v]) => `<span class="${have[k as ResKey] < (v ?? 0) ? 'short' : ''}">${icon(k)}${v}</span>`).join('')}</div>`;
}

export interface UIOptions {
  ar: boolean;
  onMenu: () => void;
  onReplace?: () => void;
  onEnter?: (goblinId: string) => void;
  /** Cambiar al burgo guardado en la nube. */
  onLoadSave?: (save: SaveData) => void;
}

const CARGO_KEYS: ResKey[] = ['madera', 'piedra', 'comida', 'cristal'];
const CARGO_VALUE: Partial<Record<ResKey, number>> = { madera: 0.5, piedra: 0.6, comida: 0.4, cristal: 4 };
const ago = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 1 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : m < 48 * 60 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
};

/** HUD, hojas de pergamino, diálogos y avisos. */
export class UI {
  readonly hud: HTMLElement;
  private sheet: HTMLElement;
  private dialogue: HTMLElement;
  private toasts: HTMLElement;
  private buildHint: HTMLElement;
  private prevRes: Partial<Resources> = {};
  private current: (() => void) | null = null;
  private typeTimer = 0;
  private wardrobeSlot: Slot = 'hat';
  private preview: LivePreview | null = null;

  /** Monta (o reutiliza) la vista 3D viva del duende en el hueco `.stage` de la hoja. */
  private mountPreview(body: HTMLElement, app: Appearance) {
    const host = body.querySelector<HTMLElement>('.stage');
    if (!host) return;
    if (this.preview?.alive) { this.preview.attach(host); this.preview.set(app); }
    else this.preview = new LivePreview(host, app);
  }

  constructor(private root: HTMLElement, private game: Game, private opts: UIOptions) {
    this.hud = el(`<div id="hud">
      <div class="topbar">
        <div class="resbar wood nail">${RES_KEYS.map((k) => `<div class="res" data-r="${k}">${icon(k)}<b>0</b></div>`).join('')}<div class="res stars" data-r="stars" data-act="shop">${icon('star')}<b>0</b></div></div>
        <div class="ribbon parchment" data-act="city"><span class="cname"></span><small class="cpop"></small></div>
      </div>
      <div class="side">
        <button class="tool" data-act="time"><div class="disc wood">${icon('sun')}</div><span>Tiempo</span></button>
        <button class="tool wx" data-act="weather"><div class="disc wood">${icon('sun')}</div><span>Clima</span><i class="badge hidden" data-badge="ev">!</i></button>
        ${game.sandbox ? `<button class="tool libre" data-act="libre"><div class="disc wax">${icon('sandbox')}</div><span>Libre</span></button>` : ''}
        ${opts.ar ? `<button class="tool" data-act="replace"><div class="disc wood">${icon('ar')}</div><span>Mover</span></button>` : ''}
      </div>
      <div class="toolbar">
        <button class="tool" data-act="build"><div class="disc wood">${icon('hammer')}</div><span>Construir</span></button>
        <button class="tool" data-act="goblins"><div class="disc wood">${icon('people')}</div><span>Duendes</span></button>
        <button class="tool" data-act="quests"><div class="disc wood">${icon('scroll')}</div><span>Misiones</span><i class="badge hidden"></i></button>
        <button class="tool" data-act="play"><div class="disc wood">${icon('play')}</div><span>Juegos</span><i class="badge hidden" data-badge="req"></i></button>
        <button class="tool" data-act="expand"><div class="disc wood">${icon('expand')}</div><span>Expandir</span></button>
        <button class="tool" data-act="settings"><div class="disc wood">${icon('gear')}</div><span>Burgo</span></button>
      </div>
    </div>`);
    this.sheet = el(`<section class="sheet parchment"><header class="sheet-head wood nail"><h3 class="carved"></h3><button class="seal" data-act="close" aria-label="Cerrar">${icon('close')}</button></header><div class="tabs hidden"></div><div class="sheet-body"></div></section>`);
    this.dialogue = el(`<section id="dialogue" class="parchment"><div class="who wood carved"></div><div class="text"></div><div class="choices"></div></section>`);
    this.toasts = el(`<div id="toasts"></div>`);
    this.mg = el(`<div id="mg" class="hidden"><div class="mg-top parchment"><b class="mg-title"></b><span class="mg-score"></span><span class="mg-time"></span><button class="btn ghost mg-quit">Salir</button></div><p class="mg-hint parchment"></p><div class="mg-controls"></div></div>`);
    this.buildHint = el(`<div class="place-confirm hidden"><div class="hint-text parchment"></div>${opts.ar ? `<button class="btn wax" data-act="confirm-build">Construir aquí</button>` : ''}<button class="btn wood carved" data-act="cancel-build">Cancelar</button></div>`);
    root.append(this.hud, this.sheet, this.dialogue, this.toasts, this.buildHint, this.mg);

    // Evitar que tocar la interfaz cuente como toque en el mundo AR
    root.addEventListener('beforexrselect', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest?.('button, input, .sheet, #dialogue, .resbar, .ribbon, .sizer, .hint, .place-confirm, .mg-top, .mg-controls')) e.preventDefault();
    });

    this.sheet.addEventListener('pointerdown', () => (this.pressing = true));
    const release = () => {
      if (!this.pressing) return;
      // tras el click
      setTimeout(() => { this.pressing = false; if (this.pendingDraw) { this.pendingDraw = false; this.refresh(); } }, 0);
    };
    for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, release);
    this.hud.addEventListener('click', (e) => this.onAction((e.target as HTMLElement).closest('[data-act]')?.getAttribute('data-act')));
    this.sheet.querySelector('[data-act="close"]')!.addEventListener('click', () => this.closeSheet());
    this.buildHint.addEventListener('click', (e) => {
      const a = (e.target as HTMLElement).closest('[data-act]')?.getAttribute('data-act');
      if (a === 'cancel-build') game.startBuild(null);
      if (a === 'confirm-build') game.confirmBuildAtHover();
    });
    this.dialogue.querySelector('.text')!.addEventListener('click', () => this.finishTyping());

    game.on('resources', () => this.updateResources());
    game.on('toast', ({ text, kind }) => this.toast(text, kind));
    game.on('select', (sel) => {
      if (!sel) return this.sheet.classList.contains('open') && this.current === this.lastSelectionPanel ? this.closeSheet() : undefined;
      if (sel.kind === 'goblin') this.openGoblin(sel.id);
      else this.openBuilding(sel.id);
    });
    game.on('buildings', () => this.refresh());
    game.on('goblins', () => this.refresh());
    game.on('quests', () => { this.updateBadge(); this.refresh(); });
    game.on('city', () => this.updateCity());
    game.on('stars', () => this.refresh());
    game.on('minigame', (m) => this.showMinigame(m));
    for (const ev of ['weather', 'fiesta', 'visitors']) game.on(ev, () => { this.updateWeatherChip(); this.refresh(); });
    game.on('open-caravan', () => this.openCaravan());
    game.on('open-traveler', () => this.openTraveler());
    this.chipTimer = window.setInterval(() => this.updateWeatherChip(), 1000);
    this.hud.querySelector('.ribbon')!.classList.toggle('libre', game.sandbox);
    game.on('minigame-result', (r) => this.showResult(r));
    this.mg.querySelector('.mg-quit')!.addEventListener('click', () => game.activities.finish(true));
    game.on('buildmode', (t) => {
      this.buildHint.classList.toggle('hidden', !t);
      if (t) this.buildHint.querySelector('.hint-text')!.textContent = opts.ar ? `Apunta al suelo del burgo: ${buildingDef(t).name}` : `Toca el suelo: ${buildingDef(t).name}`;
      this.hud.querySelector('.toolbar')!.classList.toggle('hidden', !!t);
    });
    this.updateResources();
    this.updateCity();
    this.updateBadge();
    this.offCloud = cloud.onChange(() => this.refresh());
    if (cloud.conflict) setTimeout(() => this.toast('Tu cuenta tiene otro burgo guardado. Abre «Burgo» para elegir cuál conservar.', 'info'), 2500);
  }
  private offCloud: () => void;
  private chipTimer = 0;
  private lastHtml = '';
  private pressing = false;
  private pendingDraw = false;
  private mg: HTMLElement;
  private mgTimer = 0;

  private lastSelectionPanel: (() => void) | null = null;

  private onAction(a?: string | null) {
    switch (a) {
      case 'build': return this.openBuild();
      case 'goblins': return this.openGoblins();
      case 'quests': return this.openQuests();
      case 'expand': return this.openExpand();
      case 'play': return this.openPlay('juegos');
      case 'shop': return this.openPlay('tienda');
      case 'settings': return this.openSettings();
      case 'city': return this.openSettings();
      case 'replace': return this.opts.onReplace?.();
      case 'weather': return this.openWeather();
      case 'libre': return this.openSandbox();
      case 'time': {
        const v = this.game.village;
        v.timeSpeed = v.timeSpeed === 1 ? 12 : v.timeSpeed === 12 ? 0 : 1;
        this.toast(v.timeSpeed === 0 ? 'El tiempo se detiene.' : v.timeSpeed > 1 ? 'Los días pasan volando.' : 'El tiempo sigue su curso.');
        this.hud.querySelector('[data-act="time"] .disc')!.innerHTML = icon(v.night > 0.5 ? 'moon' : 'sun');
      }
    }
  }

  // ------------------------------------------------------------- HUD
  private updateResources() {
    const r = this.game.save.resources;
    for (const k of RES_KEYS) {
      const node = this.hud.querySelector(`[data-r="${k}"]`)!;
      const v = Math.floor(r[k]);
      const prev = this.prevRes[k];
      node.querySelector('b')!.textContent = String(v);
      if (prev !== undefined && v - prev >= 5) { node.classList.remove('bump'); void (node as HTMLElement).offsetWidth; node.classList.add('bump'); }
      this.prevRes[k] = v;
      (node as HTMLElement).style.display = k === 'cristal' && v === 0 && !this.game.save.buildings.some((b) => b.type === 'torre') ? 'none' : '';
    }
    this.hud.querySelector('[data-r="stars"] b')!.textContent = String(this.game.activities.save.stars);
    this.hud.querySelector('.cpop')!.textContent = `· ${this.game.population()}/${this.game.housing()} duendes · ánimo ${Math.round(this.game.avgMood() * 100)}%`;
  }

  private updateWeatherChip() {
    const s = this.game.events.status();
    const chip = this.hud.querySelector('[data-act="weather"]');
    if (!chip) return;
    const ic = s.fiesta > 0 ? 'party' : s.icon;
    const disc = chip.querySelector('.disc')!;
    if (disc.getAttribute('data-ic') !== ic) { disc.setAttribute('data-ic', ic); disc.innerHTML = icon(ic); }
    chip.querySelector('span')!.textContent = s.fiesta > 0 ? `Fiesta ${Math.ceil(s.fiesta)}s` : s.weather;
    chip.querySelector('[data-badge="ev"]')!.classList.toggle('hidden', !(s.caravan || s.traveler));
  }

  private updateCity() {
    this.hud.querySelector('.cname')!.textContent = this.game.save.cityName;
  }

  private updateBadge() {
    const n = this.game.save.quests.filter((q) => q.status === 'offered' || (q.status === 'active' && (() => { const [p, t] = questById(q.id).progress(this.game.save); return p >= t; })())).length;
    const b = this.hud.querySelector('[data-act="quests"] .badge')!;
    b.textContent = String(n);
    b.classList.toggle('hidden', n === 0);
    const a = this.game.activities;
    const ready = a.save.requests.filter((r) => { const [p, t] = a.reqProgress(r); return p >= t; }).length;
    const rb = this.hud.querySelector('[data-badge="req"]')!;
    rb.textContent = String(ready || a.save.requests.length);
    rb.classList.toggle('hidden', a.save.requests.length === 0);
  }

  toast(text: string, kind = 'info') {
    const t = el(`<div class="toast parchment ${kind}">${esc(text)}</div>`);
    this.toasts.append(t);
    while (this.toasts.children.length > 3) this.toasts.firstElementChild!.remove();
    setTimeout(() => t.remove(), 5200);
  }

  // ------------------------------------------------------------ hojas
  private openSheet(title: string, render: () => string, bind: (body: HTMLElement) => void, tabs?: { id: string; label: string; sel: boolean }[], onTab?: (id: string) => void) {
    this.closeDialogue();
    const draw = () => {
      this.sheet.querySelector('h3')!.textContent = title;
      const tabsEl = this.sheet.querySelector('.tabs') as HTMLElement;
      tabsEl.classList.toggle('hidden', !tabs);
      if (tabs) {
        tabsEl.innerHTML = tabs.map((t) => `<button class="tab ${t.sel ? 'sel' : ''}" data-tab="${t.id}">${t.label}</button>`).join('');
        tabsEl.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => onTab?.(b.getAttribute('data-tab')!)));
      }
      const body = this.sheet.querySelector('.sheet-body') as HTMLElement;
      const html = render();
      if (same && html === this.lastHtml) return; // nada cambió: no tocar los botones
      if (same && this.pressing) { this.pendingDraw = true; return; } // espera a que se levante el dedo
      this.lastHtml = html;
      body.innerHTML = html;
      bind(body);
    };
    let same = false;
    this.current = () => { same = true; draw(); };
    draw();
    this.sheet.classList.add('open');
  }

  closeSheet() {
    this.sheet.classList.remove('open');
    this.current = null;
    if (this.game.selection) this.game.select(null);
  }

  private refresh() {
    if (this.current && this.sheet.classList.contains('open')) this.current();
    this.updateResources();
  }

  openBuild() {
    const g = this.game;
    const tab = this.buildTab;
    const tabs = [{ id: 'edificios', label: 'Edificios', sel: tab === 'edificios' }, { id: 'deco', label: 'Decoración', sel: tab === 'deco' }];
    this.openSheet('Construir', () => {
      const r = g.save.resources;
      const list = Game.allBuildable().filter((d) => !!d.deco === (tab === 'deco'));
      return `<p class="lore">${tab === 'deco' ? 'Adornos para la plaza y los caminos: baratos, alegran a los duendes y apenas se desgastan.' : 'Elige qué levantar. Los edificios miran siempre hacia ti.'}</p><div class="cards ${tab === 'deco' ? 'deco' : ''}">${list.map((d) => {
        const locked = d.requires && g.salonLevel < d.requires && !g.sandbox;
        const th = buildingThumb(d.id, 1, 150);
        return `<button class="card ${locked ? 'locked' : ''}" data-b="${d.id}">${th ? `<span class="bthumb"><img src="${th}" alt=""></span>` : `<span class="ic">${icon(d.icon)}</span>`}<b>${d.name}</b><p>${d.desc}</p>${locked ? `<span class="lock">Salón del Burgo nivel ${d.requires}</span>` : costHtml(costFor(d, 1), r)}</button>`;
      }).join('')}</div>`;
    }, (body) => {
      body.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => {
        const d = buildingDef(b.getAttribute('data-b')!);
        if (d.requires && g.salonLevel < d.requires && !g.sandbox) return this.toast(`Mejora el Salón del Burgo a nivel ${d.requires}.`, 'warn');
        if (!g.canAfford(costFor(d, 1))) return this.toast('Faltan recursos.', 'warn');
        this.closeSheet();
        g.startBuild(d.id);
      }));
    }, tabs, (t) => { this.buildTab = t as 'edificios' | 'deco'; this.openBuild(); });
  }
  private buildTab: 'edificios' | 'deco' = 'edificios';

  // ------------------------------------------------------------ clima y sucesos
  private openWeather() {
    const g = this.game;
    const ev = g.events;
    this.openSheet('Clima y sucesos', () => {
      const s = ev.status();
      return `<div class="wx-now"><span class="wx-ic">${icon(s.icon)}</span><div><b>${s.weather}</b><p>${s.effect}</p></div></div>
        <div class="wx-list">${WEATHERS.map((w) => `<span class="wx-pill ${w.id === ev.weather ? 'sel' : ''}">${icon(w.icon)}${w.name}</span>`).join('')}</div>
        <p class="note">El tiempo cambia solo cada pocos minutos según el lugar del burgo.</p>
        <h4 class="section">Ahora en el burgo</h4>
        <div class="ev-list">
          ${s.fiesta > 0 ? `<div class="ev on">${icon('party')}<span><b>Fiesta</b><small>Quedan ${Math.ceil(s.fiesta)} s. Toca el suelo para lanzar fuegos artificiales.</small></span></div>` : ''}
          ${s.caravan ? `<button class="ev on" data-a="caravan">${icon('cart')}<span><b>Caravana mercader</b><small>Tiene trueques para ti.</small></span></button>` : ''}
          ${s.traveler ? `<button class="ev on" data-a="traveler">${icon('travel')}<span><b>Duende viajero</b><small>Quiere quedarse a vivir.</small></span></button>` : ''}
          ${!s.fiesta && !s.caravan && !s.traveler ? `<p class="note">Todo tranquilo. De vez en cuando llegan cofres, caravanas, viajeros y fiestas: estate atento.</p>` : ''}
        </div>`;
    }, (body) => {
      body.querySelector('[data-a="caravan"]')?.addEventListener('click', () => this.openCaravan());
      body.querySelector('[data-a="traveler"]')?.addEventListener('click', () => this.openTraveler());
    });
  }

  private openCaravan() {
    const g = this.game;
    const ev = g.events;
    const st = ev.visitorStyle('caravana');
    const face = st ? portrait(appearanceOf(st), 'head', 120) : '';
    const list = (p: Partial<Resources>) => Object.entries(p).map(([k, v]) => `<span>${icon(k)}${v}</span>`).join('');
    this.openSheet('Caravana mercader', () => {
      if (!ev.caravanHere && !ev.offers.some((o) => !o.done)) return `<p class="lore">La caravana ya se ha ido. Volverá otro día.</p>`;
      return `<div class="visitor">${face ? `<img src="${face}" alt="">` : ''}<blockquote class="letter">«¡Buenas, vecinos! Traigo de todo un poco. ¿Hacemos tratos?»</blockquote></div>
        <div class="offers">${ev.offers.map((o, i) => `<div class="offer ${o.done ? 'done' : ''}"><div class="give"><small>Das</small>${list(o.give)}</div><span class="arrow">➜</span><div class="get"><small>Recibes</small>${list(o.get)}${o.stars ? `<span>${icon('star')}${o.stars}</span>` : ''}</div>
          <button class="btn ${o.done ? 'ghost' : 'wax'}" data-o="${i}" ${o.done || !g.canAfford(o.give) ? 'disabled' : ''}>${o.done ? 'Hecho' : 'Cambiar'}</button></div>`).join('')}</div>
        <p class="note">La caravana se queda unos minutos.</p>`;
    }, (body) => body.querySelectorAll<HTMLElement>('[data-o]').forEach((b) => b.addEventListener('click', () => { ev.trade(+b.dataset.o!); this.refresh(); })));
  }

  private openTraveler() {
    const g = this.game;
    const ev = g.events;
    const st = ev.visitorStyle('viajero');
    if (!st) return;
    const face = portrait(appearanceOf(st), 'full', 200);
    this.openSheet('Duende viajero', () => {
      if (!ev.visitorStyle('viajero')) return `<p class="lore">El viajero siguió su camino.</p>`;
      const free = g.housing() - g.population();
      return `<div class="visitor big">${face ? `<img src="${face}" alt="">` : ''}<div><b>${esc(st.name)}</b><small>${PERSONALITY_NAMES[st.personality]} · ${speciesById(st.species).name}</small>
        <blockquote class="letter">«Vengo de muy lejos y me encanta vuestro burgo. ¿Me puedo quedar a vivir?»</blockquote></div></div>
        <p class="note">${g.sandbox ? 'En el modo libre siempre hay sitio.' : free > 0 ? `Hay ${free} cama${free > 1 ? 's' : ''} libre${free > 1 ? 's' : ''}.` : 'No queda ninguna cama: construye o mejora una cabaña primero.'}</p>
        <div class="row"><button class="btn wax" data-a="yes" ${!g.sandbox && free <= 0 ? 'disabled' : ''}>¡Bienvenido!</button><button class="btn wood carved" data-a="no">Hoy no</button></div>`;
    }, (body) => {
      body.querySelector('[data-a="yes"]')?.addEventListener('click', () => { if (ev.welcome(true)) this.closeSheet(); });
      body.querySelector('[data-a="no"]')?.addEventListener('click', () => { ev.welcome(false); this.closeSheet(); });
    });
  }

  // ------------------------------------------------------------ modo libre
  private libreTab: 'mundo' | 'cielo' | 'duendes' = 'cielo';

  private openSandbox(tab = this.libreTab) {
    const g = this.game;
    const v = g.village;
    const ev = g.events;
    this.libreTab = tab;
    const tabs = [{ id: 'cielo', label: 'Cielo y sucesos', sel: tab === 'cielo' }, { id: 'mundo', label: 'Mundo', sel: tab === 'mundo' }, { id: 'duendes', label: 'Duendes', sel: tab === 'duendes' }];
    const render = () => {
      if (tab === 'cielo') return `<div class="field"><label>Hora del día</label><input type="range" class="slider" data-in="hour" min="0" max="100" value="${Math.round(v.time * 100)}"><div class="hours"><span>00h</span><span>06h</span><span>12h</span><span>18h</span><span>24h</span></div></div>
        <div class="field"><label>Velocidad del tiempo</label><div class="row">${[[0, 'Pausa'], [1, 'Normal'], [12, '×12'], [60, '×60']].map(([s, n]) => `<button class="btn ${v.timeSpeed === s ? 'wax' : 'wood carved'}" data-speed="${s}">${n}</button>`).join('')}</div></div>
        <div class="field"><label>Clima</label><div class="wx-grid">${WEATHERS.map((w) => `<button class="wx-btn ${!ev.autoWeather && ev.weather === w.id ? 'sel' : ''}" data-wx="${w.id}">${icon(w.icon)}<b>${w.name}</b></button>`).join('')}<button class="wx-btn ${ev.autoWeather ? 'sel' : ''}" data-wx="auto">${icon('dice')}<b>Automático</b></button></div></div>
        <div class="field"><label>Lanzar un suceso</label><div class="ev-grid">${EVENT_DEFS.map((e) => `<button class="ev-btn" data-ev="${e.id}">${icon(e.icon)}<b>${e.name}</b><small>${e.desc}</small></button>`).join('')}</div></div>`;
      if (tab === 'mundo') return `<div class="field"><label>Herramientas</label><div class="ev-grid">
          <button class="ev-btn" data-w="dig">${icon('expand')}<b>Excavar todo</b><small>El burgo llega al fondo (${g.save.expansions}/${MAX_EXPANSIONS}).</small></button>
          <button class="ev-btn" data-w="hamlets">${icon('travel')}<b>Fundar las aldeas</b><small>Ocupa todas las parcelas vecinas.</small></button>
          <button class="ev-btn" data-w="max">${icon('star')}<b>Todo al máximo</b><small>Edificios y aldeas a su nivel más alto.</small></button>
          <button class="ev-btn" data-w="fix">${icon('hammer')}<b>Reparar todo</b><small>Todo como nuevo.</small></button>
          <button class="ev-btn" data-w="nodes">${icon('chest')}<b>Lluvia de recursos</b><small>Troncos, vetas, setas y geodas para recoger.</small></button>
        </div></div>
        <div class="field"><label>Mudar el burgo a otro lugar</label><div class="biome-pick">${BIOMES.map((b) => `<button class="btn ${b.id === g.save.biomeId ? 'wax' : 'wood carved'}" data-biome="${b.id}">${b.name}</button>`).join('')}</div>
        <p class="note">El burgo se vuelve a abrir en el lugar elegido, con todo lo construido.</p></div>`;
      return `<p class="lore">Toca un duende para invitarlo al burgo. En el modo libre no hace falta cama.</p>
        <div class="summon">${STYLES.map((st) => { const f = portrait(appearanceOf(st), 'head', 96); return `<button class="sum" data-st="${st.id}">${f ? `<img src="${f}" alt="">` : ''}<small>${esc(st.name)}</small></button>`; }).join('')}</div>
        <div class="row"><button class="btn wood carved" data-a="party">${icon('party')} Fiesta para todos</button></div>`;
    };
    this.openSheet('Modo libre', render, (body) => {
      const hour = body.querySelector<HTMLInputElement>('[data-in="hour"]');
      hour?.addEventListener('input', () => { v.time = +hour.value / 100; });
      body.querySelectorAll<HTMLElement>('[data-speed]').forEach((b) => b.addEventListener('click', () => { v.timeSpeed = +b.dataset.speed!; this.refresh(); }));
      body.querySelectorAll<HTMLElement>('[data-wx]').forEach((b) => b.addEventListener('click', () => {
        const w = b.dataset.wx!;
        if (w === 'auto') { ev.autoWeather = true; this.toast('El clima vuelve a cambiar solo.'); }
        else { ev.autoWeather = false; ev.setWeather(w as WeatherKind); }
        this.refresh();
      }));
      body.querySelectorAll<HTMLElement>('[data-ev]').forEach((b) => b.addEventListener('click', () => { if (ev.trigger(b.dataset.ev as never)) this.closeSheet(); }));
      body.querySelectorAll<HTMLElement>('[data-w]').forEach((b) => b.addEventListener('click', () => { this.worldTool(b.dataset.w!); this.refresh(); }));
      body.querySelectorAll<HTMLElement>('[data-biome]').forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.biome === g.save.biomeId) return;
        g.persist();
        const s = JSON.parse(JSON.stringify(g.save)) as SaveData;
        s.biomeId = b.dataset.biome!;
        this.opts.onLoadSave?.(s);
      }));
      body.querySelectorAll<HTMLElement>('[data-st]').forEach((b) => b.addEventListener('click', () => {
        const st = STYLES.find((x) => x.id === b.dataset.st)!;
        const p = freeSpots(g, 1, 1)[0];
        g.adopt(st, p?.x ?? 0, p?.z ?? 2);
      }));
      body.querySelector('[data-a="party"]')?.addEventListener('click', () => { if (ev.trigger('fiesta')) this.closeSheet(); });
    }, tabs, (t) => this.openSandbox(t as 'mundo' | 'cielo' | 'duendes'));
  }

  private worldTool(id: string) {
    const g = this.game;
    g.quiet = true;
    try { this.worldToolRun(id); } finally { g.quiet = false; }
  }

  private worldToolRun(id: string) {
    const g = this.game;
    if (id === 'dig') { let n = 0; while (g.save.expansions < MAX_EXPANSIONS && n++ < 20) g.expand(); }
    if (id === 'hamlets') {
      const used = new Set((g.save.hamlets ?? []).map((h) => h.slot));
      HAMLET_SLOTS.filter((s) => !used.has(s.id)).forEach((s, i) => g.foundHamlet(s.id, HAMLET_KINDS[(i + (g.save.hamlets?.length ?? 0)) % HAMLET_KINDS.length].id));
    }
    if (id === 'max') {
      for (const b of [...g.save.buildings]) { let n = 0; while (b.level < buildingDef(b.type).maxLevel && n++ < 6) g.upgrade(b.uid); }
      for (const h of [...(g.save.hamlets ?? [])]) { let n = 0; while (h.level < HAMLET_MAX_LEVEL && n++ < 4) g.upgradeHamlet(h.slot); }
    }
    if (id === 'fix') for (const b of g.save.buildings) if (b.condition < 1) g.repair(b.uid);
    if (id === 'nodes') for (const k of ['tronco', 'veta', 'seta', 'geoda', 'tronco', 'veta'] as const) g.activities.spawnNode(k, Math.random() < 0.3);
  }

  openBuilding(uid: string) {
    const g = this.game;
    const draw = () => {
      const pb = g.village.buildings.get(uid);
      if (!pb) { this.closeSheet(); return ''; }
      const b = pb.data, def = pb.def;
      const prod = def.produce ? Object.entries(def.produce).map(([k, v]) => `${icon(k)} ${Math.round((v as number) * [0, 1, 1.8, 2.6, 3.4][b.level])}/min`).join(' ') : '—';
      const workers = g.save.goblins.filter((x) => x.jobId === uid).map((x) => x.name.split(' ')[0]);
      const residents = g.save.goblins.filter((x) => x.homeId === uid).map((x) => x.name.split(' ')[0]);
      const r = g.save.resources;
      const canUp = b.level < def.maxLevel;
      const now = buildingThumb(b.type, b.level, 180), next = canUp ? buildingThumb(b.type, b.level + 1, 180) : '';
      return `${now ? `<div class="bstage"><figure><img src="${now}" alt=""><figcaption>Ahora</figcaption></figure>${next ? `<span class="arrow">➜</span><figure class="next"><img src="${next}" alt=""><figcaption>Nivel ${b.level + 1}</figcaption></figure>` : ''}</div>` : ''}
        <p class="lore">${def.desc}</p>
        <dl class="kv"><dt>Nivel</dt><dd>${'★'.repeat(b.level)}${'☆'.repeat(def.maxLevel - b.level)}</dd>
        <dt>Estado</dt><dd>${Math.round(b.condition * 100)}%<div class="meter ${b.condition < 0.45 ? 'warn' : ''}"><i style="width:${b.condition * 100}%"></i></div></dd>
        ${def.produce ? `<dt>Produce</dt><dd class="cost">${prod}</dd>` : ''}
        ${def.workers ? `<dt>Trabaja</dt><dd>${workers.join(', ') || '<i>nadie (rinde menos)</i>'}</dd>` : ''}
        ${def.housing ? `<dt>Viven</dt><dd>${residents.join(', ') || '<i>vacía</i>'} (${1 + b.level} camas)</dd>` : ''}
        ${def.happiness ? `<dt>Ánimo</dt><dd>+${Math.round(def.happiness * b.level * 100)}% al burgo</dd>` : ''}</dl>
        <div class="row">
          ${canUp ? `<button class="btn wax" data-a="up">Mejorar</button>` : ''}
          ${b.condition < 0.98 ? `<button class="btn wood carved" data-a="fix">Reparar</button>` : ''}
        </div>
        ${canUp ? `<div class="row"><small>Mejora:</small>${costHtml(costFor(def, b.level + 1), r)}</div>` : ''}
        ${b.condition < 0.98 ? `<div class="row"><small>Reparación:</small>${costHtml(g.repairCost(b), r)}</div>` : ''}
        ${this.skinHtml(uid)}
        ${b.type === 'globo' ? this.balloonHtml() : ''}
        ${b.type !== 'salon' ? `<hr class="ink"><button class="btn ghost" data-a="del">Derribar</button>` : ''}`;
    };
    const panel = () => this.openSheet(buildingDef(g.village.buildings.get(uid)?.data.type ?? 'cabana').name, draw, (body) => {
      body.querySelector('[data-a="up"]')?.addEventListener('click', () => g.upgrade(uid));
      body.querySelector('[data-a="fix"]')?.addEventListener('click', () => g.repair(uid));
      body.querySelectorAll<HTMLElement>('[data-skin]').forEach((x) => x.addEventListener('click', () => { g.activities.setSkin(uid, x.dataset.skin!); this.refresh(); }));
      body.querySelectorAll<HTMLElement>('[data-balloon]').forEach((x) => x.addEventListener('click', () => { g.activities.setBalloon(x.dataset.balloon!); this.refresh(); }));
      body.querySelector('[data-play="globo"]')?.addEventListener('click', () => g.activities.start('globo'));
      const del = body.querySelector('[data-a="del"]') as HTMLButtonElement | null;
      del?.addEventListener('click', () => {
        if (del.dataset.sure) g.demolish(uid);
        else { del.dataset.sure = '1'; del.textContent = '¿Seguro? Toca otra vez'; }
      });
    });
    this.lastSelectionPanel = panel;
    panel();
    this.lastSelectionPanel = this.current;
  }

  openGoblin(id: string, tab: 'ficha' | 'ropa' = 'ficha') {
    const g = this.game;
    const gob = g.goblin(id);
    if (!gob) return;
    if (gob.guest) return this.openGuest(id);
    const d = gob.data;
    const tabs = [{ id: 'ficha', label: 'Ficha', sel: tab === 'ficha' }, { id: 'ropa', label: 'Vestuario', sel: tab === 'ropa' }, { id: 'hablar', label: 'Hablar', sel: false }];
    const onTab = (t: string) => (t === 'hablar' ? this.talk(id) : this.openGoblin(id, t as 'ficha' | 'ropa'));
    const meter = (label: string, v: number) => `<dt>${label}</dt><dd><div class="meter ${v < 0.3 ? 'warn' : ''}"><i style="width:${Math.round(v * 100)}%"></i></div></dd>`;
    const render = () => {
      if (tab === 'ficha') {
        const home = d.homeId ? 'Cabaña' : '<i>sin casa</i>';
        const job = d.jobId ? buildingDef(g.village.buildings.get(d.jobId)?.data.type ?? 'cabana').name : '<i>sin oficio</i>';
        return `<div class="stage small"><span class="stage-hint">Arrastra para girar · doble toque: baile</span></div>
          <div class="name-edit"><input maxlength="28" value="${esc(d.name)}" aria-label="Nombre"><button class="btn wax" data-a="name">Bautizar</button></div>
          <p class="lore">${styleById(d.styleId).name} · ${speciesById(d.species).name} · ${PERSONALITY_NAMES[d.personality]}</p>
          <dl class="kv">${meter('Saciedad', d.hunger)}${meter('Energía', d.energy)}${meter('Ánimo', d.mood)}${meter('Amistad', d.friendship)}
          <dt>Hogar</dt><dd>${home}</dd><dt>Oficio</dt><dd>${job}</dd>
          ${d.away ? `<dt>Viaje</dt><dd>En ${esc(g.tripName(d))}</dd>` : ''}</dl>
          <div class="row"><button class="btn wood carved" data-a="talk">Hablar</button><button class="btn wood carved" data-a="trip" ${d.away ? 'disabled' : ''}>Enviar de viaje</button><button class="btn wood carved" data-a="exped" ${d.away ? 'disabled' : ''}>${icon('beetle')} Expedición</button></div>
          ${!this.opts.ar && this.opts.onEnter ? `<div class="row"><button class="btn ghost" data-a="enter">Entrar al burgo con ${esc(d.name.split(' ')[0])}</button></div>` : ''}`;
      }
      const slot = this.wardrobeSlot;
      const items = WARDROBE[slot];
      const look = appearanceOf(d);
      const framing = slot === 'hat' ? 'head' : 'full';
      return `<div class="stage"><span class="stage-hint">Arrastra para girar · doble toque: baile</span></div>
        <div class="slots">${(Object.keys(SLOT_NAMES) as Slot[]).map((s) => `<button class="tab ${s === slot ? 'sel' : ''}" data-slot="${s}">${SLOT_NAMES[s]}</button>`).join('')}</div>
        <div class="items visual">${items.map((it) => {
          const locked = it.unlock && !g.save.questsDone.includes(it.unlock);
          const pay = it.stars && !g.activities.owns(`garment:${slot}:${it.id}`);
          const thumb = portrait({ ...look, outfit: { ...look.outfit, [slot]: it.id } }, framing, 132);
          return `<button class="item ${d.outfit[slot] === it.id ? 'sel' : ''} ${locked || pay ? 'locked' : ''}" data-item="${it.id}"><span class="thumb ${framing}">${thumb ? `<img src="${thumb}" alt="">` : ''}${locked ? `<i class="badge">${icon('lock')}</i>` : pay ? `<i class="badge star">${icon('star')}${it.stars}</i>` : ''}</span><b>${it.name}</b><small>${locked ? 'Se gana con una misión' : it.desc}</small></button>`;
        }).join('')}</div>
        <div class="field"><label>Tinte de ${SLOT_NAMES[slot].toLowerCase()}</label><div class="dyes">${DYES.map((c) => `<button class="dye ${d.colors[slot] === c.color ? 'sel' : ''}" data-dye="${c.color}" title="${c.name}" style="background:${hex(c.color)}"></button>`).join('')}</div></div>`;
    };
    const bind = (body: HTMLElement) => {
      body.querySelector('[data-a="name"]')?.addEventListener('click', () => g.rename(id, (body.querySelector('input') as HTMLInputElement).value));
      body.querySelector('input')?.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') g.rename(id, (e.target as HTMLInputElement).value); });
      body.querySelector('[data-a="talk"]')?.addEventListener('click', () => this.talk(id));
      body.querySelector('[data-a="trip"]')?.addEventListener('click', () => this.openTrip(id));
      body.querySelector('[data-a="exped"]')?.addEventListener('click', () => this.openExpedition(id));
      body.querySelector('[data-a="enter"]')?.addEventListener('click', () => { this.sheet.classList.remove('open'); this.opts.onEnter?.(id); });
      body.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => { this.wardrobeSlot = b.getAttribute('data-slot') as Slot; this.openGoblin(id, 'ropa'); }));
      body.querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', () => g.setGarment(id, this.wardrobeSlot, b.getAttribute('data-item')!)));
      body.querySelectorAll('[data-dye]').forEach((b) => b.addEventListener('click', () => g.setDye(id, this.wardrobeSlot, Number(b.getAttribute('data-dye')))));
      this.mountPreview(body, appearanceOf(d));
    };
    this.openSheet(d.name, render, bind, tabs, onTab);
    this.lastSelectionPanel = this.current;
  }

  /** Ficha de un visitante de otro jugador. */
  private openGuest(id: string) {
    const gob = this.game.goblin(id);
    if (!gob?.guest) return;
    const gu = gob.guest;
    const d = gob.data;
    this.openSheet(d.name, () => `<p class="lore">Viajero de <b>${esc(gu.from)}</b>, el burgo ${esc(de(gu.ruler))}.</p>
      <dl class="kv"><dt>Estilo</dt><dd>${styleById(d.styleId).name}</dd><dt>Carácter</dt><dd>${PERSONALITY_NAMES[d.personality]}</dd>
      ${Object.keys(gu.cargo).length ? `<dt>Carga</dt><dd>${Object.entries(gu.cargo).map(([k, n]) => `${n} de ${k}`).join(', ')}</dd>` : ''}</dl>
      ${gu.note ? `<blockquote class="letter">«${esc(gu.note)}»</blockquote>` : ''}
      <div class="row"><button class="btn wood carved" data-a="talk">Hablar</button></div>
      <p class="note">Se quedará un rato y luego volverá a su burgo.</p>`,
    (body) => body.querySelector('[data-a="talk"]')?.addEventListener('click', () => this.talk(id)));
    this.lastSelectionPanel = this.current;
  }

  // ------------------------------------------------------------ viajes
  private trip = { goblin: '', dest: '', cargo: {} as Partial<Record<ResKey, number>>, note: '', list: null as CloudNeighbor[] | null, loading: false, error: '', busy: false };

  /** Elegir destino (burgos reales o de cuento) y la carga para vender. */
  openTrip(id: string) {
    const g = this.game;
    const gob = g.goblin(id);
    if (!gob) return;
    const t = this.trip;
    Object.assign(t, { goblin: id, dest: '', cargo: {}, note: '', list: null, loading: cloud.signedIn, error: '', busy: false });
    const first = esc(gob.data.name.split(' ')[0]);
    if (cloud.signedIn) cloud.neighbors(12).then((l) => { t.list = l; }).catch((e) => { t.error = cloudError(e); }).finally(() => { t.loading = false; if (t.goblin === id) this.refresh(); });
    const total = () => CARGO_KEYS.reduce((a, k) => a + (t.cargo[k] ?? 0), 0);
    const render = () => {
      const real = t.list ?? [];
      const dest = real.find((n) => n.id === t.dest);
      const card = (sel: boolean, idv: string, name: string, sub: string, tale = false) => `<button class="dest ${sel ? 'sel' : ''} ${tale ? 'tale' : ''}" data-d="${idv}"><b>${name}</b><small>${sub}</small></button>`;
      let html = `<p class="lore">¿Adónde viaja ${first}?</p>`;
      if (cloud.enabled) {
        html += `<div class="field"><label>Burgos de otros jugadores</label>`;
        if (!cloud.signedIn) html += `<p class="note">Entra con tu cuenta (Burgo › Cuenta y vecinos) para visitar burgos de verdad y vender en sus mercados.</p>`;
        else if (t.loading) html += `<p class="note">Buscando caminos…</p>`;
        else if (t.error) html += `<p class="note">${esc(t.error)}</p>`;
        else if (!real.length) html += `<p class="note">Aún no hay burgos vecinos abiertos. ¡Invita a alguien a fundar el suyo!</p>`;
        else html += `<div class="dests">${real.map((n) => card(n.id === t.dest, n.id, esc(n.name), `${esc(de(n.ruler))} · ${n.population} duendes${n.has_market ? ' · <i class="mk">mercado</i>' : ''}`)).join('')}</div>`;
        html += `</div>`;
      }
      html += `<div class="field"><label>Burgos de cuento</label><div class="dests">${NEIGHBORS.map((n) => card(n.id === t.dest, n.id, n.name, `en ${n.ruler}`, true)).join('')}</div></div>`;
      if (dest) {
        const r = g.save.resources;
        const value = CARGO_KEYS.reduce((a, k) => a + (t.cargo[k] ?? 0) * (CARGO_VALUE[k] ?? 0), 0);
        html += `<div class="field"><label>Carga para vender (máx. 80)</label>${CARGO_KEYS.map((k) => `<div class="stepper"><span class="ic">${icon(k)}</span><span class="grow">${RES_NAMES[k]} <small>(${Math.floor(r[k])})</small></span><button class="btn wood" data-c="${k}" data-n="-1" aria-label="Menos">−</button><b>${t.cargo[k] ?? 0}</b><button class="btn wood" data-c="${k}" data-n="1" aria-label="Más">+</button></div>`).join('')}
          <p class="note">${dest.has_market ? (value > 0 ? `Si lo vende todo, traerá unas ${Math.ceil(value * 1.25) + 2} monedas de oro.` : 'Su mercado compra madera, piedra, comida y cristal.') : 'Ese burgo no tiene mercado: la carga volverá contigo.'}</p></div>
          <div class="field"><label>Mensaje para ${esc(dest.ruler)}</label><input class="letter-in" data-in="note" maxlength="140" placeholder="Opcional" value="${esc(t.note)}"></div>`;
      }
      html += `<div class="row"><button class="btn wax" data-a="go" ${!t.dest || t.busy ? 'disabled' : ''}>${t.busy ? 'Preparando el hatillo…' : 'Partir'}</button></div>`;
      return html;
    };
    const bind = (body: HTMLElement) => {
      body.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => { t.dest = b.getAttribute('data-d')!; this.refresh(); }));
      body.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => {
        const k = b.getAttribute('data-c') as ResKey;
        const step = k === 'cristal' ? 1 : 5;
        const cur = t.cargo[k] ?? 0;
        const max = Math.min(50, Math.floor(g.save.resources[k]), cur + 80 - total());
        t.cargo[k] = Math.max(0, Math.min(max, cur + Number(b.getAttribute('data-n')) * step));
        this.refresh();
      }));
      body.querySelector('[data-in="note"]')?.addEventListener('input', (e) => { t.note = (e.target as HTMLInputElement).value; });
      body.querySelector('[data-a="go"]')?.addEventListener('click', async () => {
        if (!t.dest || t.busy) return;
        const real = t.list?.find((n) => n.id === t.dest);
        const tale = NEIGHBORS.find((n) => n.id === t.dest);
        t.busy = true;
        this.refresh();
        const ok = await g.sendTrip(id, real ? { kind: 'cloud', id: real.id, name: real.name, ruler: real.ruler, hasMarket: real.has_market } : { kind: 'tale', id: tale!.id, name: tale!.name, ruler: tale!.ruler }, real ? { ...t.cargo } : {}, t.note);
        t.busy = false;
        if (ok) this.closeSheet();
        else this.refresh();
      });
    };
    this.openSheet(`Viaje de ${gob.data.name.split(' ')[0]}`, render, bind);
  }

  openGoblins() {
    const g = this.game;
    this.openSheet(`Duendes de ${g.save.cityName}`, () => `<div class="gob-list">${g.save.goblins.map((d) => {
      const job = d.away ? `de viaje a ${esc(g.tripName(d))}` : d.jobId ? `trabaja en ${buildingDef(g.village.buildings.get(d.jobId)?.data.type ?? 'cabana').name.toLowerCase()}` : 'sin oficio';
      const q = g.save.quests.find((x) => x.giver === d.id && x.status === 'offered') || g.activities.requestOf(d.id);
      return `<button class="gob-row" data-g="${d.id}"><span class="face">${portrait(appearanceOf(d), 'head', 96) ? `<img src="${portrait(appearanceOf(d), 'head', 96)}" alt="">` : ''}</span><span class="grow"><b>${esc(d.name)}${q ? ' ·  !' : ''}</b><small>${PERSONALITY_NAMES[d.personality]} · ${job}</small></span></button>`;
    }).join('')}</div><p class="note">Vivienda: ${g.population()} de ${g.housing()} camas. Construye cabañas para atraer vecinos.</p>`, (body) => {
      body.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => g.select({ kind: 'goblin', id: b.getAttribute('data-g')! })));
    });
  }

  openQuests() {
    const g = this.game;
    this.openSheet('Misiones', () => {
      const list = g.save.quests.filter((q) => q.status !== 'done');
      if (!list.length) return `<p class="lore">Nadie te ha pedido nada todavía. Habla con los duendes que tengan un rombo dorado sobre la cabeza.</p>`;
      return list.map((q) => {
        const def = questById(q.id);
        const giver = g.save.goblins.find((x) => x.id === q.giver)?.name.split(' ')[0] ?? 'alguien';
        const [p, t] = def.progress(g.save);
        const ready = q.status === 'active' && p >= t;
        const status = q.status === 'offered' ? `Habla con ${giver} para aceptarla.` : ready ? `¡Cumplida! Vuelve con ${giver} por tu recompensa.` : `${Math.min(p, t)} / ${t}`;
        return `<div class="quest ${q.status} ${ready ? 'ready' : ''}"><b>${def.title}</b><p>${def.goal}</p><p><i>${status}</i></p>${costHtml(def.reward, { madera: 1e9, piedra: 1e9, comida: 1e9, oro: 1e9, cristal: 1e9 })}</div>`;
      }).join('') + `<p class="note">Misiones completadas: ${g.save.questsDone.length}</p>`;
    }, () => {});
  }

  // ------------------------------------------------------------ juegos, peticiones y tienda
  private playTab: 'juegos' | 'peticiones' | 'tienda' = 'juegos';

  openPlay(tab: 'juegos' | 'peticiones' | 'tienda' = this.playTab) {
    const g = this.game;
    const a = g.activities;
    this.playTab = tab;
    const RICH = { madera: 1e9, piedra: 1e9, comida: 1e9, oro: 1e9, cristal: 1e9 };
    const tabs = [
      { id: 'juegos', label: 'Juegos', sel: tab === 'juegos' },
      { id: 'peticiones', label: `Peticiones${a.save.requests.length ? ` (${a.save.requests.length})` : ''}`, sel: tab === 'peticiones' },
      { id: 'tienda', label: 'Estrellas', sel: tab === 'tienda' },
    ];
    const render = () => {
      const head = `<p class="stars-head">${icon('star')} <b>${a.save.stars}</b> estrellas</p>`;
      if (tab === 'juegos') {
        return head + `<div class="mg-list">${MINIGAMES.map((m) => {
          const why = a.unavailable(m.id);
          const cd = m.id === 'cuervos' ? 0 : a.cooldownLeft(m.id);
          const best = a.save.best[m.id];
          return `<div class="mg-card ${why ? 'off' : ''}"><div class="mg-ico">${icon(m.icon)}</div><div class="grow"><b>${m.name}</b><small>${why ?? m.desc}</small>${best ? `<small class="best">Récord: ${best}</small>` : ''}</div>
            <button class="btn wax" data-play="${m.id}" ${why || cd ? 'disabled' : ''}>${cd ? `${cd} s` : 'Jugar'}</button></div>`;
        }).join('')}</div><p class="note">Los juegos dan recursos y estrellas. Toca troncos, vetas y setas que aparecen por el burgo para recogerlos a mano.</p>`;
      }
      if (tab === 'peticiones') {
        if (!a.save.requests.length) return head + `<p class="lore">Nadie necesita nada ahora mismo. Los duendes te pedirán favores según su oficio: búscalos con un rombo dorado sobre la cabeza.</p>`;
        return head + a.save.requests.map((r) => {
          const d = a.reqDef(r);
          const who = g.save.goblins.find((x) => x.id === r.giver)?.name.split(' ')[0] ?? 'Alguien';
          const [p, t] = a.reqProgress(r);
          const ready = p >= t;
          return `<div class="quest ${ready ? 'ready' : 'active'}"><b>${esc(who)}</b><p>${esc(a.reqText(r, 'goal'))}</p><p><i>${ready ? '¡Listo! Entrégalo.' : `${Math.max(0, p)} / ${t}`}</i></p>
            <div class="row">${ready ? `<button class="btn wax" data-done="${r.id}">${d.give ? 'Entregar' : 'Recibir premio'}</button>` : d.play ? `<button class="btn wood carved" data-play="${d.play}">Jugar</button>` : ''}<button class="btn ghost" data-drop="${r.id}">Rechazar</button></div></div>`;
        }).join('') + `<p class="note">Cada petición cumplida da estrellas, oro y amistad.</p>`;
      }
      const balloons = BALLOONS.map((b) => {
        const own = b.stars === 0 || a.owns('balloon:' + b.id);
        const cur = (a.save.balloonSkin ?? 'remiendos') === b.id;
        return `<button class="item ${cur ? 'sel' : ''} ${own ? '' : 'locked'}" data-balloon="${b.id}"><span class="swatch" style="background:linear-gradient(90deg,${hex(b.a)} 50%,${hex(b.b)} 50%)"></span><b>${b.name}</b><small>${own ? (cur ? 'En uso' : 'Tuyo') : `${icon('star')} ${b.stars}`}</small></button>`;
      }).join('');
      const skins = SKINS.filter((s) => s.stars > 0).map((s) => `<div class="kvrow"><b>${s.name}</b><small>${a.owns('skin:' + s.id) ? 'Desbloqueada' : `${icon('star')} ${s.stars}`}</small></div>`).join('');
      return head + `<p class="lore">Gana estrellas cumpliendo misiones y peticiones, jugando y con las expediciones. Gástalas en fachadas, ropa y globos.</p>
        <h4>Globos</h4><div class="items">${balloons}</div>
        <h4>Fachadas</h4><p class="note">Se aplican tocando un edificio. También aparecen planos en las expediciones.</p><div class="kvlist">${skins}</div>
        <h4>Ropa</h4><p class="note">Las prendas con ${icon('star')} se compran desde el vestuario de cada duende.</p>`;
    };
    const bind = (body: HTMLElement) => {
      body.querySelectorAll<HTMLElement>('[data-play]').forEach((b) => b.addEventListener('click', () => a.start(b.dataset.play as MgId)));
      body.querySelectorAll<HTMLElement>('[data-done]').forEach((b) => b.addEventListener('click', () => { a.completeRequest(b.dataset.done!); this.openPlay('peticiones'); }));
      body.querySelectorAll<HTMLElement>('[data-drop]').forEach((b) => b.addEventListener('click', () => { a.dropRequest(b.dataset.drop!); this.openPlay('peticiones'); }));
      body.querySelectorAll<HTMLElement>('[data-balloon]').forEach((b) => b.addEventListener('click', () => { a.setBalloon(b.dataset.balloon!); this.refresh(); }));
    };
    this.openSheet('Juegos y favores', render, bind, tabs, (t) => this.openPlay(t as 'juegos' | 'peticiones' | 'tienda'));
  }

  private skinHtml(uid: string) {
    const a = this.game.activities;
    const cur = skinDef(a.save.skins[uid]).id;
    return `<hr class="ink"><h4>Fachada</h4><div class="items skins">${SKINS.map((s) => {
      const own = s.stars === 0 || a.owns('skin:' + s.id);
      return `<button class="item ${cur === s.id ? 'sel' : ''} ${own ? '' : 'locked'}" data-skin="${s.id}"><b>${s.name}</b><small>${own ? s.desc : `${icon('star')} ${s.stars} · ${s.desc}`}</small></button>`;
    }).join('')}</div>`;
  }

  private balloonHtml() {
    const a = this.game.activities;
    const cur = a.save.balloonSkin ?? 'remiendos';
    return `<h4>Globo</h4><div class="items">${BALLOONS.map((b) => {
      const own = b.stars === 0 || a.owns('balloon:' + b.id);
      return `<button class="item ${cur === b.id ? 'sel' : ''} ${own ? '' : 'locked'}" data-balloon="${b.id}"><span class="swatch" style="background:linear-gradient(90deg,${hex(b.a)} 50%,${hex(b.b)} 50%)"></span><b>${b.name}</b><small>${own ? 'Tuyo' : `${icon('star')} ${b.stars}`}</small></button>`;
    }).join('')}</div><div class="row"><button class="btn wax" data-play="globo">${icon('balloon')} Volar</button></div>`;
  }

  openExpedition(id: string) {
    const g = this.game;
    const gob = g.goblin(id);
    if (!gob) return;
    const first = gob.data.name.split(' ')[0];
    this.openSheet(`Expedición de ${first}`, () => `<p class="lore">${esc(first)} saldrá con el escarabajo de carga a explorar. Vuelve con vetas, troncos y setas para recoger a mano en el burgo, y a veces estrellas o planos de fachadas.</p>
      ${EXPEDITIONS.map((e) => `<div class="quest active"><b>${e.name}</b><p>${e.desc}</p><dl class="kv"><dt>Duración</dt><dd>~${Math.max(1, Math.round(e.seconds / 60))} min</dd></dl>${costHtml({ comida: e.food }, g.save.resources)}<div class="row"><button class="btn wax" data-exp="${e.tier}" ${g.save.resources.comida < e.food ? 'disabled' : ''}>Partir</button></div></div>`).join('')}`,
    (body) => body.querySelectorAll<HTMLElement>('[data-exp]').forEach((b) => b.addEventListener('click', () => { if (g.activities.sendExpedition(id, Number(b.dataset.exp))) this.closeSheet(); })));
  }

  // ------------------------------------------------------------ minijuego en curso
  private showMinigame(m: Minigame | null) {
    clearInterval(this.mgTimer);
    if (!m) { this.mg.classList.add('hidden'); this.hud.classList.remove('playing'); return; }
    this.sheet.classList.remove('open');
    this.current = null;
    this.closeDialogue();
    this.hud.classList.add('playing');
    this.mg.classList.remove('hidden');
    this.mg.querySelector('.mg-title')!.textContent = m.title;
    const hint = this.mg.querySelector('.mg-hint') as HTMLElement;
    hint.textContent = m.hint;
    hint.classList.remove('fade');
    setTimeout(() => hint.classList.add('fade'), 6000);
    const ctr = this.mg.querySelector('.mg-controls') as HTMLElement;
    ctr.innerHTML = '';
    for (const c of m.controls) {
      const b = el<HTMLButtonElement>(`<button class="btn wood carved mg-btn">${esc(c.label)}</button>`);
      const up = () => { b.classList.remove('down'); this.game.activities.input(c.key, false); };
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.classList.add('down'); this.game.activities.input(c.key, true); if (!c.hold) setTimeout(up, 120); });
      if (c.hold) for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, up);
      ctr.append(b);
    }
    const tick = () => {
      this.mg.querySelector('.mg-score')!.textContent = m.scoreText ?? `${m.score} ${m.scoreLabel}`;
      this.mg.querySelector('.mg-time')!.textContent = m.time >= 0 ? `${Math.ceil(m.time)} s` : '';
    };
    tick();
    this.mgTimer = window.setInterval(tick, 200);
  }

  private showResult(r: { id: MgId; title: string; quit: boolean; stars: number; score: number; reward: Partial<Resources>; text: string }) {
    if (r.quit && r.id !== 'cuervos') return;
    const best = this.game.activities.save.best[r.id];
    const has = Object.values(r.reward).some((v) => (v ?? 0) > 0);
    this.openSheet(r.title, () => `<p class="lore">${esc(r.text)}</p>
      ${r.stars ? `<p class="stars-won">${icon('star').repeat(r.stars)} +${r.stars} ${r.stars === 1 ? 'estrella' : 'estrellas'}</p>` : ''}
      ${has ? costHtml(Object.fromEntries(Object.entries(r.reward).filter(([, v]) => (v ?? 0) > 0)), { madera: 1e9, piedra: 1e9, comida: 1e9, oro: 1e9, cristal: 1e9 }) : ''}
      ${best ? `<p class="note">Récord: ${best}${best === r.score && r.score > 0 ? ' · ¡nuevo!' : ''}</p>` : ''}
      <div class="row"><button class="btn wood carved" data-a="again">Otra vez</button><button class="btn wax" data-a="ok">Seguir</button></div>`,
    (body) => {
      body.querySelector('[data-a="ok"]')?.addEventListener('click', () => this.closeSheet());
      body.querySelector('[data-a="again"]')?.addEventListener('click', () => this.openPlay('juegos'));
    });
  }

  private expandTab: 'aldeas' | 'excavar' = 'aldeas';
  private hamletPick: Record<string, string> = {};

  openExpand(tab: 'aldeas' | 'excavar' = this.expandTab) {
    const g = this.game;
    this.expandTab = tab;
    const tabs = [{ id: 'aldeas', label: 'Aldeas vecinas', sel: tab === 'aldeas' }, { id: 'excavar', label: 'Excavar', sel: tab === 'excavar' }];
    const prodTxt = (p: Partial<Resources>, lvl: number) => Object.entries(p).map(([k, v]) => `${icon(k)} +${Math.round((v as number) * [0, 1, 1.8, 2.6][lvl] * 10) / 10}/min`).join(' ');
    const render = () => {
      if (tab === 'excavar') {
        const n = g.save.expansions;
        if (n >= MAX_EXPANSIONS) return `<p class="lore">Tu burgo ya llega hasta el fondo de la pared. Más allá sólo hay roca y raíces antiguas.</p>`;
        const need = EXPANSION_SALON(n);
        return `<p class="lore">Excava la pared para que el burgo crezca hacia el fondo: ${rowsFor(n)} → ${rowsFor(n + 1)} filas de terreno edificable.</p>
          <dl class="kv"><dt>Excavaciones</dt><dd>${n} de ${MAX_EXPANSIONS}</dd><dt>Requiere</dt><dd>Salón del Burgo nivel ${need} ${g.salonLevel >= need ? '✓' : ''}</dd></dl>
          ${costHtml(g.expansionCost(), g.save.resources)}
          <div class="row"><button class="btn wax" data-a="exp">Excavar</button></div>`;
      }
      const list = g.save.hamlets ?? [];
      const r = g.save.resources;
      const wall = g.save.mode === 'wall';
      return `<p class="lore">Ancla aldeas vecinas junto a tu burgo. ${wall ? 'Aparecen en el valle, con caminos y puentes de piedra sobre el río.' : 'Son islas de tierra unidas al burgo por puentes de madera.'} Cada una trabaja para ti.</p>
        <div class="hamlets">${HAMLET_SLOTS.map((slot) => {
          const h = list.find((x) => x.slot === slot.id);
          if (h) {
            const k = hamletKind(h.kind);
            const th = buildingThumb(k.buildings[0], Math.min(3, h.level), 150);
            const up = h.level < HAMLET_MAX_LEVEL;
            return `<div class="hamlet founded"><span class="hthumb">${th ? `<img src="${th}" alt="">` : ''}<i class="lvl">${'★'.repeat(h.level)}${'☆'.repeat(HAMLET_MAX_LEVEL - h.level)}</i></span>
              <div class="hinfo"><b>${esc(h.name)}</b><small>${k.name} · ${slot.label.toLowerCase()}</small><span class="cost">${prodTxt(k.produce, h.level)}</span>
              <div class="row">${up ? `<button class="btn wax" data-hup="${slot.id}">Hacer crecer</button>` : '<small><i>Aldea completa</i></small>'}${!wall ? `<button class="btn wood carved" data-hlook="${slot.id}">Ver</button>` : ''}</div>
              ${up ? costHtml(HAMLET_COST(list.indexOf(h), h.level + 1), r) : ''}</div></div>`;
          }
          const pick = this.hamletPick[slot.id] ?? HAMLET_KINDS[0].id;
          const need = HAMLET_SALON(list.length);
          return `<div class="hamlet free"><div class="hhead"><b>Parcela libre</b><small>${slot.label}</small></div>
            <div class="kinds">${HAMLET_KINDS.map((k) => { const th = buildingThumb(k.buildings[0], 1, 110); return `<button class="kind ${k.id === pick ? 'sel' : ''}" data-hk="${slot.id}:${k.id}">${th ? `<img src="${th}" alt="">` : icon(k.icon)}<b>${k.name}</b><small>${prodTxt(k.produce, 1)}</small></button>`; }).join('')}</div>
            <p class="note">${hamletKind(pick).desc}${g.salonLevel < need ? ` Requiere Salón del Burgo nivel ${need}.` : ''}</p>
            <div class="row"><button class="btn wax" data-hfound="${slot.id}" ${g.salonLevel < need && !g.sandbox ? 'disabled' : ''}>Fundar aquí</button>${costHtml(HAMLET_COST(list.length, 1), r)}</div></div>`;
        }).join('')}</div>`;
    };
    this.openSheet('Expandir el burgo', render, (body) => {
      body.querySelector('[data-a="exp"]')?.addEventListener('click', () => { g.expand(); this.refresh(); });
      body.querySelectorAll<HTMLElement>('[data-hk]').forEach((b) => b.addEventListener('click', () => { const [sl, k] = b.dataset.hk!.split(':'); this.hamletPick[sl] = k; this.refresh(); }));
      body.querySelectorAll<HTMLElement>('[data-hfound]').forEach((b) => b.addEventListener('click', () => { const sl = b.dataset.hfound!; g.foundHamlet(sl, this.hamletPick[sl] ?? HAMLET_KINDS[0].id); this.refresh(); }));
      body.querySelectorAll<HTMLElement>('[data-hup]').forEach((b) => b.addEventListener('click', () => { g.upgradeHamlet(b.dataset.hup!); this.refresh(); }));
      body.querySelectorAll<HTMLElement>('[data-hlook]').forEach((b) => b.addEventListener('click', () => { this.sheet.classList.remove('open'); g.emit('look-hamlet', b.dataset.hlook!); }));
    }, tabs, (t) => this.openExpand(t as 'aldeas' | 'excavar'));
  }

  private acct = { email: '', code: '', sent: false, busy: false, msg: '', book: null as CloudVisitor[] | null, bookFor: '' };

  openSettings() {
    const g = this.game;
    const a = this.acct;
    a.msg = '';
    if (cloud.signedIn && a.bookFor !== cloud.user!.id) {
      a.bookFor = cloud.user!.id;
      a.book = null;
      cloud.recentVisitors(168).then((b) => { a.book = b; this.refresh(); }).catch(() => { a.book = []; this.refresh(); });
    }
    this.openSheet(g.save.cityName, () => `
      <div class="field"><label>Nombre del burgo</label><div class="name-edit"><input data-in="city" maxlength="32" value="${esc(g.save.cityName)}"><button class="btn wax" data-a="city">Rebautizar</button></div></div>
      <dl class="kv"><dt>Ubicación</dt><dd>${g.village.biome.name}</dd><dt>Población</dt><dd>${g.population()} duendes</dd><dt>Edificios</dt><dd>${g.save.buildings.length}</dd><dt>Viajes</dt><dd>${g.save.stats.visits}</dd></dl>
      <div class="row">${this.opts.ar ? `<button class="btn wood carved" data-a="replace">Recolocar burgo</button>` : ''}<button class="btn wood carved" data-a="menu">Volver al menú</button></div>
      <div class="field"><label>Gráficos</label><div class="row">${(['auto', 'alto', 'medio', 'bajo'] as const).map((l) => `<button class="btn ${(savedLevel() ?? 'auto') === l ? 'wax' : 'wood carved'}" data-q="${l}">${l === 'auto' ? `Auto (${QUALITY_NAMES[detectLevel()]})` : QUALITY_NAMES[l]}</button>`).join('')}</div>
      <p class="note">Ahora: ${QUALITY_NAMES[quality().level]}. El cambio se aplica al volver a abrir el burgo.</p></div>
      ${this.accountHtml()}`,
    (body) => {
      body.querySelector('[data-a="city"]')?.addEventListener('click', () => { g.renameCity((body.querySelector('[data-in="city"]') as HTMLInputElement).value); this.refresh(); });
      body.querySelector('[data-a="replace"]')?.addEventListener('click', () => { this.closeSheet(); this.opts.onReplace?.(); });
      body.querySelector('[data-a="menu"]')?.addEventListener('click', () => { g.persist(true); this.opts.onMenu(); });
      body.querySelectorAll<HTMLElement>('[data-q]').forEach((b) => b.addEventListener('click', () => {
        const l = b.dataset.q as QualityLevel | 'auto';
        setSavedLevel(l === 'auto' ? null : l);
        this.toast('Calidad guardada. Vuelve al menú y entra de nuevo para aplicarla.', 'info');
        this.refresh();
      }));
      this.bindAccount(body);
    });
  }

  private accountHtml(): string {
    if (!cloud.enabled) return '';
    const a = this.acct;
    const g = this.game;
    let h = `<hr class="ink"><h4 class="section">Cuenta y vecinos</h4>`;
    if (!cloud.signedIn) {
      h += `<p class="note">Entra con tu correo para guardar el burgo en la nube, jugarlo en otro teléfono y recibir visitas de otros jugadores. Sin contraseñas: te enviamos un código de 6 cifras.</p>
        <div class="name-edit"><input type="email" data-in="email" autocomplete="email" placeholder="tu correo" value="${esc(a.email)}"><button class="btn wax" data-a="link" ${a.busy ? 'disabled' : ''}>${a.sent ? 'Reenviar' : 'Enviar código'}</button></div>`;
      if (a.sent) h += `<p class="note">Escribe aquí el <b>código</b> que te llegó al correo (revisa también «spam»):</p>
        <div class="name-edit"><input data-in="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="código" value="${esc(a.code)}"><button class="btn wood carved" data-a="code" ${a.busy ? 'disabled' : ''}>Entrar</button></div>`;
      if (a.msg) h += `<p class="note warn">${esc(a.msg)}</p>`;
      return h;
    }
    if (cloud.conflict) {
      const c = cloud.conflict;
      h += `<div class="conflict"><p>Tu cuenta ya guarda otro burgo: <b>${esc(c.cityName)}</b> (${c.goblins.length} duendes, ${c.buildings.length} edificios). ¿Con cuál te quedas?</p>
        <div class="row"><button class="btn wax" data-a="use-cloud">Cargar ${esc(c.cityName)}</button><button class="btn wood carved" data-a="use-local">Quedarme con ${esc(g.save.cityName)}</button></div>
        <p class="note">El que no elijas se perderá.</p></div>`;
    }
    h += `<dl class="kv"><dt>Cuenta</dt><dd>${esc(cloud.user?.email ?? '')}</dd><dt>Nube</dt><dd>${cloud.conflict ? 'en pausa' : cloud.burgoId ? 'burgo a salvo' : 'subiendo…'}</dd></dl>
      <div class="field"><label>Tu firma (la verán tus vecinos)</label><div class="name-edit"><input data-in="ruler" maxlength="40" placeholder="p. ej. la Pared del Salón" value="${esc(cloud.displayName)}"><button class="btn wax" data-a="ruler">Firmar</button></div></div>
      <label class="check"><input type="checkbox" data-a="public" ${cloud.isPublic ? 'checked' : ''}><span>Abrir el burgo a visitas de otros jugadores</span></label>
      <div class="field"><label>Libro de visitas</label>${this.bookHtml()}</div>
      ${a.msg ? `<p class="note warn">${esc(a.msg)}</p>` : ''}
      <div class="row"><button class="btn wood carved" data-a="logout">Cerrar sesión</button></div>`;
    return h;
  }

  private bookHtml() {
    const b = this.acct.book;
    if (!b) return `<p class="note">Hojeando el libro…</p>`;
    if (!b.length) return `<p class="note">Nadie ha firmado todavía. Cuando un duende de otro jugador visite tu burgo, quedará escrito aquí.</p>`;
    return `<ul class="book">${b.map((v) => `<li><b>${esc(String(v.goblin?.name ?? 'Forastero'))}</b>, de ${esc(v.from_name)} <small>(${esc(v.from_ruler)}) · ${ago(v.arrives_at)}</small>
      ${v.guest_note ? `<i>«${esc(v.guest_note)}»</i>` : ''}${v.outcome === 'sold' ? `<small>Vendió en tu mercado.</small>` : ''}</li>`).join('')}</ul>`;
  }

  private bindAccount(body: HTMLElement) {
    const a = this.acct;
    const g = this.game;
    const val = (k: string) => (body.querySelector(`[data-in="${k}"]`) as HTMLInputElement | null)?.value ?? '';
    body.querySelector('[data-in="email"]')?.addEventListener('input', (e) => { a.email = (e.target as HTMLInputElement).value; });
    body.querySelector('[data-in="code"]')?.addEventListener('input', (e) => { a.code = (e.target as HTMLInputElement).value; });
    const run = async (fn: () => Promise<void>) => {
      a.busy = true; a.msg = ''; this.refresh();
      try { await fn(); } catch (e) { a.msg = cloudError(e); }
      a.busy = false; this.refresh();
    };
    body.querySelector('[data-a="link"]')?.addEventListener('click', () => {
      a.email = val('email').trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email)) { a.msg = 'Ese correo no parece válido.'; return this.refresh(); }
      run(async () => { g.persist(true); await cloud.sendLink(a.email); a.sent = true; this.toast('Enlace enviado. Revisa tu correo (y la carpeta de spam).', 'good'); });
    });
    body.querySelector('[data-a="code"]')?.addEventListener('click', () => run(async () => {
      await cloud.verifyCode(a.email, val('code'));
      a.sent = false; a.code = '';
      await this.afterLogin();
    }));
    body.querySelector('[data-a="ruler"]')?.addEventListener('click', () => run(async () => { await cloud.setDisplayName(val('ruler')); this.toast('Firmado. Tus vecinos verán tu nombre.', 'good'); }));
    body.querySelector('[data-a="public"]')?.addEventListener('change', (e) => run(() => cloud.setPublic((e.target as HTMLInputElement).checked)));
    body.querySelector('[data-a="logout"]')?.addEventListener('click', () => run(async () => { g.persist(true); await cloud.flush(); await cloud.signOut(); a.bookFor = ''; this.toast('Sesión cerrada. El burgo sigue guardado en este dispositivo.'); }));
    body.querySelector('[data-a="use-cloud"]')?.addEventListener('click', () => { const c = cloud.conflict; if (c) { cloud.keepLocal(c); this.opts.onLoadSave?.(c); } });
    body.querySelector('[data-a="use-local"]')?.addEventListener('click', () => { cloud.keepLocal(g.save); this.toast('Hecho: este es ahora tu burgo en la nube.', 'good'); this.refresh(); });
  }

  /** Tras entrar con código dentro de la partida: decide qué burgo usar. */
  private async afterLogin() {
    const g = this.game;
    g.persist();
    const use = await cloud.reconcile(g.save);
    if (cloud.conflict) { this.toast('Tu cuenta ya tenía otro burgo: elige cuál conservar.', 'info'); return; }
    if (use && use !== g.save) { this.toast(`Cargando ${use.cityName} desde la nube…`, 'good'); this.opts.onLoadSave?.(use); return; }
    this.toast('¡Dentro! Tu burgo ya está a salvo en la nube.', 'good');
  }

  // ----------------------------------------------------------- diálogo
  talk(id: string) {
    this.sheet.classList.remove('open');
    this.current = null;
    this.showDialogue(this.game.talk(id));
  }

  private fullText = '';
  showDialogue(d: Dialogue) {
    this.dialogue.querySelector('.who')!.textContent = d.name;
    const text = this.dialogue.querySelector('.text') as HTMLElement;
    this.fullText = d.text;
    text.textContent = '';
    let i = 0;
    clearInterval(this.typeTimer);
    clearInterval(this.chipTimer);
    this.typeTimer = window.setInterval(() => {
      i += 2;
      text.textContent = d.text.slice(0, i);
      if (i >= d.text.length) clearInterval(this.typeTimer);
    }, 24);
    const ch = this.dialogue.querySelector('.choices') as HTMLElement;
    ch.innerHTML = '';
    for (const c of d.choices) {
      const b = el<HTMLButtonElement>(`<button class="btn ${c.primary ? 'wax' : 'wood carved'}">${esc(c.label)}</button>`);
      b.addEventListener('click', () => { c.action?.(); this.closeDialogue(); this.game.select(null); });
      ch.append(b);
    }
    this.dialogue.classList.add('open');
  }

  private finishTyping() {
    clearInterval(this.typeTimer);
    this.dialogue.querySelector('.text')!.textContent = this.fullText;
  }

  closeDialogue() {
    this.dialogue.classList.remove('open');
  }

  setHudVisible(v: boolean) {
    this.hud.classList.toggle('hidden', !v);
  }

  dispose() {
    this.offCloud();
    clearInterval(this.typeTimer);
    this.hud.remove();
    this.sheet.remove();
    this.dialogue.remove();
    this.toasts.remove();
    this.buildHint.remove();
    this.mg.remove();
    clearInterval(this.mgTimer);
  }
}
