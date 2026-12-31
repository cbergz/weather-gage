import * as THREE from 'three';
import type { Shot } from '../../shared/types.ts';

/** Follow one real ball. The normal gun camera and its aim stay on the ship. */
export class ShotCamera {
  private id?: number;
  private linger = 0;
  private spent = false;
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();

  get active() { return this.id !== undefined; }

  reset() {
    this.id = undefined;
    this.spent = false;
  }

  update(shots: Shot[], gunner: string, ship: number, held: boolean, dt: number) {
    if (!held) { this.reset(); return; }
    const mine = (b: Shot) => b.gunner === gunner && b.ship === ship;
    if (this.spent) {
      // Don't cut back and forth between balls from the same broadside.
      this.spent = shots.some(mine);
      return;
    }
    const b = this.active ? shots.find((q) => q.id === this.id && mine(q))
      : shots.find((q) => mine(q) && q.age >= .16);
    if (!b) {
      if (this.active && (this.linger -= dt) <= 0) {
        this.id = undefined;
        this.spent = shots.some(mine);
      }
      return;
    }
    this.id = b.id;
    this.linger = .42;
    const h = Math.max(1, Math.hypot(b.vx, b.vz));
    this.eye.set(b.x - 8 * b.vx / h, Math.max(1.8, b.y + 1.8 - 8 * b.vy / h), b.z - 8 * b.vz / h);
    this.look.set(b.x + 6 * b.vx / h, b.y + 6 * b.vy / h, b.z + 6 * b.vz / h);
  }

  apply(camera: THREE.PerspectiveCamera) {
    camera.position.copy(this.eye);
    camera.lookAt(this.look);
    camera.fov = 62;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
