import * as THREE from 'three';

/** Efectos pequeños y baratos: chispas/astillas/gotas y textos flotantes («+6»). */
interface Bit { mesh: THREE.Mesh; vel: THREE.Vector3; life: number; max: number; spin: number }
interface Txt { sprite: THREE.Sprite; life: number }

const BIT_GEO = new THREE.BoxGeometry(1, 1, 1);
const matCache = new Map<number, THREE.MeshBasicMaterial>();
const bitMat = (c: number) => {
  let m = matCache.get(c);
  if (!m) { m = new THREE.MeshBasicMaterial({ color: c }); matCache.set(c, m); }
  return m;
};

export class Fx {
  readonly group = new THREE.Group();
  private bits: Bit[] = [];
  private texts: Txt[] = [];

  constructor() {
    this.group.name = 'fx';
  }

  burst(at: THREE.Vector3, color: number, n = 10, speed = 2.2, size = 0.07, up = 1.6) {
    for (let i = 0; i < n; i++) {
      if (this.bits.length > 160) break;
      const mesh = new THREE.Mesh(BIT_GEO, bitMat(color));
      mesh.userData.size = size * (0.6 + Math.random() * 0.8);
      mesh.scale.setScalar(mesh.userData.size);
      mesh.position.copy(at);
      const a = Math.random() * Math.PI * 2;
      const vel = new THREE.Vector3(Math.cos(a), up * (0.5 + Math.random()), Math.sin(a)).multiplyScalar(speed * (0.4 + Math.random() * 0.6));
      this.group.add(mesh);
      this.bits.push({ mesh, vel, life: 0, max: 0.6 + Math.random() * 0.5, spin: (Math.random() - 0.5) * 12 });
    }
  }

  /** Anillo de agua o polvo que se expande en el suelo. */
  ring(at: THREE.Vector3, color: number, size = 1) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.22, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    m.position.copy(at).y += 0.03;
    m.userData.ring = size;
    this.group.add(m);
    this.bits.push({ mesh: m, vel: new THREE.Vector3(), life: 0, max: 0.8, spin: 0 });
  }

  text(at: THREE.Vector3, label: string, color = '#ffe9a8') {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 96;
    const g = c.getContext('2d')!;
    g.font = 'bold 64px "IM Fell English SC", Georgia, serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 10; g.strokeStyle = 'rgba(40,22,10,0.9)';
    g.strokeText(label, 128, 50);
    g.fillStyle = color;
    g.fillText(label, 128, 50);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    s.scale.set(1.6, 0.6, 1);
    s.position.copy(at);
    s.renderOrder = 20;
    this.group.add(s);
    this.texts.push({ sprite: s, life: 0 });
  }

  update(dt: number) {
    for (let i = this.bits.length - 1; i >= 0; i--) {
      const b = this.bits[i];
      b.life += dt;
      const k = b.life / b.max;
      if (b.mesh.userData.ring) {
        b.mesh.scale.setScalar(1 + k * 6 * b.mesh.userData.ring);
      } else {
        b.vel.y -= 9 * dt;
        b.mesh.position.addScaledVector(b.vel, dt);
        b.mesh.rotation.x += b.spin * dt;
        b.mesh.rotation.y += b.spin * dt * 0.7;
        b.mesh.scale.setScalar(b.mesh.userData.size * Math.min(1, (1 - k) * 2.5));
      }
      if (b.mesh.userData.ring) (b.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - k;
      if (k >= 1) {
        this.group.remove(b.mesh);
        if (b.mesh.userData.ring) { b.mesh.geometry.dispose(); (b.mesh.material as THREE.Material).dispose(); }
        this.bits.splice(i, 1);
      }
    }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life += dt;
      t.sprite.position.y += dt * 0.9;
      t.sprite.material.opacity = Math.min(1, (1.6 - t.life) * 2);
      if (t.life > 1.6) {
        this.group.remove(t.sprite);
        t.sprite.material.map?.dispose();
        t.sprite.material.dispose();
        this.texts.splice(i, 1);
      }
    }
  }
}
