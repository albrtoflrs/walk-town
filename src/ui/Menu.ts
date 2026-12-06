import { el } from './UI';
import { icon, FLOURISH } from './icons';
import { BIOMES, Biome } from '../data/biomes';
import { cityName } from '../data/names';
import { SaveData, PlaceMode } from '../game/types';
import { newGame, deleteSave, loadSave } from '../game/Save';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** Pequeña acuarela SVG de cada ubicación (sin imágenes externas). */
function vista(b: Biome): string {
  const tree = (x: number, y: number, s: number) =>
    b.trees[0].kind === 'pine' ? `<path d="M${x} ${y - 14 * s} l${6 * s} ${14 * s} h${-12 * s} z" fill="${hex(b.grass)}" opacity="0.9" filter="brightness(0.6)"/>`
      : b.trees[0].kind === 'palm' || b.trees[0].kind === 'cactus' ? `<rect x="${x - 1.5 * s}" y="${y - 12 * s}" width="${3 * s}" height="${12 * s}" rx="${1.5 * s}" fill="#4a7a3a"/>`
      : b.trees[0].kind === 'crystal' ? `<path d="M${x} ${y - 14 * s} l${4 * s} ${8 * s} l${-4 * s} ${6 * s} l${-4 * s} ${-6 * s} z" fill="#b8a0ff"/>`
      : `<circle cx="${x}" cy="${y - 8 * s}" r="${6 * s}" fill="${b.trees[0].kind === 'autumn' ? '#c8642a' : hex(b.grass)}" filter="brightness(0.75)"/><rect x="${x - 0.8}" y="${y - 3 * s}" width="1.6" height="${3 * s}" fill="#4a3020"/>`;
  const water = b.waterKind === 'sea' ? `<rect x="0" y="62" width="70" height="30" fill="${hex(b.water)}"/>` : `<ellipse cx="${b.waterKind === 'lake' ? 200 : 40}" cy="74" rx="${b.waterKind === 'lake' ? 70 : 30}" ry="7" fill="${hex(b.water)}" opacity="0.9"/>`;
  return `<svg viewBox="0 0 240 92" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="sk${b.id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hex(b.skyTop)}"/><stop offset="1" stop-color="${hex(b.skyHorizon)}"/></linearGradient></defs>
    <rect width="240" height="92" fill="url(#sk${b.id})"/>
    <path d="M0 52 Q30 ${40 - b.hill * 4} 60 48 T120 ${46 - b.hill * 3} T180 44 T240 ${50 - b.hill * 3} V92 H0Z" fill="${hex(b.rock)}" opacity="0.75"/>
    <path d="M0 64 Q40 54 80 60 T160 58 T240 62 V92 H0Z" fill="${hex(b.grass)}"/>
    ${water}
    ${[20, 34, 52, 170, 188, 204, 222].map((x, i) => tree(x, 62 + (i % 2) * 3, 0.9 + (i % 3) * 0.2)).join('')}
    <g transform="translate(104 50)"><rect x="0" y="8" width="14" height="10" fill="#e8dcc0"/><path d="M-2 9 L7 1 L16 9Z" fill="#a8503a"/><rect x="18" y="5" width="10" height="13" fill="#d8ccb0"/><path d="M17 6 L23 -1 L29 6Z" fill="#5a6070"/><rect x="5" y="12" width="3" height="6" fill="#5a3a20"/></g>
    <rect width="240" height="92" fill="none" stroke="rgba(60,35,15,0.35)" stroke-width="2"/>
  </svg>`;
}

export interface MenuResult {
  save: SaveData;
  view: 'ar' | 'maqueta';
}

/** Carta de fundación: continuar o fundar un burgo nuevo. */
export function showMenu(root: HTMLElement, existing: SaveData | null, arOk: boolean): Promise<MenuResult> {
  return new Promise((resolve) => {
    let biome = BIOMES[0].id;
    let mode: PlaceMode = arOk ? 'wall' : 'maqueta';
    let maquetaShape: 'wall' | 'floor' = 'wall';
    const wrap = el(`<div id="menu"><div class="charter parchment"></div></div>`);
    const charter = wrap.querySelector('.charter') as HTMLElement;
    root.append(wrap);

    let done = false;
    const finish = (r: MenuResult) => {
      if (done) return;
      done = true;
      charter.querySelectorAll('button').forEach((b) => ((b as HTMLButtonElement).disabled = true));
      charter.insertAdjacentHTML('beforeend', `<p class="note preparing">Preparando el burgo…</p>`);
      wrap.style.transition = 'opacity 0.4s 0.45s';
      wrap.style.opacity = '0';
      setTimeout(() => wrap.remove(), 900);
      resolve(r);
    };

    const welcome = () => {
      charter.innerHTML = `<h2>${existing!.cityName}</h2><p class="sub">Tus duendes te esperan. Hay humo en las chimeneas.</p>${FLOURISH}
        <div class="actions">
          ${arOk && existing!.mode !== 'maqueta' ? `<button class="btn wax" data-a="ar">${icon('ar')} Volver a ${existing!.mode === 'wall' ? 'mi pared' : 'mi piso'}</button>` : ''}
          <button class="btn ${arOk && existing!.mode !== 'maqueta' ? 'wood carved' : 'wax'}" data-a="maq">${icon('model')} Ver como maqueta</button>
          <button class="btn ghost" data-a="new">Fundar otro burgo</button>
        </div>
        ${sandboxCard()}
        ${!arOk ? `<p class="note">Este navegador no permite realidad aumentada (en iPhone todavía no existe en Safari). Puedes jugar la maqueta 3D; el modo con sello impreso para iPhone llega en la siguiente fase.</p>` : ''}`;
      charter.querySelector('[data-a="ar"]')?.addEventListener('click', () => finish({ save: existing!, view: 'ar' }));
      charter.querySelector('[data-a="maq"]')!.addEventListener('click', () => finish({ save: existing!, view: 'maqueta' }));
      charter.querySelector('[data-a="new"]')!.addEventListener('click', () => form(true));
      bindSandbox();
    };

    // Modo libre: todo gratis y desbloqueado, en una partida aparte
    const sandboxSave = loadSave(true);
    const sandboxCard = () => `<button class="sandbox-card" data-a="sandbox">${icon('sandbox')}<span><b>Modo libre</b><small>Recursos infinitos, todo desbloqueado y control del clima, la hora y los sucesos. Se guarda aparte de tu burgo.</small></span></button>`;
    const bindSandbox = () => charter.querySelector('[data-a="sandbox"]')?.addEventListener('click', sandboxScreen);
    const sandboxScreen = () => {
      const s = loadSave(true) ?? sandboxSave;
      charter.innerHTML = `<h2>Modo libre</h2><p class="sub">Construye sin límites: nada cuesta, todo está abierto y tú mandas en el cielo.</p>${FLOURISH}
        <div class="actions">
          ${s ? `${arOk && s.mode !== 'maqueta' ? `<button class="btn wax" data-a="sar">${icon('ar')} Seguir con ${s.cityName} (RA)</button>` : ''}<button class="btn ${arOk && s.mode !== 'maqueta' ? 'wood carved' : 'wax'}" data-a="smaq">${icon('model')} Seguir con ${s.cityName}</button>` : ''}
          <button class="btn ${s ? 'ghost' : 'wax'}" data-a="snew">Nuevo burgo libre</button>
          <button class="btn ghost" data-a="back">Volver</button>
        </div>
        <p class="note">El modo libre no toca tu burgo ni se sube a la nube.</p>`;
      charter.querySelector('[data-a="sar"]')?.addEventListener('click', () => finish({ save: s!, view: 'ar' }));
      charter.querySelector('[data-a="smaq"]')?.addEventListener('click', () => finish({ save: s!, view: 'maqueta' }));
      charter.querySelector('[data-a="snew"]')!.addEventListener('click', () => form(false, true));
      charter.querySelector('[data-a="back"]')!.addEventListener('click', () => (existing ? welcome() : form()));
    };

    const form = (replacing = false, sandbox = false) => {
      charter.innerHTML = `<h2>${sandbox ? 'Burgo libre' : 'Carta de Fundación'}</h2><p class="sub">${sandbox ? 'Elige dónde y cómo; el resto, sin límites.' : 'Por la presente se funda un burgo de duendes…'}</p>${FLOURISH}
        <div class="field"><label>Nombre del burgo</label><div class="quill-input"><input maxlength="32" value="${cityName()}" aria-label="Nombre del burgo"><button class="dice" data-a="dice" aria-label="Otro nombre">${icon('dice')}</button></div></div>
        <div class="field"><label>Lugar de fundación</label><div class="biomes">${BIOMES.map((b) => `<button class="biome ${b.id === biome ? 'sel' : ''}" data-b="${b.id}"><div class="vista">${vista(b)}</div><div class="txt"><b>${b.name}</b><i>${b.lore}</i></div></button>`).join('')}</div></div>
        <div class="field"><label>¿Dónde vivirá?</label><div class="placement">
          <button class="place ${mode === 'wall' ? 'sel' : ''} ${arOk ? '' : 'off'}" data-m="wall">${icon('wall')}<b>En mi pared</b><small>Cámara AR, con profundidad</small></button>
          <button class="place ${mode === 'floor' ? 'sel' : ''} ${arOk ? '' : 'off'}" data-m="floor">${icon('floor')}<b>En mi piso</b><small>Cámara AR, como maqueta</small></button>
          <button class="place ${mode === 'maqueta' ? 'sel' : ''}" data-m="maqueta">${icon('model')}<b>Maqueta</b><small>Sin cámara, en 3D</small></button>
        </div>
        ${!arOk ? `<p class="note">Tu navegador no permite AR. En Android usa Chrome actualizado; en iPhone, de momento, la maqueta 3D.</p>` : ''}
        <div class="maq-shape ${mode === 'maqueta' ? '' : 'hidden'}" style="margin-top:8px"><div class="placement" style="grid-template-columns:1fr 1fr">
          <button class="place ${maquetaShape === 'wall' ? 'sel' : ''}" data-s="wall"><b>Pared pintada</b><small>El burgo dentro de un muro</small></button>
          <button class="place ${maquetaShape === 'floor' ? 'sel' : ''}" data-s="floor"><b>Sobre la mesa</b><small>Diorama de tierra</small></button>
        </div></div></div>
        <div class="actions"><button class="btn wax" data-a="go">${sandbox ? 'Abrir el modo libre' : 'Sellar la carta y fundar'}</button>${existing || sandbox ? `<button class="btn ghost" data-a="back">Volver</button>` : ''}</div>
        ${replacing ? `<p class="note">Fundar un burgo nuevo reemplaza a ${existing!.cityName}. (Varios burgos a la vez llegan en la fase 2.)</p>` : ''}
        ${sandbox ? (sandboxSave ? `<p class="note">Reemplaza el burgo libre anterior (${sandboxSave.cityName}). Tu burgo de verdad no se toca.</p>` : '') : !existing ? sandboxCard() : ''}`;
      bindSandbox();
      const input = charter.querySelector('input') as HTMLInputElement;
      charter.querySelector('[data-a="dice"]')!.addEventListener('click', () => (input.value = cityName()));
      charter.querySelectorAll('[data-b]').forEach((b) => b.addEventListener('click', () => {
        biome = b.getAttribute('data-b')!;
        charter.querySelectorAll('[data-b]').forEach((x) => x.classList.toggle('sel', x === b));
      }));
      charter.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => {
        const m = b.getAttribute('data-m') as PlaceMode;
        if (m !== 'maqueta' && !arOk) return;
        mode = m;
        charter.querySelectorAll('[data-m]').forEach((x) => x.classList.toggle('sel', x === b));
        charter.querySelector('.maq-shape')!.classList.toggle('hidden', m !== 'maqueta');
      }));
      charter.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => {
        maquetaShape = b.getAttribute('data-s') as 'wall' | 'floor';
        charter.querySelectorAll('[data-s]').forEach((x) => x.classList.toggle('sel', x === b));
      }));
      charter.querySelector('[data-a="back"]')?.addEventListener('click', () => (sandbox ? sandboxScreen() : welcome()));
      charter.querySelector('[data-a="go"]')!.addEventListener('click', () => {
        const name = input.value.trim() || cityName();
        if (replacing) deleteSave();
        if (sandbox) deleteSave(true);
        const placeMode: PlaceMode = mode === 'maqueta' ? maquetaShape : mode;
        const save = newGame(name, biome, placeMode);
        if (sandbox) save.sandbox = true;
        finish({ save, view: mode === 'maqueta' ? 'maqueta' : 'ar' });
      });
    };

    if (existing) welcome();
    else form();
  });
}
