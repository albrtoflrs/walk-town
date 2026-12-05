import * as THREE from 'three';

export type BubbleKind = 'heart' | 'zzz' | 'food' | 'note' | 'hammer' | 'quest' | 'questDone' | 'talk' | 'sad' | 'gift' | 'star';

const cache = new Map<BubbleKind, THREE.SpriteMaterial>();

/** Burbujas de pensamiento dibujadas a mano en canvas (sin emojis). */
function draw(kind: BubbleKind): THREE.SpriteMaterial {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  const quest = kind === 'quest' || kind === 'questDone';
  // Fondo: pergamino redondo con borde de tinta
  g.fillStyle = quest ? (kind === 'quest' ? '#f2d27a' : '#cfe8a0') : '#f3e6c8';
  g.strokeStyle = '#3b2614';
  g.lineWidth = 6;
  g.beginPath();
  if (quest) {
    g.moveTo(64, 6); g.lineTo(118, 60); g.lineTo(64, 114); g.lineTo(10, 60); g.closePath();
  } else {
    g.arc(64, 56, 44, 0, Math.PI * 2);
  }
  g.fill();
  g.stroke();
  if (!quest) {
    g.beginPath(); g.arc(42, 108, 9, 0, 7); g.fill(); g.stroke();
    g.beginPath(); g.arc(30, 122, 4, 0, 7); g.fill(); g.stroke();
  }
  g.fillStyle = '#3b2614';
  g.strokeStyle = '#3b2614';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  switch (kind) {
    case 'heart':
      g.fillStyle = '#b23a3a';
      g.beginPath();
      g.moveTo(64, 82); g.bezierCurveTo(20, 54, 40, 22, 64, 42); g.bezierCurveTo(88, 22, 108, 54, 64, 82);
      g.fill(); break;
    case 'zzz':
      g.font = 'bold 34px Georgia, serif';
      g.fillText('z', 40, 72); g.font = 'bold 26px Georgia, serif'; g.fillText('z', 62, 54); g.font = 'bold 20px Georgia, serif'; g.fillText('z', 80, 40); break;
    case 'food':
      g.fillStyle = '#c8863a';
      g.beginPath(); g.ellipse(64, 60, 30, 20, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.lineWidth = 3; for (const x of [50, 64, 78]) { g.beginPath(); g.moveTo(x - 4, 50); g.lineTo(x + 4, 66); g.stroke(); }
      break;
    case 'note':
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(58, 74); g.lineTo(58, 32); g.lineTo(84, 26); g.lineTo(84, 66); g.stroke();
      g.beginPath(); g.ellipse(50, 76, 10, 7, -0.4, 0, 7); g.fill();
      g.beginPath(); g.ellipse(76, 68, 10, 7, -0.4, 0, 7); g.fill(); break;
    case 'hammer':
      g.lineWidth = 7; g.beginPath(); g.moveTo(48, 84); g.lineTo(76, 40); g.stroke();
      g.fillStyle = '#5a5a62'; g.save(); g.translate(78, 38); g.rotate(-1.0); g.fillRect(-20, -9, 40, 18); g.restore(); break;
    case 'quest':
      g.font = 'bold 64px "IM Fell English SC", Georgia, serif'; g.textAlign = 'center'; g.fillText('!', 64, 84); break;
    case 'questDone':
      g.font = 'bold 60px "IM Fell English SC", Georgia, serif'; g.textAlign = 'center'; g.fillText('?', 64, 82); break;
    case 'talk':
      for (const x of [44, 64, 84]) { g.beginPath(); g.arc(x, 58, 6, 0, 7); g.fill(); }
      break;
    case 'sad':
      g.lineWidth = 5; g.beginPath(); g.arc(64, 82, 20, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
      g.beginPath(); g.arc(50, 48, 5, 0, 7); g.fill(); g.beginPath(); g.arc(78, 48, 5, 0, 7); g.fill();
      g.fillStyle = '#4a7ac0'; g.beginPath(); g.ellipse(84, 62, 4, 7, 0, 0, 7); g.fill(); break;
    case 'gift':
      g.fillStyle = '#8e2b2b'; g.fillRect(40, 46, 48, 36); g.strokeRect(40, 46, 48, 36);
      g.fillStyle = '#d9a63e'; g.fillRect(60, 46, 8, 36); g.fillRect(36, 40, 56, 10); g.strokeRect(36, 40, 56, 10); break;
    case 'star':
      g.fillStyle = '#d9a63e'; g.beginPath();
      for (let i = 0; i < 10; i++) { const r = i % 2 ? 12 : 30, a = (i / 10) * Math.PI * 2 - Math.PI / 2; g.lineTo(64 + Math.cos(a) * r, 58 + Math.sin(a) * r); }
      g.closePath(); g.fill(); g.stroke(); break;
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
}

export function bubbleMaterial(kind: BubbleKind) {
  if (!cache.has(kind)) cache.set(kind, draw(kind));
  return cache.get(kind)!;
}
