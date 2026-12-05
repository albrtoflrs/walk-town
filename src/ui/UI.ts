import { Game, Dialogue } from '../game/Game';
import { RES_KEYS, Resources, ResKey } from '../game/types';
import { icon } from './icons';
import { buildingDef, costFor } from '../data/buildings';
import { questById } from '../data/quests';
import { WARDROBE, SLOT_NAMES, DYES, Slot } from '../data/wardrobe';
import { PERSONALITY_NAMES, styleById } from '../data/styles';
import { speciesById } from '../data/species';
import { NEIGHBORS } from '../data/neighbors';
import { MAX_EXPANSIONS, rowsFor } from '../world/layout';

export function el<T extends HTMLElement = HTMLElement>(html: string): T {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as T;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

function costHtml(cost: Partial<Resources>, have: Resources) {
  return `<div class="cost">${Object.entries(cost).map(([k, v]) => `<span class="${have[k as ResKey] < (v ?? 0) ? 'short' : ''}">${icon(k)}${v}</span>`).join('')}</div>`;
}

export interface UIOptions {
  ar: boolean;
  onMenu: () => void;
  onReplace?: () => void;
  onEnter?: (goblinId: string) => void;
}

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

  constructor(private root: HTMLElement, private game: Game, private opts: UIOptions) {
    this.hud = el(`<div id="hud">
      <div class="topbar">
        <div class="resbar wood nail">${RES_KEYS.map((k) => `<div class="res" data-r="${k}">${icon(k)}<b>0</b></div>`).join('')}</div>
        <div class="ribbon parchment" data-act="city"><span class="cname"></span><small class="cpop"></small></div>
      </div>
      <div class="side">
        <button class="tool" data-act="time"><div class="disc wood">${icon('sun')}</div><span>Tiempo</span></button>
        ${opts.ar ? `<button class="tool" data-act="replace"><div class="disc wood">${icon('ar')}</div><span>Mover</span></button>` : ''}
      </div>
      <div class="toolbar">
        <button class="tool" data-act="build"><div class="disc wood">${icon('hammer')}</div><span>Construir</span></button>
        <button class="tool" data-act="goblins"><div class="disc wood">${icon('people')}</div><span>Duendes</span></button>
        <button class="tool" data-act="quests"><div class="disc wood">${icon('scroll')}</div><span>Misiones</span><i class="badge hidden"></i></button>
        <button class="tool" data-act="expand"><div class="disc wood">${icon('expand')}</div><span>Expandir</span></button>
        <button class="tool" data-act="settings"><div class="disc wood">${icon('gear')}</div><span>Burgo</span></button>
      </div>
    </div>`);
    this.sheet = el(`<section class="sheet parchment"><header class="sheet-head wood nail"><h3 class="carved"></h3><button class="seal" data-act="close" aria-label="Cerrar">${icon('close')}</button></header><div class="tabs hidden"></div><div class="sheet-body"></div></section>`);
    this.dialogue = el(`<section id="dialogue" class="parchment"><div class="who wood carved"></div><div class="text"></div><div class="choices"></div></section>`);
    this.toasts = el(`<div id="toasts"></div>`);
    this.buildHint = el(`<div class="place-confirm hidden"><div class="hint-text parchment"></div>${opts.ar ? `<button class="btn wax" data-act="confirm-build">Construir aquí</button>` : ''}<button class="btn wood carved" data-act="cancel-build">Cancelar</button></div>`);
    root.append(this.hud, this.sheet, this.dialogue, this.toasts, this.buildHint);

    // Evitar que tocar la interfaz cuente como toque en el mundo AR
    root.addEventListener('beforexrselect', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest?.('button, input, .sheet, #dialogue, .resbar, .ribbon, .sizer, .hint, .place-confirm')) e.preventDefault();
    });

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
    game.on('buildmode', (t) => {
      this.buildHint.classList.toggle('hidden', !t);
      if (t) this.buildHint.querySelector('.hint-text')!.textContent = opts.ar ? `Apunta al suelo del burgo: ${buildingDef(t).name}` : `Toca el suelo: ${buildingDef(t).name}`;
      this.hud.querySelector('.toolbar')!.classList.toggle('hidden', !!t);
    });
    this.updateResources();
    this.updateCity();
    this.updateBadge();
  }

  private lastSelectionPanel: (() => void) | null = null;

  private onAction(a?: string | null) {
    switch (a) {
      case 'build': return this.openBuild();
      case 'goblins': return this.openGoblins();
      case 'quests': return this.openQuests();
      case 'expand': return this.openExpand();
      case 'settings': return this.openSettings();
      case 'city': return this.openSettings();
      case 'replace': return this.opts.onReplace?.();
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
    this.hud.querySelector('.cpop')!.textContent = `· ${this.game.population()}/${this.game.housing()} duendes · ánimo ${Math.round(this.game.avgMood() * 100)}%`;
  }

  private updateCity() {
    this.hud.querySelector('.cname')!.textContent = this.game.save.cityName;
  }

  private updateBadge() {
    const n = this.game.save.quests.filter((q) => q.status === 'offered' || (q.status === 'active' && (() => { const [p, t] = questById(q.id).progress(this.game.save); return p >= t; })())).length;
    const b = this.hud.querySelector('.badge')!;
    b.textContent = String(n);
    b.classList.toggle('hidden', n === 0);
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
      body.innerHTML = render();
      bind(body);
    };
    this.current = draw;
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
    this.openSheet('Construir', () => {
      const r = g.save.resources;
      return `<p class="lore">Elige qué levantar. Los edificios miran siempre hacia ti.</p><div class="cards">${Game.allBuildable().map((d) => {
        const locked = d.requires && g.salonLevel < d.requires;
        return `<button class="card ${locked ? 'locked' : ''}" data-b="${d.id}"><span class="ic">${icon(d.icon)}</span><b>${d.name}</b><p>${d.desc}</p>${locked ? `<span class="lock">Salón del Burgo nivel ${d.requires}</span>` : costHtml(costFor(d, 1), r)}</button>`;
      }).join('')}</div>`;
    }, (body) => {
      body.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => {
        const d = buildingDef(b.getAttribute('data-b')!);
        if (d.requires && g.salonLevel < d.requires) return this.toast(`Mejora el Salón del Burgo a nivel ${d.requires}.`, 'warn');
        if (!g.canAfford(costFor(d, 1))) return this.toast('Faltan recursos.', 'warn');
        this.closeSheet();
        g.startBuild(d.id);
      }));
    });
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
      return `<p class="lore">${def.desc}</p>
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
        ${b.type !== 'salon' ? `<hr class="ink"><button class="btn ghost" data-a="del">Derribar</button>` : ''}`;
    };
    const panel = () => this.openSheet(buildingDef(g.village.buildings.get(uid)?.data.type ?? 'cabana').name, draw, (body) => {
      body.querySelector('[data-a="up"]')?.addEventListener('click', () => g.upgrade(uid));
      body.querySelector('[data-a="fix"]')?.addEventListener('click', () => g.repair(uid));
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
    const d = gob.data;
    const tabs = [{ id: 'ficha', label: 'Ficha', sel: tab === 'ficha' }, { id: 'ropa', label: 'Vestuario', sel: tab === 'ropa' }, { id: 'hablar', label: 'Hablar', sel: false }];
    const onTab = (t: string) => (t === 'hablar' ? this.talk(id) : this.openGoblin(id, t as 'ficha' | 'ropa'));
    const meter = (label: string, v: number) => `<dt>${label}</dt><dd><div class="meter ${v < 0.3 ? 'warn' : ''}"><i style="width:${Math.round(v * 100)}%"></i></div></dd>`;
    const render = () => {
      if (tab === 'ficha') {
        const home = d.homeId ? 'Cabaña' : '<i>sin casa</i>';
        const job = d.jobId ? buildingDef(g.village.buildings.get(d.jobId)?.data.type ?? 'cabana').name : '<i>sin oficio</i>';
        return `<div class="name-edit"><input maxlength="28" value="${esc(d.name)}" aria-label="Nombre"><button class="btn wax" data-a="name">Bautizar</button></div>
          <p class="lore">${styleById(d.styleId).name} · ${speciesById(d.species).name} · ${PERSONALITY_NAMES[d.personality]}</p>
          <dl class="kv">${meter('Saciedad', d.hunger)}${meter('Energía', d.energy)}${meter('Ánimo', d.mood)}${meter('Amistad', d.friendship)}
          <dt>Hogar</dt><dd>${home}</dd><dt>Oficio</dt><dd>${job}</dd>
          ${d.away ? `<dt>Viaje</dt><dd>En ${NEIGHBORS.find((n) => n.id === d.away!.city)?.name}</dd>` : ''}</dl>
          <div class="row"><button class="btn wood carved" data-a="talk">Hablar</button><button class="btn wood carved" data-a="trip" ${d.away ? 'disabled' : ''}>Enviar de viaje</button></div>
          ${!this.opts.ar && this.opts.onEnter ? `<div class="row"><button class="btn ghost" data-a="enter">Entrar al burgo con ${esc(d.name.split(' ')[0])}</button></div>` : ''}`;
      }
      const slot = this.wardrobeSlot;
      const items = WARDROBE[slot];
      return `<div class="slots">${(Object.keys(SLOT_NAMES) as Slot[]).map((s) => `<button class="tab ${s === slot ? 'sel' : ''}" data-slot="${s}">${SLOT_NAMES[s]}</button>`).join('')}</div>
        <div class="items">${items.map((it) => {
          const locked = it.unlock && !g.save.questsDone.includes(it.unlock);
          return `<button class="item ${d.outfit[slot] === it.id ? 'sel' : ''} ${locked ? 'locked' : ''}" data-item="${it.id}"><b>${it.name}</b><small>${locked ? 'Se gana con una misión' : it.desc}</small></button>`;
        }).join('')}</div>
        <div class="field"><label>Tinte de ${SLOT_NAMES[slot].toLowerCase()}</label><div class="dyes">${DYES.map((c) => `<button class="dye ${d.colors[slot] === c.color ? 'sel' : ''}" data-dye="${c.color}" title="${c.name}" style="background:${hex(c.color)}"></button>`).join('')}</div></div>`;
    };
    const bind = (body: HTMLElement) => {
      body.querySelector('[data-a="name"]')?.addEventListener('click', () => g.rename(id, (body.querySelector('input') as HTMLInputElement).value));
      body.querySelector('input')?.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') g.rename(id, (e.target as HTMLInputElement).value); });
      body.querySelector('[data-a="talk"]')?.addEventListener('click', () => this.talk(id));
      body.querySelector('[data-a="trip"]')?.addEventListener('click', () => { g.sendTrip(id); this.closeSheet(); });
      body.querySelector('[data-a="enter"]')?.addEventListener('click', () => { this.sheet.classList.remove('open'); this.opts.onEnter?.(id); });
      body.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => { this.wardrobeSlot = b.getAttribute('data-slot') as Slot; this.openGoblin(id, 'ropa'); }));
      body.querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', () => g.setGarment(id, this.wardrobeSlot, b.getAttribute('data-item')!)));
      body.querySelectorAll('[data-dye]').forEach((b) => b.addEventListener('click', () => g.setDye(id, this.wardrobeSlot, Number(b.getAttribute('data-dye')))));
    };
    this.openSheet(d.name, render, bind, tabs, onTab);
    this.lastSelectionPanel = this.current;
  }

  openGoblins() {
    const g = this.game;
    this.openSheet(`Duendes de ${g.save.cityName}`, () => `<div class="gob-list">${g.save.goblins.map((d) => {
      const job = d.away ? `de viaje a ${NEIGHBORS.find((n) => n.id === d.away!.city)?.name}` : d.jobId ? `trabaja en ${buildingDef(g.village.buildings.get(d.jobId)?.data.type ?? 'cabana').name.toLowerCase()}` : 'sin oficio';
      const q = g.save.quests.find((x) => x.giver === d.id && x.status === 'offered');
      return `<button class="gob-row" data-g="${d.id}"><span class="dot" style="background:${hex(d.skin)}"></span><span class="grow"><b>${esc(d.name)}${q ? ' ·  !' : ''}</b><small>${PERSONALITY_NAMES[d.personality]} · ${job}</small></span></button>`;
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

  openExpand() {
    const g = this.game;
    this.openSheet('Hacia lo profundo', () => {
      const n = g.save.expansions;
      if (n >= MAX_EXPANSIONS) return `<p class="lore">Tu burgo ya llega hasta el fondo de la pared. Más allá sólo hay roca y raíces antiguas.</p>`;
      const need = n + 2;
      return `<p class="lore">Excava la pared para que el burgo crezca hacia el fondo: ${rowsFor(n)} → ${rowsFor(n + 1)} filas de terreno edificable.</p>
        <dl class="kv"><dt>Excavaciones</dt><dd>${n} de ${MAX_EXPANSIONS}</dd><dt>Requiere</dt><dd>Salón del Burgo nivel ${need} ${g.salonLevel >= need ? '✓' : ''}</dd></dl>
        ${costHtml(g.expansionCost(), g.save.resources)}
        <div class="row"><button class="btn wax" data-a="exp">Excavar</button></div>`;
    }, (body) => body.querySelector('[data-a="exp"]')?.addEventListener('click', () => { g.expand(); this.refresh(); }));
  }

  openSettings() {
    const g = this.game;
    this.openSheet(g.save.cityName, () => `
      <div class="field"><label>Nombre del burgo</label><div class="name-edit"><input maxlength="32" value="${esc(g.save.cityName)}"><button class="btn wax" data-a="city">Rebautizar</button></div></div>
      <dl class="kv"><dt>Ubicación</dt><dd>${g.village.biome.name}</dd><dt>Población</dt><dd>${g.population()} duendes</dd><dt>Edificios</dt><dd>${g.save.buildings.length}</dd><dt>Viajes</dt><dd>${g.save.stats.visits}</dd></dl>
      <div class="row">${this.opts.ar ? `<button class="btn wood carved" data-a="replace">Recolocar burgo</button>` : ''}<button class="btn wood carved" data-a="menu">Volver al menú</button></div>
      <hr class="ink"><p class="note">Fase 1 · Los viajes van a burgos vecinos simulados; las visitas a ciudades de otros jugadores llegan en la fase 2.</p>`,
    (body) => {
      body.querySelector('[data-a="city"]')?.addEventListener('click', () => { g.renameCity((body.querySelector('input') as HTMLInputElement).value); this.refresh(); });
      body.querySelector('[data-a="replace"]')?.addEventListener('click', () => { this.closeSheet(); this.opts.onReplace?.(); });
      body.querySelector('[data-a="menu"]')?.addEventListener('click', () => { g.persist(); this.opts.onMenu(); });
    });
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
    clearInterval(this.typeTimer);
    this.hud.remove();
    this.sheet.remove();
    this.dialogue.remove();
    this.toasts.remove();
    this.buildHint.remove();
  }
}
