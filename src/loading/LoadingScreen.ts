import * as THREE from 'three';
import { el } from '../ui/UI';
import { fbm, Rng, smoothstep } from '../util/random';
import { treeGeometry, windify, windUniform } from '../world/Vegetation';
import { BIOMES } from '../data/biomes';
import { builders } from '../world/buildings';
import { setNightFactor } from '../world/materials';
import { Sky } from '../world/Sky';
import { ambientParticles, glowParticles, smokeParticles, particleViewport } from '../world/Particles';

const TIPS = [
  'Los duendes con un rombo dorado sobre la cabeza tienen algo que pedirte.',
  'Toca un barril o una calabaza para darle un empujón.',
  'Un burgo con faroles, pozo y taberna es un burgo feliz.',
  'Los edificios se desgastan: repáralos antes de que goteen.',
  'Mejora el Salón del Burgo para excavar más hondo en la pared.',
  'Puedes bautizar a cada duende y teñir su ropa como quieras.',
  'De noche las ventanas se encienden y las luciérnagas salen a pasear.',
  'Envía a tus duendes de viaje: vuelven con regalos e historias.',
];

const pathX = (z: number) => Math.sin(z * 0.075) * 3.2 + Math.sin(z * 0.21) * 0.8;

/** Pantalla de carga: la cámara recorre un bosque de noche hasta un pueblo iluminado con faroles. */
export class LoadingScreen {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 500);
  readonly overlay: HTMLElement;
  private curve!: THREE.CatmullRomCurve3;
  private t = 0;
  private built = false;
  private particles: THREE.Points[] = [];
  private sky!: Sky;
  private tipTimer = 0;
  private tipIndex = Math.floor(Math.random() * TIPS.length);
  private enterResolve: (() => void) | null = null;

  constructor(private renderer: THREE.WebGLRenderer, uiRoot: HTMLElement) {
    this.overlay = el(`<div id="loading">
      <div class="title-sign wood"><span class="rope l"></span><span class="rope r"></span><h1>Walk-town</h1><p>Un burgo de duendes dentro de tu pared</p></div>
      <div class="load-foot">
        <div class="tip"></div>
        <div class="progress wood"><div class="fill"></div></div>
        <button class="btn wax enter-btn hidden">Entrar al bosque</button>
      </div>
    </div>`);
    uiRoot.append(this.overlay);
    this.overlay.querySelector('.tip')!.textContent = TIPS[this.tipIndex];
    this.overlay.querySelector('.enter-btn')!.addEventListener('click', (e) => {
      const b = e.currentTarget as HTMLButtonElement;
      if (b.disabled) return;
      b.disabled = true;
      b.textContent = 'Abriendo el burgo…';
      this.enterResolve?.();
    });
    this.scene.background = new THREE.Color(0x05070f);
    addEventListener('resize', this.onResize);
    this.onResize();
  }

  private onResize = () => {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight, false);
    particleViewport.value = innerHeight * this.renderer.getPixelRatio();
  };

  /** Construye el bosque y el pueblo (requiere las texturas ya generadas). */
  build() {
    const s = this.scene;
    s.fog = new THREE.FogExp2(0x0a1022, 0.032);
    s.add(new THREE.HemisphereLight(0x2a3a6a, 0x0a0806, 0.55));
    const moon = new THREE.DirectionalLight(0x9fb4ff, 0.9);
    moon.position.set(-20, 30, -10);
    s.add(moon);
    this.sky = new Sky(0x0a1030, 0x1a2448, 160);
    this.sky.mesh.position.set(0, -10, 90);
    this.sky.uniforms.uNight.value = 1;
    this.sky.uniforms.uSunDir.value.set(0.3, -0.5, 0.6).normalize();
    s.add(this.sky.mesh);

    // Suelo con sendero
    const geo = new THREE.PlaneGeometry(70, 110, 70, 110).rotateX(-Math.PI / 2);
    geo.translate(0, 0, 30);
    const pos = geo.attributes.position;
    const col = new Float32Array(pos.count * 3);
    const grass = new THREE.Color(0x1c2a18), dirt = new THREE.Color(0x3a2c20), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const dp = Math.abs(x - pathX(z));
      const clearing = Math.hypot(x, z + 2);
      const flat = smoothstep(12, 6, clearing);
      const h = (fbm(x * 0.08, z * 0.08, 4, 3) - 0.45) * 4 * (1 - flat) + smoothstep(3, 12, dp) * 1.5 * (1 - flat);
      pos.setY(i, h);
      c.copy(grass).lerp(dirt, smoothstep(1.6, 0.6, dp) * (z > 2 ? 1 : 0) + smoothstep(5, 2, clearing) * 0.5);
      c.multiplyScalar(0.8 + fbm(x * 0.4, z * 0.4, 2, 5) * 0.4);
      col.set([c.r, c.g, c.b], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    s.add(ground);
    const heightAt = (x: number, z: number) => {
      const clearing = Math.hypot(x, z + 2);
      const flat = smoothstep(12, 6, clearing);
      const dp = Math.abs(x - pathX(z));
      return (fbm(x * 0.08, z * 0.08, 4, 3) - 0.45) * 4 * (1 - flat) + smoothstep(3, 12, dp) * 1.5 * (1 - flat);
    };

    // Bosque
    const rng = new Rng(77);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    windify(mat, 0.03, 1.5);
    const kinds: ['pine', 'oak', 'birch'] = ['pine', 'oak', 'birch'];
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const k of kinds) {
      const g = treeGeometry(k, new Rng(k.length * 31), BIOMES[0]);
      const n = k === 'pine' ? 420 : 160;
      const inst = new THREE.InstancedMesh(g, mat, n);
      let placed = 0;
      for (let tries = 0; tries < n * 8 && placed < n; tries++) {
        const x = rng.range(-34, 34), z = rng.range(-20, 80);
        if (Math.abs(x - pathX(z)) < 2.6 || Math.hypot(x, z + 2) < 11) continue;
        if (Math.hypot(x, z - 15) < 6.5 || Math.hypot(x - pathX(z) * 0.5, z - 13) < 4) continue;
        const s2 = rng.range(0.9, 1.8);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.next() * 6.28);
        m4.compose(p.set(x, heightAt(x, z) - 0.1, z), q, sc.set(s2, s2 * rng.range(0.9, 1.3), s2));
        inst.setMatrixAt(placed, m4);
        inst.setColorAt(placed, new THREE.Color().setHSL(0.3, 0.2, rng.range(0.25, 0.45)));
        placed++;
      }
      inst.count = placed;
      s.add(inst);
    }

    // Pueblo en el claro
    setNightFactor(1);
    const smoke: THREE.Vector3[] = [];
    const glows: THREE.Vector3[] = [];
    const village: [string, number, number, number][] = [
      ['salon', 0, -6, 2], ['cabana', -5, -2, 2], ['cabana', 5, -1.5, 3], ['taberna', -4.5, 3.5, 2], ['cabana', 6, 4, 1],
      ['molino', -8, -7, 2], ['torre', 8, -7, 1], ['herreria', 2.5, 1.5, 2], ['pozo', -0.5, 2.5, 2], ['mercado', 4, 6.5, 1],
      ['farol', -1.8, 6.5, 1], ['farol', 1.8, 8.5, 1], ['farol', -2.5, -1.5, 1], ['farol', 2.4, -2.5, 1], ['cabana', -7.5, 0.5, 1],
    ];
    const spinners: THREE.Object3D[] = [];
    for (const [type, x, z, lvl] of village) {
      const r = builders[type](lvl, new Rng(x * 13 + z * 7));
      r.object.position.set(x, heightAt(x, z), z);
      r.object.rotation.y = Math.atan2(-x * 0.2, 10);
      r.object.updateMatrix();
      s.add(r.object);
      for (const v of r.smoke) smoke.push(v.clone().applyMatrix4(r.object.matrix));
      for (const v of r.glows) glows.push(v.clone().applyMatrix4(r.object.matrix));
      spinners.push(...r.spinners);
    }
    this.spinners = spinners;
    // Luces cálidas reales (pocas) para que el pueblo ilumine el claro
    for (const [x, z] of [[-3, 3], [3, 0], [0, -4]]) {
      const l = new THREE.PointLight(0xffa04a, 14, 12, 2);
      l.position.set(x, 2.2, z);
      s.add(l);
    }
    this.particles = [smokeParticles(smoke, 12), glowParticles(glows, 0xffb35a, 1.3), ambientParticles('fireflies', 320)];
    const fire = this.particles[2];
    fire.position.set(0, 0, 18);
    (fire.material as THREE.ShaderMaterial).uniforms.uBox.value.set(30, 4, 70);
    for (const pp of this.particles) {
      const u = (pp.material as THREE.ShaderMaterial).uniforms;
      if (u.uNight) u.uNight.value = 1;
      s.add(pp);
    }

    this.curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(pathX(62), 1.7, 62),
      new THREE.Vector3(pathX(46), 1.8, 46),
      new THREE.Vector3(pathX(32), 2.0, 32),
      new THREE.Vector3(pathX(20), 2.4, 20),
      new THREE.Vector3(pathX(13) * 0.5, 4.2, 14),
      new THREE.Vector3(0, 7.5, 15),
    ]);
    this.built = true;
  }
  private spinners: THREE.Object3D[] = [];

  setProgress(p: number) {
    (this.overlay.querySelector('.fill') as HTMLElement).style.width = `${Math.round(p * 100)}%`;
  }

  waitEnter(): Promise<void> {
    const b = this.overlay.querySelector('.enter-btn')!;
    b.classList.remove('hidden');
    this.overlay.querySelector('.progress')!.classList.add('hidden');
    return new Promise((res) => (this.enterResolve = res));
  }

  update(dt: number) {
    this.tipTimer += dt;
    if (this.tipTimer > 5) {
      this.tipTimer = 0;
      const tip = this.overlay.querySelector('.tip') as HTMLElement;
      tip.style.opacity = '0';
      setTimeout(() => { this.tipIndex = (this.tipIndex + 1) % TIPS.length; tip.textContent = TIPS[this.tipIndex]; tip.style.opacity = '1'; }, 450);
    }
    if (!this.built) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.t += dt;
    windUniform.value += dt;
    const k = Math.min(this.t / 13, 1);
    const e = 1 - Math.pow(1 - k, 2.2);
    const p = this.curve.getPointAt(e);
    p.y += Math.sin(this.t * 1.7) * 0.05 * (1 - k);
    this.camera.position.copy(p);
    if (k >= 1) this.camera.position.x += Math.sin(this.t * 0.25) * 1.2;
    const ahead = this.curve.getPointAt(Math.min(e + 0.08, 1));
    const look = new THREE.Vector3(ahead.x, 1.2, ahead.z - 6).lerp(new THREE.Vector3(0, 1.4, -2), smoothstep(0.55, 1, k));
    this.camera.lookAt(look);
    for (const s of this.spinners) s.rotation.z -= dt * 0.6;
    for (const pp of this.particles) (pp.material as THREE.ShaderMaterial).uniforms.uTime.value = this.t;
    this.sky.uniforms.uTime.value = this.t;
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    removeEventListener('resize', this.onResize);
    this.overlay.style.transition = 'opacity 0.6s';
    this.overlay.style.opacity = '0';
    setTimeout(() => this.overlay.remove(), 650);
    setNightFactor(0);
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh || (o as THREE.Points).isPoints) m.geometry?.dispose();
    });
  }
}
