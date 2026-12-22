import * as THREE from 'three';
import { PLAYER_CONFIG, TEAMS } from './constants.js';
import { createKitTexture, createSoftShadowTexture } from './textures.js';

const SKIN_TONES = ['#f2c29b', '#e2a878', '#c68642', '#8d5524', '#f6d2b5', '#b57444'];
const HAIR_COLORS = ['#111827', '#291d16', '#4a3121', '#1f2937', '#6b4423', '#0f172a'];

export class FootballPlayer {
  constructor({ id, teamId, num, name, role, homeX, homeZ, index }) {
    this.id = id;
    this.team = teamId; // 'home' | 'away'
    this.teamConfig = TEAMS[teamId];
    this.num = num;
    this.name = name;
    this.role = role; // 'GK' | 'DEF' | 'MID' | 'FWD'
    this.isGK = role === 'GK';

    this.homePos = new THREE.Vector3(homeX, 0, homeZ);
    this.pos = new THREE.Vector3(homeX, 0, homeZ);
    this.vel = new THREE.Vector3(0, 0, 0);
    this.facing = teamId === 'home' ? 0 : Math.PI; // 0 = +X, PI = -X

    this.stamina = 100;
    this.sprinting = false;
    this.stridePhase = index * 0.7;

    // Action timers
    this.kickTimer = 0;
    this.tackleTimer = 0;
    this.tackleCooldown = 0;
    this.tackleDir = new THREE.Vector3(1, 0, 0);
    this.diveTimer = 0;
    this.diveDir = 0; // -1 or +1 along Z
    this.celebrateTimer = 0;
    this.pickupLockTimer = 0; // brief cooldown right after kicking/losing ball

    this.root = new THREE.Group();
    this.root.name = `Player_${teamId}_${num}`;
    this.root.position.copy(this.pos);

    this._buildMesh(index);
    this._buildIndicators();
  }

  _buildMesh(index) {
    const tc = this.teamConfig;
    const jerseyHex = this.isGK ? tc.gkPrimaryHex : tc.primaryHex;
    const accentHex = this.isGK ? tc.gkAccentHex : tc.accentHex;
    const shortsHex = this.isGK ? '#111827' : tc.shortsHex;
    const socksHex = this.isGK ? tc.gkPrimaryHex : tc.socksHex;
    const bootHex = this.isGK ? '#0f172a' : (tc.bootHex || (this.team === 'home' ? '#0f172a' : '#f8fafc'));

    const skinHex = SKIN_TONES[index % SKIN_TONES.length];
    const hairHex = HAIR_COLORS[(index * 3) % HAIR_COLORS.length];

    const skinMat = new THREE.MeshLambertMaterial({ color: skinHex });
    const hairMat = new THREE.MeshLambertMaterial({ color: hairHex });
    this._kitTex = createKitTexture(jerseyHex, accentHex, this.num, this.isGK ? { pattern: 'solid', numberHex: '#ffffff' } : {
      pattern: tc.pattern || 'solid',
      stripeHex: tc.stripeHex,
      numberHex: tc.numberHex || '#ffffff',
    });
    this.jerseyMat = new THREE.MeshLambertMaterial({
      map: this._kitTex,
    });
    this.sleeveMat = new THREE.MeshLambertMaterial({ color: jerseyHex });
    this.trimMat = new THREE.MeshLambertMaterial({ color: accentHex });
    this.shortsMat = new THREE.MeshLambertMaterial({ color: shortsHex });
    this.socksMat = new THREE.MeshLambertMaterial({ color: socksHex });
    this.sockBandMat = new THREE.MeshLambertMaterial({ color: accentHex });
    this.bootMat = new THREE.MeshLambertMaterial({
      color: bootHex,
    });
    this.bootStripeMat = new THREE.MeshLambertMaterial({
      color: '#f8fafc',
    });
    this.gloveMat = new THREE.MeshLambertMaterial({
      color: this.isGK ? '#f8fafc' : skinHex,
    });

    // Soft radial contact shadow right under cleats
    const shadowDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(1.48, 1.48),
      new THREE.MeshBasicMaterial({
        map: createSoftShadowTexture(),
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.015;
    this.root.add(shadowDisc);

    // Body rig (rotates in Y to face direction, local +Z = forward,
    // and set bodyPivot.rotation.y = Math.atan2(dirX, dirZ) so standard limb swing in X works naturally!)
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    this.hips = new THREE.Group();
    this.hips.position.y = 0.98;
    this.bodyPivot.add(this.hips);

    // Torso
    const torsoGeo = new THREE.BoxGeometry(0.54, 0.64, 0.30);
    const torso = new THREE.Mesh(torsoGeo, this.jerseyMat);
    torso.position.y = 0.34;
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.hips.add(torso);

    // Pelvis / Shorts waist + trim
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.22, 0.28), this.shortsMat);
    pelvis.position.y = -0.02;
    pelvis.castShadow = true;
    this.hips.add(pelvis);

    // Head Group
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.72, 0);
    this.hips.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.12, 8), skinMat);
    neck.position.y = 0.04;
    this.headGroup.add(neck);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), skinMat);
    head.position.y = 0.22;
    head.castShadow = true;
    this.headGroup.add(head);

    // Hair style variations per player index
    const hairStyle = index % 4;
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.202, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hairMat
    );
    hairCap.position.set(0, 0.24, -0.02);
    this.headGroup.add(hairCap);

    if (hairStyle === 1) {
      // Textured curly crown volume
      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), hairMat);
      crown.scale.set(1.25, 0.72, 1.15);
      crown.position.set(0, 0.36, -0.01);
      this.headGroup.add(crown);
    } else if (hairStyle === 2) {
      // Athletic swept crest / quiff
      const quiff = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.10, 0.24), hairMat);
      quiff.position.set(0, 0.40, 0.02);
      quiff.rotation.x = -0.18;
      this.headGroup.add(quiff);
    } else if (hairStyle === 3) {
      // Short styled back-bun / tapered crop
      const backCrop = new THREE.Mesh(new THREE.SphereGeometry(0.10, 8, 8), hairMat);
      backCrop.position.set(0, 0.26, -0.17);
      this.headGroup.add(backCrop);
    }

    // Arms (left & right articulated pivots at shoulders)
    const buildArm = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.34, 0.58, 0);

      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.28, 0.16), this.sleeveMat);
      upper.position.y = -0.11;
      upper.castShadow = true;
      pivot.add(upper);

      // Sleeve cuff accent band
      const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.156, 0.045, 0.166), this.trimMat);
      cuff.position.y = -0.23;
      pivot.add(cuff);

      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.30, 8), skinMat);
      lower.position.y = -0.37;
      lower.castShadow = true;
      pivot.add(lower);

      const hand = new THREE.Mesh(
        new THREE.SphereGeometry(this.isGK ? 0.085 : 0.06, 8, 8),
        this.gloveMat
      );
      hand.position.y = -0.54;
      pivot.add(hand);

      this.hips.add(pivot);
      return pivot;
    };

    this.leftArm = buildArm(-1);
    this.rightArm = buildArm(1);

    // Legs (left & right articulated pivots at hip sockets)
    const buildLeg = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.145, -0.06, 0);

      // Shorts thigh + side trim stripe
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.34, 0.21), this.shortsMat);
      upper.position.y = -0.17;
      upper.castShadow = true;
      pivot.add(upper);

      const shortStripe = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.31, 0.06), this.trimMat);
      shortStripe.position.set(side * 0.095, -0.17, 0);
      pivot.add(shortStripe);

      // Exposed knee
      const knee = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.072, 0.14, 8), skinMat);
      knee.position.y = -0.40;
      pivot.add(knee);

      // Socked calf + top turnover band
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.06, 0.36, 8), this.socksMat);
      shin.position.y = -0.64;
      shin.castShadow = true;
      pivot.add(shin);

      const sockBand = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.076, 0.065, 8), this.sockBandMat);
      sockBand.position.y = -0.49;
      pivot.add(sockBand);

      // Football cleat boot + athletic stripe (points toward +Z forward)
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.27), this.bootMat);
      boot.position.set(0, -0.86, 0.06);
      boot.castShadow = true;
      pivot.add(boot);

      const bootTrim = new THREE.Mesh(new THREE.BoxGeometry(0.146, 0.032, 0.18), this.bootStripeMat);
      bootTrim.position.set(0, -0.845, 0.05);
      pivot.add(bootTrim);

      this.hips.add(pivot);
      return pivot;
    };

    this.leftLeg = buildLeg(-1);
    this.rightLeg = buildLeg(1);
  }

  applyTeamKit(teamConfig) {
    this.teamConfig = teamConfig;
    const jerseyHex = this.isGK ? teamConfig.gkPrimaryHex : teamConfig.primaryHex;
    const accentHex = this.isGK ? teamConfig.gkAccentHex : teamConfig.accentHex;
    const shortsHex = this.isGK ? '#111827' : teamConfig.shortsHex;
    const socksHex = this.isGK ? teamConfig.gkPrimaryHex : teamConfig.socksHex;
    const bootHex = this.isGK ? '#0f172a' : (teamConfig.bootHex || '#0f172a');

    const newTex = createKitTexture(jerseyHex, accentHex, this.num, this.isGK ? { pattern: 'solid', numberHex: '#ffffff' } : {
      pattern: teamConfig.pattern || 'solid',
      stripeHex: teamConfig.stripeHex,
      numberHex: teamConfig.numberHex || '#ffffff',
    });
    if (this._kitTex) this._kitTex.dispose();
    this._kitTex = newTex;
    this.jerseyMat.map = newTex;
    this.jerseyMat.needsUpdate = true;

    this.sleeveMat.color.set(jerseyHex);
    this.trimMat.color.set(accentHex);
    this.shortsMat.color.set(shortsHex);
    this.socksMat.color.set(socksHex);
    this.sockBandMat.color.set(accentHex);
    this.bootMat.color.set(bootHex);
  }

  _buildIndicators() {
    // Active controlled player ground ring
    const ringGeo = new THREE.RingGeometry(0.68, 0.92, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.activeRing = new THREE.Mesh(ringGeo, ringMat);
    this.activeRing.rotation.x = -Math.PI / 2;
    this.activeRing.position.y = 0.04;
    this.activeRing.visible = false;
    this.root.add(this.activeRing);

    // Floating overhead chevron/arrow above active player
    const arrowGeo = new THREE.ConeGeometry(0.28, 0.52, 4);
    const arrowMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
    });
    this.activeChevron = new THREE.Mesh(arrowGeo, arrowMat);
    this.activeChevron.rotation.x = Math.PI; // point downward toward head
    this.activeChevron.position.y = 2.62;
    this.activeChevron.visible = false;
    this.root.add(this.activeChevron);

    // Subtle pass-target ring for best teammate recipient
    const targetRingGeo = new THREE.RingGeometry(0.58, 0.72, 24);
    const targetRingMat = new THREE.MeshBasicMaterial({
      color: '#facc15',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.passTargetRing = new THREE.Mesh(targetRingGeo, targetRingMat);
    this.passTargetRing.rotation.x = -Math.PI / 2;
    this.passTargetRing.position.y = 0.035;
    this.passTargetRing.visible = false;
    this.root.add(this.passTargetRing);
  }

  setActiveIndicator(isActive) {
    this.activeRing.visible = isActive;
    this.activeChevron.visible = isActive;
  }

  setPassTargetIndicator(isTarget) {
    this.passTargetRing.visible = isTarget;
  }

  resetToHome() {
    this.pos.copy(this.homePos);
    this.vel.set(0, 0, 0);
    this.facing = this.team === 'home' ? 0 : Math.PI;
    this.stamina = 100;
    this.sprinting = false;
    this.kickTimer = 0;
    this.tackleTimer = 0;
    this.tackleCooldown = 0;
    this.diveTimer = 0;
    this.celebrateTimer = 0;
    this.pickupLockTimer = 0;
    this.syncTransform(0, 0);
  }

  startKick() {
    this.kickTimer = 0.28;
    this.pickupLockTimer = 0.24;
  }

  startTackle(dirX, dirZ) {
    const len = Math.hypot(dirX, dirZ);
    if (len > 0.001) {
      this.tackleDir.set(dirX / len, 0, dirZ / len);
    } else {
      this.tackleDir.set(Math.cos(this.facing), 0, Math.sin(this.facing));
    }
    this.facing = Math.atan2(this.tackleDir.z, this.tackleDir.x);
    this.tackleTimer = PLAYER_CONFIG.tackleDuration;
    this.tackleCooldown = PLAYER_CONFIG.tackleCooldown;
  }

  startDive(zSign) {
    this.diveDir = zSign >= 0 ? 1 : -1;
    this.diveTimer = 0.45;
  }

  get isTackling() {
    return this.tackleTimer > 0;
  }

  updateTimers(dt) {
    if (this.kickTimer > 0) this.kickTimer = Math.max(0, this.kickTimer - dt);
    if (this.tackleTimer > 0) this.tackleTimer = Math.max(0, this.tackleTimer - dt);
    if (this.tackleCooldown > 0) this.tackleCooldown = Math.max(0, this.tackleCooldown - dt);
    if (this.diveTimer > 0) this.diveTimer = Math.max(0, this.diveTimer - dt);
    if (this.celebrateTimer > 0) this.celebrateTimer = Math.max(0, this.celebrateTimer - dt);
    if (this.pickupLockTimer > 0) this.pickupLockTimer = Math.max(0, this.pickupLockTimer - dt);
  }

  syncTransform(dt, elapsed) {
    // Sanitize coordinates to prevent NaN propagation
    if (!Number.isFinite(this.pos.x)) this.pos.x = this.homePos.x;
    if (!Number.isFinite(this.pos.z)) this.pos.z = this.homePos.z;
    if (!Number.isFinite(this.facing)) this.facing = this.team === 'home' ? 0 : Math.PI;

    this.root.position.set(this.pos.x, 0, this.pos.z);

    // Body local +Z is forward; facing=0 means +X, facing=PI/2 means +Z
    const dirX = Math.cos(this.facing);
    const dirZ = Math.sin(this.facing);
    this.bodyPivot.rotation.y = Math.atan2(dirX, dirZ);

    const speed = Math.hypot(this.vel.x, this.vel.z);

    // Reset base rig posture
    this.hips.position.set(0, 0.98, 0);
    this.hips.rotation.set(0, 0, 0);
    this.leftArm.rotation.set(0, 0, 0.14);
    this.rightArm.rotation.set(0, 0, -0.14);
    this.leftLeg.rotation.set(0, 0, 0);
    this.rightLeg.rotation.set(0, 0, 0);

    if (this.tackleTimer > 0) {
      // Slide tackle pose: low body lean, right leg stretched forward
      const tNorm = this.tackleTimer / PLAYER_CONFIG.tackleDuration;
      const intensity = Math.sin(Math.min(1, tNorm) * Math.PI);
      this.hips.position.y = 0.98 - 0.56 * intensity;
      this.hips.rotation.x = -0.82 * intensity;
      this.rightLeg.rotation.x = -0.85 * intensity;
      this.leftLeg.rotation.x = 0.55 * intensity;
      this.leftArm.rotation.x = 0.7 * intensity;
      this.rightArm.rotation.x = -0.6 * intensity;
    } else if (this.diveTimer > 0 && this.isGK) {
      // GK sideways dive stretch
      const dNorm = Math.sin((this.diveTimer / 0.45) * Math.PI);
      this.hips.position.y = 0.98 - 0.35 * dNorm;
      this.hips.rotation.z = this.diveDir * 1.12 * dNorm;
      this.leftArm.rotation.z = 2.6 * dNorm;
      this.rightArm.rotation.z = -2.6 * dNorm;
    } else if (this.celebrateTimer > 0) {
      // Goal celebration arms-raised jump
      const hop = Math.abs(Math.sin(elapsed * 10 + this.num));
      this.hips.position.y = 0.98 + hop * 0.34;
      this.leftArm.rotation.x = -2.45;
      this.rightArm.rotation.x = -2.45;
      this.leftArm.rotation.z = 0.42;
      this.rightArm.rotation.z = -0.42;
    } else {
      // Normal run / idle stride animation
      const speedNorm = Math.min(1.4, speed / PLAYER_CONFIG.walkSpeed);
      if (speed > 0.25) {
        this.stridePhase += dt * (7.2 + speed * 0.72);
        const swing = Math.sin(this.stridePhase) * 0.85 * Math.min(1.15, speedNorm);
        const bob = Math.abs(Math.cos(this.stridePhase)) * 0.08 * Math.min(1, speedNorm);
        this.hips.position.y = 0.98 + bob;
        this.hips.rotation.x = 0.14 * Math.min(1.25, speedNorm); // sprint forward lean

        this.leftLeg.rotation.x = swing;
        this.rightLeg.rotation.x = -swing;
        this.leftArm.rotation.x = -swing * 0.85;
        this.rightArm.rotation.x = swing * 0.85;
      } else {
        // Subtle athletic idle breathing
        const breathe = Math.sin(elapsed * 2.6 + this.num) * 0.025;
        this.hips.position.y = 0.98 + breathe;
        if (this.isGK) {
          // Ready stance crouch for goalkeeper
          this.hips.position.y = 0.88 + breathe;
          this.hips.rotation.x = 0.16;
          this.leftArm.rotation.z = 0.48;
          this.rightArm.rotation.z = -0.48;
          this.leftArm.rotation.x = -0.45;
          this.rightArm.rotation.x = -0.45;
        }
      }

      // Kick leg follow-through override
      if (this.kickTimer > 0) {
        const kProgress = 1 - this.kickTimer / 0.28;
        const kickSwing = Math.sin(kProgress * Math.PI) * 1.25;
        this.rightLeg.rotation.x = -kickSwing;
        this.leftArm.rotation.x = kickSwing * 0.7;
      }
    }

    // Pulse active controlled player markers
    if (this.activeRing.visible) {
      const pulse = 1 + Math.sin(elapsed * 6.5) * 0.07;
      this.activeRing.scale.set(pulse, pulse, 1);
      this.activeChevron.position.y = 2.62 + Math.sin(elapsed * 7.0) * 0.12;
      this.activeChevron.rotation.y = elapsed * 2.4;
    }
  }
}
