import * as THREE from 'three';
import { PITCH, BALL_CONFIG } from './constants.js';
import { createSoccerBallTexture, createSoftShadowTexture } from './textures.js';

export class SoccerBall {
  constructor(scene) {
    this.pos = new THREE.Vector3(0, BALL_CONFIG.radius, 0);
    this.vel = new THREE.Vector3(0, 0, 0);
    this.lastTouchTeam = 'home';
    this.lastTouchPlayer = null;
    this.inGoal = false;

    const tex = createSoccerBallTexture();
    const geo = new THREE.SphereGeometry(BALL_CONFIG.radius, 16, 12);
    const mat = new THREE.MeshLambertMaterial({
      map: tex,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'MatchBall';
    this.mesh.position.copy(this.pos);
    scene.add(this.mesh);

    // Dynamic soft contact shadow beneath the ball (helps judge aerial height)
    const softShadowTex = createSoftShadowTexture();
    this.shadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(BALL_CONFIG.radius * 3.1, BALL_CONFIG.radius * 3.1),
      new THREE.MeshBasicMaterial({
        map: softShadowTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.set(0, 0.02, 0);
    scene.add(this.shadowMesh);

    // Subtle shot streak ring for high-speed power shots
    this.trailGroup = new THREE.Group();
    this.trailDots = [];
    const dotGeo = new THREE.SphereGeometry(BALL_CONFIG.radius * 0.42, 8, 8);
    for (let i = 0; i < 6; i++) {
      const m = new THREE.MeshBasicMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const dot = new THREE.Mesh(dotGeo, m);
      dot.visible = false;
      this.trailGroup.add(dot);
      this.trailDots.push(dot);
    }
    scene.add(this.trailGroup);
    this.trailPool = Array.from({ length: 6 }, () => new THREE.Vector3());
    this.trailCount = 0;

    this._rotAxis = new THREE.Vector3();
    this._deltaQuat = new THREE.Quaternion();
  }

  reset(x = 0, z = 0) {
    this.pos.set(x, BALL_CONFIG.radius, z);
    this.vel.set(0, 0, 0);
    this.inGoal = false;
    this.trailCount = 0;
    for (const d of this.trailDots) d.visible = false;
    this.syncVisuals(0);
  }

  applyImpulse(vx, vy, vz, kicker = null) {
    if (!Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz)) return;
    this.vel.set(vx, vy, vz);
    if (kicker) {
      this.lastTouchTeam = kicker.team;
      this.lastTouchPlayer = kicker;
    }
  }

  update(dt, callbacks = {}) {
    const { onPostHit, onGoalScored } = callbacks;
    const r = BALL_CONFIG.radius;

    // Gravity
    if (this.pos.y > r + 0.002 || this.vel.y > 0) {
      this.vel.y -= BALL_CONFIG.gravity * dt;
    }

    // Air drag
    const airFactor = Math.exp(-BALL_CONFIG.airDrag * dt);
    this.vel.x *= airFactor;
    this.vel.z *= airFactor;
    this.vel.y *= Math.exp(-BALL_CONFIG.airDrag * 0.45 * dt);

    // Integrate position
    const prevX = this.pos.x;
    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
    this.pos.z += this.vel.z * dt;

    // Ground bounce & grass rolling friction
    if (this.pos.y <= r) {
      this.pos.y = r;
      if (this.vel.y < -1.1) {
        this.vel.y = -this.vel.y * BALL_CONFIG.groundBounce;
      } else {
        this.vel.y = 0;
      }

      const groundFriction = Math.exp(-BALL_CONFIG.grassFriction * dt);
      this.vel.x *= groundFriction;
      this.vel.z *= groundFriction;

      if (Math.hypot(this.vel.x, this.vel.z) < BALL_CONFIG.stopSpeed && this.vel.y === 0) {
        this.vel.x = 0;
        this.vel.z = 0;
      }
    }

    // Collide with Goalposts & Crossbars on both ends
    for (const side of [-1, 1]) {
      const gx = side * PITCH.halfLength;
      const postR = PITCH.goalPostRadius + r;

      // Left & right vertical posts
      if (this.pos.y < PITCH.goalHeight + r) {
        for (const zSign of [-1, 1]) {
          const pz = zSign * PITCH.goalHalfWidth;
          const dx = this.pos.x - gx;
          const dz = this.pos.z - pz;
          const dist = Math.hypot(dx, dz);
          if (dist < postR && dist > 0.0001) {
            const nx = dx / dist;
            const nz = dz / dist;
            this.pos.x = gx + nx * postR;
            this.pos.z = pz + nz * postR;
            const vn = this.vel.x * nx + this.vel.z * nz;
            if (vn < 0) {
              this.vel.x -= 1.65 * vn * nx;
              this.vel.z -= 1.65 * vn * nz;
              if (onPostHit && Math.abs(vn) > 3.5) onPostHit(Math.abs(vn));
            }
          }
        }
      }

      // Horizontal crossbar
      if (Math.abs(this.pos.z) <= PITCH.goalHalfWidth + r) {
        const dx = this.pos.x - gx;
        const dy = this.pos.y - PITCH.goalHeight;
        const dist = Math.hypot(dx, dy);
        if (dist < postR && dist > 0.0001) {
          const nx = dx / dist;
          const ny = dy / dist;
          this.pos.x = gx + nx * postR;
          this.pos.y = PITCH.goalHeight + ny * postR;
          const vn = this.vel.x * nx + this.vel.y * ny;
          if (vn < 0) {
            this.vel.x -= 1.65 * vn * nx;
            this.vel.y -= 1.65 * vn * ny;
            if (onPostHit && Math.abs(vn) > 3.5) onPostHit(Math.abs(vn));
          }
        }
      }
    }

    // Check Goal Scoring (ball crosses goal line between posts & under crossbar)
    const insideMouthZ = Math.abs(this.pos.z) < PITCH.goalHalfWidth - r * 0.2;
    const underCrossbar = this.pos.y < PITCH.goalHeight - r * 0.05;

    if (!this.inGoal && insideMouthZ && underCrossbar) {
      if (this.pos.x > PITCH.halfLength + r * 0.35) {
        this.inGoal = true;
        if (onGoalScored) onGoalScored('home'); // Home scored in Away (+X) goal
      } else if (this.pos.x < -PITCH.halfLength - r * 0.35) {
        this.inGoal = true;
        if (onGoalScored) onGoalScored('away'); // Away scored in Home (-X) goal
      }
    }

    // Goal Net containment when inside either goal pocket
    if (Math.abs(this.pos.x) > PITCH.halfLength && insideMouthZ && this.pos.y <= PITCH.goalHeight + 0.1) {
      const side = this.pos.x > 0 ? 1 : -1;
      const backX = side * (PITCH.halfLength + PITCH.goalDepth - r);
      if ((side > 0 && this.pos.x > backX) || (side < 0 && this.pos.x < backX)) {
        this.pos.x = backX;
        this.vel.x = -this.vel.x * BALL_CONFIG.netDamping;
        this.vel.z *= 0.45;
        this.vel.y *= 0.45;
      }
      const maxSideZ = PITCH.goalHalfWidth - r;
      if (Math.abs(this.pos.z) > maxSideZ) {
        this.pos.z = Math.sign(this.pos.z) * maxSideZ;
        this.vel.z = -this.vel.z * BALL_CONFIG.netDamping;
      }
      if (this.pos.y > PITCH.goalHeight - r) {
        this.pos.y = PITCH.goalHeight - r;
        this.vel.y = -Math.abs(this.vel.y) * BALL_CONFIG.netDamping;
      }
    } else {
      // Keep ball cleanly inside pitch boundaries / perimeter rebounds so gameplay stays fluid
      const maxZ = PITCH.halfWidth - r * 0.5;
      if (Math.abs(this.pos.z) > maxZ) {
        this.pos.z = Math.sign(this.pos.z) * maxZ;
        this.vel.z = -this.vel.z * 0.62;
        this.vel.x *= 0.88;
      }

      // Goal-line outer boundary outside the goal mouth (keep play flowing fast)
      if (!insideMouthZ || !underCrossbar) {
        const maxX = PITCH.halfLength - r * 0.25;
        if (Math.abs(this.pos.x) > maxX) {
          // If ball was outside goal mouth or sailed over crossbar, bounce gently back into box
          if (Math.abs(prevX) <= PITCH.halfLength + 0.5) {
            this.pos.x = Math.sign(this.pos.x) * maxX;
            this.vel.x = -this.vel.x * 0.52;
            this.vel.z *= 0.85;
          }
        }
      }
    }

    // Hard safety clamp against runaway velocities or NaN
    if (!Number.isFinite(this.pos.x) || !Number.isFinite(this.pos.y) || !Number.isFinite(this.pos.z)) {
      this.reset(0, 0);
    }

    this.syncVisuals(dt);
  }

  syncVisuals(dt) {
    this.mesh.position.copy(this.pos);

    // Authentic 3D rolling rotation around axis perpendicular to velocity
    const horizSpeed = Math.hypot(this.vel.x, this.vel.z);
    if (horizSpeed > 0.05 && dt > 0) {
      this._rotAxis.set(this.vel.z / horizSpeed, 0, -this.vel.x / horizSpeed).normalize();
      const angle = (horizSpeed * dt) / BALL_CONFIG.radius;
      this._deltaQuat.setFromAxisAngle(this._rotAxis, angle);
      this.mesh.quaternion.premultiply(this._deltaQuat);
    }

    // Ground shadow scales & fades smoothly with ball altitude
    const altitude = Math.max(0, this.pos.y - BALL_CONFIG.radius);
    const shadowScale = Math.max(0.45, 1.0 - altitude * 0.08);
    this.shadowMesh.position.set(this.pos.x, 0.02, this.pos.z);
    this.shadowMesh.scale.set(shadowScale, shadowScale, 1);
    this.shadowMesh.material.opacity = Math.max(0.18, 0.78 - altitude * 0.08);

    // Shot power trail dots when moving fast (zero per-frame allocations)
    const totalSpeed = this.vel.length();
    if (totalSpeed > 18.5) {
      const maxLen = this.trailDots.length;
      const nextCount = Math.min(maxLen, this.trailCount + 1);
      for (let i = nextCount - 1; i > 0; i--) {
        this.trailPool[i].copy(this.trailPool[i - 1]);
      }
      this.trailPool[0].copy(this.pos);
      this.trailCount = nextCount;
      for (let i = 0; i < maxLen; i++) {
        const dot = this.trailDots[i];
        if (i < this.trailCount) {
          dot.visible = true;
          dot.position.copy(this.trailPool[i]);
          dot.material.opacity = (1 - i / maxLen) * 0.45;
          const s = 1 - i * 0.13;
          dot.scale.set(s, s, s);
        } else {
          dot.visible = false;
        }
      }
    } else if (this.trailCount > 0) {
      this.trailCount -= 1;
      for (let i = 0; i < this.trailDots.length; i++) {
        if (i < this.trailCount) {
          this.trailDots[i].position.copy(this.trailPool[i]);
          this.trailDots[i].material.opacity *= 0.7;
        } else {
          this.trailDots[i].visible = false;
        }
      }
    }
  }
}
