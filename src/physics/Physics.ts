import * as THREE from 'three';
import type RAPIER_NS from '@dimforge/rapier3d-compat';
import { getMaterials } from '../world/materials';
import { Terrain } from '../world/Terrain';

type R = typeof RAPIER_NS;
let RAPIER: R | null = null;

/** Carga el motor de física (WASM) una sola vez; se hace durante la pantalla de carga. */
export async function initPhysics(): Promise<void> {
  if (RAPIER) return;
  const mod = await import('@dimforge/rapier3d-compat');
  await mod.init();
  RAPIER = mod as unknown as R;
}

export type PropKind = 'barrel' | 'crate' | 'pumpkin' | 'hay' | 'log';

interface Prop {
  body: RAPIER_NS.RigidBody;
  mesh: THREE.Mesh;
  home: THREE.Vector3;
}

const geos: Record<PropKind, THREE.BufferGeometry> = {
  barrel: new THREE.CylinderGeometry(0.15, 0.15, 0.36, 12),
  crate: new THREE.BoxGeometry(0.3, 0.3, 0.3),
  pumpkin: new THREE.SphereGeometry(0.16, 12, 8).scale(1, 0.8, 1),
  hay: new THREE.CylinderGeometry(0.2, 0.2, 0.32, 12).rotateZ(Math.PI / 2),
  log: new THREE.CylinderGeometry(0.08, 0.08, 0.6, 8).rotateZ(Math.PI / 2),
};

/**
 * Física de objetos sueltos (barriles, cajas, calabazas...): el jugador los empuja,
 * los duendes chocan con ellos, ruedan por las colinas y caen al agua.
 */
export class Physics {
  private world: RAPIER_NS.World | null = null;
  private props: Prop[] = [];
  private goblinBodies = new Map<string, RAPIER_NS.RigidBody>();
  private terrainCollider: RAPIER_NS.Collider | null = null;
  private acc = 0;
  readonly group = new THREE.Group();
  private mats: Record<PropKind, THREE.Material>;

  constructor() {
    const m = getMaterials();
    this.mats = {
      barrel: m.planks,
      crate: m.planks,
      pumpkin: new THREE.MeshStandardMaterial({ color: 0xd8742a, roughness: 0.6 }),
      hay: m.roofThatch,
      log: m.timber,
    };
    if (RAPIER) this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  }

  get ready() {
    return !!this.world;
  }

  setTerrain(t: Terrain) {
    if (!this.world || !RAPIER) return;
    if (this.terrainCollider) this.world.removeCollider(this.terrainCollider, false);
    const g = t.mesh.geometry;
    const pos = g.attributes.position.array as Float32Array;
    const idx = g.index ? new Uint32Array(g.index.array) : new Uint32Array([...Array(pos.length / 3).keys()]);
    this.terrainCollider = this.world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(pos), idx).setFriction(0.9));
  }

  spawn(kind: PropKind, x: number, y: number, z: number) {
    if (!this.world || !RAPIER || this.props.length > 40) return;
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, y, z).setLinearDamping(0.3).setAngularDamping(0.4).setCanSleep(true));
    let desc: RAPIER_NS.ColliderDesc;
    switch (kind) {
      case 'barrel': desc = RAPIER.ColliderDesc.cylinder(0.18, 0.15); break;
      case 'crate': desc = RAPIER.ColliderDesc.cuboid(0.15, 0.15, 0.15); break;
      case 'pumpkin': desc = RAPIER.ColliderDesc.ball(0.15); break;
      case 'hay': desc = RAPIER.ColliderDesc.roundCylinder(0.14, 0.18, 0.02).setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }); break;
      case 'log': desc = RAPIER.ColliderDesc.capsule(0.22, 0.08).setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 }); break;
    }
    this.world.createCollider(desc.setDensity(kind === 'pumpkin' ? 0.6 : 1).setRestitution(kind === 'pumpkin' ? 0.45 : 0.15).setFriction(0.7), body);
    const mesh = new THREE.Mesh(geos[kind], this.mats[kind]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.prop = this.props.length;
    this.group.add(mesh);
    this.props.push({ body, mesh, home: new THREE.Vector3(x, y, z) });
  }

  /** Empujón desde el dedo del jugador. dir en coordenadas de aldea. */
  poke(mesh: THREE.Object3D, dir: THREE.Vector3, strength = 1) {
    const p = this.props.find((pp) => pp.mesh === mesh);
    if (!p) return false;
    const m = p.body.mass();
    p.body.wakeUp();
    p.body.applyImpulse({ x: dir.x * 2.2 * m * strength, y: 2.6 * m * strength, z: dir.z * 2.2 * m * strength }, true);
    p.body.applyTorqueImpulse({ x: (Math.random() - 0.5) * 0.05 * m, y: (Math.random() - 0.5) * 0.05 * m, z: (Math.random() - 0.5) * 0.05 * m }, true);
    return true;
  }

  get meshes() {
    return this.props.map((p) => p.mesh);
  }

  /** Los duendes son cuerpos cinemáticos que apartan los objetos al pasar. */
  syncGoblin(id: string, pos: THREE.Vector3, visible: boolean) {
    if (!this.world || !RAPIER) return;
    let b = this.goblinBodies.get(id);
    if (!b) {
      b = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y + 0.35, pos.z));
      this.world.createCollider(RAPIER.ColliderDesc.capsule(0.2, 0.15), b);
      this.goblinBodies.set(id, b);
    }
    b.setNextKinematicTranslation({ x: pos.x, y: visible ? pos.y + 0.35 : -50, z: pos.z });
  }

  removeGoblin(id: string) {
    const b = this.goblinBodies.get(id);
    if (b && this.world) this.world.removeRigidBody(b);
    this.goblinBodies.delete(id);
  }

  step(dt: number) {
    if (!this.world) return;
    this.acc += Math.min(dt, 0.1);
    const fixed = 1 / 60;
    let n = 0;
    while (this.acc >= fixed && n < 3) {
      this.world.timestep = fixed;
      this.world.step();
      this.acc -= fixed;
      n++;
    }
    for (const p of this.props) {
      const t = p.body.translation();
      if (t.y < -4) {
        p.body.setTranslation({ x: p.home.x, y: p.home.y + 1, z: p.home.z }, true);
        p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        continue;
      }
      const r = p.body.rotation();
      p.mesh.position.set(t.x, t.y, t.z);
      p.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }
}
