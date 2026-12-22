import * as THREE from 'three';
import {
  PITCH,
  BALL_CONFIG,
  PLAYER_CONFIG,
  CLUBS,
  TEAMS,
  FORMATIONS,
  FORMATION_NAMES,
  HOME_FORMATION,
  AWAY_FORMATION,
  MATCH_CONFIG,
  setTeamClub,
} from './constants.js';
import { buildStadium } from './stadium.js';
import { FootballPlayer } from './player.js';
import { SoccerBall } from './ball.js';
import { MatchAI } from './ai.js';
import { StadiumAudio } from './audio.js';
import { BroadcastHUD } from './hud.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

class Fifa27Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    const params = new URLSearchParams(window.location.search);
    this.demoMode = params.get('demo') === '1';

    this.gameMode = 'match'; // 'match' | 'penalty'
    this.score = [0, 0];
    this.clockSec = 0;
    this.elapsed = 0;
    this.frameCount = 0;
    this.fps = 60;
    this._fpsAccum = 0;
    this._fpsFrames = 0;
    this._lastTime = performance.now();
    this._tmpCamPos = new THREE.Vector3();
    this._tmpCamTarget = new THREE.Vector3();

    this.currentFormationName = '4-3-3';
    this.currentFormation = FORMATIONS['4-3-3'];
    this.kickoffFreezeTimer = 0;

    // Input state
    this.keys = new Set();
    this.shotCharging = false;
    this.shotCharge = 0;
    this.lastCommentaryAt = 0;

    // Goal slow-mo replay state
    this.goalReplay = {
      active: false,
      scoringTeam: 'home',
      scorer: null,
      scorerName: '',
      goalX: PITCH.halfLength,
      goalZ: 0,
      startedAtMs: 0,
      durationMs: Math.round(MATCH_CONFIG.goalResetDelaySec * 1000),
    };

    // Penalty Shootout state
    this.penalty = this._createInitialPenaltyState();

    this._initRenderer();
    this._initScene();
    this._initEntities();
    this._initPenaltyReticle();
    this._initHudAndAudio();
    this._bindEvents();
    this._exposeDebugApi();

    this.resetMatch(false);
    this.hud.pushCommentary(
      `Kickoff at Stadium 3D! ${TEAMS.home.displayName} take on ${TEAMS.away.displayName} under the floodlights.`,
      0,
      'LIVE'
    );

    // Render an initial frame immediately so first paint is populated
    this._renderFrame(0.016, 0.016);
    requestAnimationFrame((now) => this._loop(now));
  }

  _createInitialPenaltyState() {
    return {
      active: false,
      round: 1,
      maxRounds: 5,
      turn: 'home', // 'home' | 'away'
      homeGoals: 0,
      awayGoals: 0,
      homeKicks: [],
      awayKicks: [],
      phase: 'aim', // 'aim' | 'runup' | 'flight' | 'result'
      phaseTimer: 0,
      aimZ: 0,
      aimY: 1.35,
      power: 0,
      powerDir: 1,
      charging: false,
      kicker: null,
      keeper: null,
      targetZ: 0,
      targetY: 1.35,
      gkDiveZ: 0,
      gkDived: false,
      shotEvaluated: false,
      finished: false,
      winner: null,
      statusText: 'Aim with WASD/Arrows, hold & release Space (or click SHOOT) to strike!',
    };
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#071226');
    this.scene.fog = new THREE.FogExp2('#071226', 0.0026);

    this.camera = new THREE.PerspectiveCamera(
      44,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.5,
      450
    );
    this.camera.position.set(0, 27, 42);
    this.cameraTarget = new THREE.Vector3(0, 0.8, 0);
    this.camera.lookAt(this.cameraTarget);

    this.stadium = buildStadium(this.scene);
  }

  _initEntities() {
    this.ball = new SoccerBall(this.scene);
    this.players = [];

    HOME_FORMATION.forEach((cfg, idx) => {
      const p = new FootballPlayer({
        id: `home_${idx}`,
        teamId: 'home',
        num: cfg.num,
        name: cfg.name,
        role: cfg.role,
        homeX: cfg.x,
        homeZ: cfg.z,
        index: idx,
      });
      p.slotIndex = idx;
      this.scene.add(p.root);
      this.players.push(p);
    });

    AWAY_FORMATION.forEach((cfg, idx) => {
      const p = new FootballPlayer({
        id: `away_${idx}`,
        teamId: 'away',
        num: cfg.num,
        name: cfg.name,
        role: cfg.role,
        homeX: cfg.x,
        homeZ: cfg.z,
        index: idx + 7,
      });
      p.slotIndex = idx;
      this.scene.add(p.root);
      this.players.push(p);
    });

    this.activePlayer = this.players.find((p) => p.team === 'home' && p.num === 9) || this.players[6];
    this.ballHolder = null;
    this.passTarget = null;
    this.ai = new MatchAI();
  }

  _initPenaltyReticle() {
    this.penaltyReticle = new THREE.Group();
    this.penaltyReticle.name = 'PenaltyReticle';

    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.58, 28),
      new THREE.MeshBasicMaterial({
        color: '#facc15',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthTest: false,
      })
    );
    outerRing.rotation.y = -Math.PI / 2;
    this.penaltyReticle.add(outerRing);

    const innerDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.12, 16),
      new THREE.MeshBasicMaterial({
        color: '#ef4444',
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
        depthTest: false,
      })
    );
    innerDot.rotation.y = -Math.PI / 2;
    this.penaltyReticle.add(innerDot);

    const barMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const hBar = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.05), barMat);
    hBar.rotation.y = -Math.PI / 2;
    this.penaltyReticle.add(hBar);

    const vBar = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.9), barMat);
    vBar.rotation.y = -Math.PI / 2;
    this.penaltyReticle.add(vBar);

    this.penaltyReticle.visible = false;
    this.penaltyReticle.renderOrder = 20;
    this.scene.add(this.penaltyReticle);
  }

  _initHudAndAudio() {
    this.audio = new StadiumAudio();
    this.hud = new BroadcastHUD({
      onToggleDemo: () => this.toggleDemoMode(),
      onToggleMute: () => {
        const muted = this.audio.toggleMute();
        this.hud.setMuteState(muted);
      },
      onReset: () => {
        if (this.gameMode === 'penalty') {
          this.exitPenaltyShootout();
        }
        this.resetMatch(true);
      },
      onSelectClub: (side, clubId) => this.setClub(side, clubId),
      onCycleFormation: () => this.cycleFormation(),
      onTogglePenalties: () => {
        if (this.gameMode === 'penalty') {
          this.exitPenaltyShootout();
        } else {
          this.startPenaltyShootout();
        }
      },
      onExitPenalties: () => this.exitPenaltyShootout(),
      onRestartPenalties: () => this.startPenaltyShootout(),
      onPenaltyShootClick: () => {
        if (this.gameMode === 'penalty' && this.penalty.phase === 'aim' && this.penalty.turn === 'home') {
          this.shootPenalty(this.penalty.aimZ, this.penalty.aimY, 0.76);
        }
      },
    });

    this.hud.setDemoState(this.demoMode);
    this.hud.setMuteState(this.audio.muted);
    this.hud.setFormation(this.currentFormationName);
    this.hud.updateClubs(TEAMS.home, TEAMS.away);
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    });

    const unlockAudio = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlockAudio, { once: true });

    window.addEventListener('keydown', (e) => {
      this.audio.unlock();
      const code = e.code;

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
        e.preventDefault();
      }

      if (e.repeat) return;
      this.keys.add(code);

      // Global hotkeys
      if (code === 'KeyM') {
        const muted = this.audio.toggleMute();
        this.hud.setMuteState(muted);
        return;
      }
      if (code === 'KeyR') {
        if (this.gameMode === 'penalty') this.exitPenaltyShootout();
        this.resetMatch(true);
        return;
      }
      if (code === 'KeyT') {
        this.cycleFormation();
        return;
      }
      if (code === 'KeyC') {
        this.hud.toggleClubDrawer();
        return;
      }
      if (code === 'KeyP') {
        if (this.gameMode === 'penalty') this.exitPenaltyShootout();
        else this.startPenaltyShootout();
        return;
      }

      // Penalty mode key handling
      if (this.gameMode === 'penalty') {
        if ((code === 'Space' || code === 'KeyJ') && this.penalty.turn === 'home' && this.penalty.phase === 'aim') {
          this.penalty.charging = true;
          this.penalty.power = 0.2;
          this.penalty.powerDir = 1;
        }
        return;
      }

      // Normal match key handling
      if (this.goalReplay.active) return;

      if (code === 'KeyQ' || code === 'Tab') {
        this.switchActivePlayer();
      } else if (code === 'KeyE' || code === 'KeyX' || code === 'KeyK') {
        this._handleHumanPass();
      } else if (code === 'KeyF' || code === 'KeyL') {
        this._handleHumanTackle();
      } else if (code === 'Space' || code === 'KeyJ') {
        if (!this.demoMode) {
          const distToBall = Math.hypot(
            this.ball.pos.x - this.activePlayer.pos.x,
            this.ball.pos.z - this.activePlayer.pos.z
          );
          const homeHasBall = this.ballHolder && this.ballHolder.team === 'home';
          if (homeHasBall || distToBall < 8.0) {
            this.shotCharging = true;
            this.shotCharge = 0.55;
          } else {
            this._handleHumanTackle();
          }
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      const code = e.code;
      this.keys.delete(code);

      if (this.gameMode === 'penalty') {
        if ((code === 'Space' || code === 'KeyJ') && this.penalty.charging) {
          this.penalty.charging = false;
          if (this.penalty.turn === 'home' && this.penalty.phase === 'aim') {
            this.shootPenalty(this.penalty.aimZ, this.penalty.aimY, Math.max(0.35, this.penalty.power));
          }
        }
        return;
      }

      if ((code === 'Space' || code === 'KeyJ') && this.shotCharging) {
        this.shotCharging = false;
        const power = clamp(this.shotCharge, 0.62, 1.0);
        this.shotCharge = 0;
        if (!this.demoMode && !this.goalReplay.active) {
          const shooter =
            this.ballHolder && this.ballHolder.team === 'home'
              ? this.ballHolder
              : this.activePlayer;
          const aim = this._getHumanMoveVector();
          this.executeShot(shooter, power, aim.x, aim.z);
        }
      }
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.shotCharging = false;
      this.shotCharge = 0;
    });
  }

  _say(text, tag = 'LIVE', force = false) {
    const now = performance.now();
    if (!force && now - this.lastCommentaryAt < 1850) return;
    this.lastCommentaryAt = now;
    this.hud.pushCommentary(text, this.clockSec, tag);
  }

  setClub(side, clubId) {
    if (!CLUBS[clubId] || (side !== 'home' && side !== 'away')) return;
    setTeamClub(side, clubId);
    for (const p of this.players) {
      if (p.team === side) {
        p.applyTeamKit(TEAMS[side]);
      }
    }
    this.hud.updateClubs(TEAMS.home, TEAMS.away);
    this.stadium.updateClubDisplay(TEAMS.home, TEAMS.away, this.score);
    this._say(
      `Club update: ${TEAMS.home.displayName} vs ${TEAMS.away.displayName} live on the pitch!`,
      'CLUBS',
      true
    );
  }

  setFormation(formationName) {
    const profile = FORMATIONS[formationName];
    if (!profile) return;
    this.currentFormationName = profile.name;
    this.currentFormation = profile;

    // Update Home tactical slots in real time
    for (const p of this.players) {
      const slot = profile.slots[p.slotIndex];
      if (!slot) continue;
      if (p.team === 'home') {
        p.homePos.set(slot.x, 0, slot.z);
        if (!p.isGK) p.role = slot.role;
      }
    }

    this.hud.setFormation(profile.name);
    this._say(
      `Tactical switch: ${TEAMS.home.displayName} shift into ${profile.name} formation!`,
      'TACTICS',
      true
    );
  }

  cycleFormation() {
    const idx = FORMATION_NAMES.indexOf(this.currentFormationName);
    const next = FORMATION_NAMES[(idx + 1) % FORMATION_NAMES.length];
    this.setFormation(next);
    return next;
  }

  setDemoMode(enabled) {
    this.demoMode = Boolean(enabled);
    this.hud.setDemoState(this.demoMode);
    if (this.gameMode === 'penalty') {
      this.hud.setPenaltyMode(true);
    }
    this._say(
      this.demoMode
        ? `AI vs AI Broadcast Demo engaged for ${TEAMS.home.displayName} vs ${TEAMS.away.displayName}.`
        : `Manual control active! You control ${TEAMS.home.displayName}.`,
      'MODE',
      true
    );
  }

  toggleDemoMode() {
    this.setDemoMode(!this.demoMode);
    return this.demoMode;
  }

  resetMatch(announce = true) {
    this.score = [0, 0];
    this.clockSec = 0;
    this.goalReplay.active = false;
    this.shotCharging = false;
    this.shotCharge = 0;
    this.hud.hideGoalBanner();
    this.stadium.stopGoalCelebration(TEAMS.home, TEAMS.away, this.score);
    this._resetKickoffPositions();
    if (announce) {
      this.audio.playWhistle(0.35);
      this._say(
        `Match reset! Fresh kickoff between ${TEAMS.home.displayName} and ${TEAMS.away.displayName}.`,
        'KICKOFF',
        true
      );
    }
  }

  _resetKickoffPositions() {
    this.ball.reset(0, 0);
    this.ballHolder = null;
    this.ai.reset();
    this.kickoffFreezeTimer = MATCH_CONFIG.kickoffFreezeSec;

    for (const p of this.players) {
      p.resetToHome();
    }

    this.activePlayer = this.players.find((p) => p.team === 'home' && p.num === 9) || this.players[6];
    this._syncPlayerIndicators();

    // Smoothly orient broadcast camera toward center spot
    this.camera.position.set(0, 27, 41);
    this.cameraTarget.set(0, 0.8, 0);
    this.camera.lookAt(this.cameraTarget);
  }

  _syncPlayerIndicators() {
    for (const p of this.players) {
      p.setActiveIndicator(this.gameMode === 'match' && p.id === this.activePlayer.id);
      p.setPassTargetIndicator(
        this.gameMode === 'match' &&
          !this.demoMode &&
          this.passTarget !== null &&
          p.id === this.passTarget.id
      );
    }
  }

  switchActivePlayer() {
    const candidates = this.players.filter(
      (p) => p.team === 'home' && !p.isGK && p.id !== this.activePlayer.id
    );
    if (candidates.length === 0) return;

    candidates.sort((a, b) => {
      const da = Math.hypot(a.pos.x - this.ball.pos.x, a.pos.z - this.ball.pos.z);
      const db = Math.hypot(b.pos.x - this.ball.pos.x, b.pos.z - this.ball.pos.z);
      return da - db;
    });
    this.activePlayer = candidates[0];
    this._syncPlayerIndicators();
  }

  _getHumanMoveVector() {
    let x = 0;
    let z = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    const len = Math.hypot(x, z);
    if (len > 0) {
      x /= len;
      z /= len;
    }
    return { x, z, moving: len > 0 };
  }

  _handleHumanPass() {
    if (this.demoMode || this.goalReplay.active) return false;
    const distToBall = Math.hypot(
      this.ball.pos.x - this.activePlayer.pos.x,
      this.ball.pos.z - this.activePlayer.pos.z
    );
    let passer = null;
    if (this.ballHolder && this.ballHolder.team === 'home') {
      passer = this.ballHolder;
    } else if (distToBall < 8.0) {
      passer = this.activePlayer;
    }
    if (!passer) return false;

    const mv = this._getHumanMoveVector();
    const target = this.ai.findBestPassTarget(
      passer,
      this.players,
      mv.moving ? mv.x : null,
      mv.moving ? mv.z : null
    );
    if (target) {
      this.executePass(passer, target);
      return true;
    }
    return false;
  }

  _handleHumanTackle() {
    if (this.demoMode || this.goalReplay.active) return false;
    const p = this.activePlayer;
    if (p.tackleCooldown > 0 || p.isTackling) return false;
    const dx = this.ball.pos.x - p.pos.x;
    const dz = this.ball.pos.z - p.pos.z;
    const mv = this._getHumanMoveVector();
    if (Math.hypot(dx, dz) < 6.5) {
      this.executeTackle(p, dx, dz);
    } else if (mv.moving) {
      this.executeTackle(p, mv.x, mv.z);
    } else {
      this.executeTackle(p, Math.cos(p.facing), Math.sin(p.facing));
    }
    return true;
  }

  triggerPass() {
    if (this.gameMode === 'penalty') this.exitPenaltyShootout();
    if (this.goalReplay.active) this._finishGoalReplayAndReset();
    const passer =
      this.ballHolder && this.ballHolder.team === 'home'
        ? this.ballHolder
        : this.activePlayer;
    const target = this.ai.findBestPassTarget(passer, this.players, null, null);
    if (!target) return false;
    this.executePass(passer, target);
    return true;
  }

  triggerShot(power = 0.85) {
    if (this.gameMode === 'penalty') this.exitPenaltyShootout();
    if (this.goalReplay.active) this._finishGoalReplayAndReset();
    const shooter =
      this.ballHolder && this.ballHolder.team === 'home'
        ? this.ballHolder
        : this.activePlayer;
    this.executeShot(shooter, power);
    return true;
  }

  triggerTackle() {
    if (this.gameMode === 'penalty') this.exitPenaltyShootout();
    if (this.goalReplay.active) this._finishGoalReplayAndReset();
    const p = this.activePlayer;
    p.tackleCooldown = 0;
    p.tackleTimer = 0;
    const dx = this.ball.pos.x - p.pos.x;
    const dz = this.ball.pos.z - p.pos.z;
    if (Math.hypot(dx, dz) > 0.05) {
      this.executeTackle(p, dx, dz);
    } else {
      this.executeTackle(p, Math.cos(p.facing), Math.sin(p.facing));
    }
    if (
      this.ballHolder &&
      this.ballHolder.team !== p.team &&
      Math.hypot(p.pos.x - this.ballHolder.pos.x, p.pos.z - this.ballHolder.pos.z) < PLAYER_CONFIG.tackleReach + 0.6
    ) {
      const victim = this.ballHolder;
      victim.pickupLockTimer = 0.65;
      this.ballHolder = p;
      p.pickupLockTimer = 0;
      this.ball.lastTouchTeam = p.team;
      this.ball.lastTouchPlayer = p;
    }
    return true;
  }

  movePlayerTowards(p, tx, tz, wantsSprint = false, maxSpeedOverride = null) {
    const dx = tx - p.pos.x;
    const dz = tz - p.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.12) {
      p.desiredDirX = 0;
      p.desiredDirZ = 0;
      p.sprinting = false;
      p.maxSpeedOverride = maxSpeedOverride;
      return;
    }
    p.desiredDirX = dx / dist;
    p.desiredDirZ = dz / dist;
    p.sprinting = Boolean(wantsSprint && p.stamina > 8);
    p.maxSpeedOverride = maxSpeedOverride;
  }

  executePass(passer, target) {
    if (!passer || !target) return;
    const leadX = target.pos.x + target.vel.x * 0.24;
    const leadZ = target.pos.z + target.vel.z * 0.24;
    const dx = leadX - passer.pos.x;
    const dz = leadZ - passer.pos.z;
    const dist = Math.max(1.0, Math.hypot(dx, dz));
    const speed = clamp(12.5 + dist * 0.56, PLAYER_CONFIG.passSpeedMin, PLAYER_CONFIG.passSpeedMax);
    const loft = clamp(0.65 + dist * 0.045, 0.7, 2.4);

    passer.facing = Math.atan2(dz, dx);
    passer.startKick();
    this.ball.pos.set(
      passer.pos.x + (dx / dist) * 0.75,
      BALL_CONFIG.radius + 0.06,
      passer.pos.z + (dz / dist) * 0.75
    );
    this.ball.applyImpulse((dx / dist) * speed, loft, (dz / dist) * speed, passer);
    this.ballHolder = null;
    this.audio.playKick(0.62);

    if (passer.team === 'home' && !this.demoMode && !target.isGK) {
      this.activePlayer = target;
      this._syncPlayerIndicators();
    }

    this._say(`${passer.name} threads a crisp pass toward ${target.name}.`, 'PASS');
  }

  executeShot(shooter, powerNorm = 0.75, steerX = 0, steerZ = 0) {
    if (!shooter) return;
    const attackDir = shooter.team === 'home' ? 1 : -1;
    const oppGoalX = attackDir * PITCH.halfLength;
    const p = clamp(powerNorm, 0.25, 1.0);

    // Choose target inside goal mouth, influenced by human directional input or smart AI corner selection
    let targetZ = 0;
    if (Math.abs(steerZ) > 0.15) {
      targetZ = clamp(steerZ * (PITCH.goalHalfWidth - 0.85), -PITCH.goalHalfWidth + 0.75, PITCH.goalHalfWidth - 0.75);
    } else {
      const oppGk = this.players.find((pl) => pl.team !== shooter.team && pl.isGK);
      const gkZ = oppGk ? oppGk.pos.z : 0;
      const preferredSign = gkZ >= 0 ? -1 : 1;
      targetZ = preferredSign * (1.8 + Math.random() * 1.45);
    }

    const dx = oppGoalX - shooter.pos.x;
    const dz = targetZ - shooter.pos.z;
    const dist = Math.max(1.0, Math.hypot(dx, dz));
    const speed = lerp(PLAYER_CONFIG.shotSpeedMin, PLAYER_CONFIG.shotSpeedMax, p);
    const vy = 2.4 + p * 4.4;

    shooter.facing = Math.atan2(dz, dx);
    shooter.startKick();
    this.ball.pos.set(
      shooter.pos.x + (dx / dist) * 0.85,
      BALL_CONFIG.radius + 0.1,
      shooter.pos.z + (dz / dist) * 0.85
    );
    this.ball.applyImpulse((dx / dist) * speed, vy, (dz / dist) * speed, shooter);
    this.ballHolder = null;
    this.audio.playKick(0.95 + p * 0.2);

    this._say(`Strike by ${shooter.name}! Driven toward the corner!`, 'SHOT', true);
  }

  executeTackle(tackler, dirX, dirZ) {
    if (!tackler || tackler.tackleCooldown > 0 || tackler.isTackling) return;
    tackler.startTackle(dirX, dirZ);
    this.audio.playTackle();
  }

  _onGoalScored(scoringTeam) {
    if (this.gameMode !== 'match' || this.goalReplay.active) return;

    if (scoringTeam === 'home') this.score[0] += 1;
    else this.score[1] += 1;

    let scorer = this.ball.lastTouchPlayer;
    if (!scorer || scorer.team !== scoringTeam) {
      scorer =
        this.players.find((p) => p.team === scoringTeam && p.num === 9) ||
        this.players.find((p) => p.team === scoringTeam && !p.isGK);
    }
    const scorerName = scorer ? `#${scorer.num} ${scorer.name}` : TEAMS[scoringTeam].shortName;

    this.goalReplay = {
      active: true,
      scoringTeam,
      scorer,
      scorerName,
      goalX: scoringTeam === 'home' ? PITCH.halfLength : -PITCH.halfLength,
      goalZ: clamp(this.ball.pos.z, -3.5, 3.5),
      startedAtMs: performance.now(),
      durationMs: Math.round(MATCH_CONFIG.goalResetDelaySec * 1000),
    };

    this.ballHolder = null;
    this.shotCharging = false;
    this.shotCharge = 0;

    // Trigger celebration on scoring team players
    for (const p of this.players) {
      if (p.team === scoringTeam) {
        p.celebrateTimer = 2.8;
      }
    }

    // Net ripple on the conceded goal, stadium scoreboard & ribbon flash, crowd bounce, audio
    const concededSide = scoringTeam === 'home' ? 'away' : 'home';
    this.stadium.triggerNetRipple(concededSide);
    this.stadium.triggerGoalCelebration(
      scoringTeam,
      scorer ? scorer.name : TEAMS[scoringTeam].shortName,
      TEAMS[scoringTeam].primaryHex,
      TEAMS[scoringTeam].accentHex,
      this.score
    );
    this.hud.showGoalBanner(scoringTeam, scorerName, true);
    this.audio.playWhistle(0.42);
    this.audio.playCrowdRoar();

    this._say(
      `GOAL!! ${scorerName} fires it home for ${TEAMS[scoringTeam].displayName}! (${this.score[0]} - ${this.score[1]})`,
      'GOAL',
      true
    );
  }

  _finishGoalReplayAndReset() {
    this.goalReplay.active = false;
    this.hud.hideGoalBanner();
    this.stadium.stopGoalCelebration(TEAMS.home, TEAMS.away, this.score);
    this._resetKickoffPositions();
    this.audio.playWhistle(0.28);
    this._say(
      `Play resumes at center circle. ${TEAMS.home.shortName} ${this.score[0]} - ${this.score[1]} ${TEAMS.away.shortName}.`,
      'KICKOFF',
      true
    );
  }

  triggerGoalTest(scoringTeam = 'home') {
    const team = scoringTeam === 'away' ? 'away' : 'home';
    if (this.gameMode === 'penalty') {
      this.exitPenaltyShootout();
    }
    if (this.goalReplay.active) {
      this._finishGoalReplayAndReset();
    }

    const attackDir = team === 'home' ? 1 : -1;
    const goalX = attackDir * PITCH.halfLength;
    const striker =
      this.players.find((p) => p.team === team && p.num === 9) ||
      this.players.find((p) => p.team === team && !p.isGK);
    const oppGk = this.players.find((p) => p.team !== team && p.isGK);

    if (oppGk) {
      oppGk.pos.set(goalX - attackDir * 2.0, 0, 3.6);
      oppGk.vel.set(0, 0, 0);
      oppGk.syncTransform(0, this.elapsed);
    }
    if (striker) {
      striker.pos.set(goalX - attackDir * 3.4, 0, -0.4);
      striker.facing = attackDir > 0 ? 0 : Math.PI;
      striker.startKick();
      striker.syncTransform(0, this.elapsed);
    }

    // Launch ball straight across goal line via real ball physics
    this.ballHolder = null;
    this.ball.inGoal = false;
    this.ball.pos.set(goalX - attackDir * 0.45, 0.95, 0.0);
    this.ball.applyImpulse(attackDir * 24.0, 1.2, 0.3, striker);
    this.ball.update(0.05, {
      onPostHit: (s) => this.audio.playCrossbarClang(s),
      onGoalScored: (side) => this._onGoalScored(side),
    });

    // Guarantee goal callback fired even on edge step
    if (!this.goalReplay.active) {
      this.ball.inGoal = true;
      this._onGoalScored(team);
    }

    this.hud.update({
      score: this.score,
      clockSec: this.clockSec,
      activePlayer: this.activePlayer,
      shotCharge: this.shotCharge,
      players: this.players,
      ball: this.ball,
    });

    return {
      score: [...this.score],
      goalReplayActive: this.goalReplay.active,
      scoringTeam: team,
    };
  }

  // --- Penalty Shootout Quick Mode ---
  startPenaltyShootout() {
    this.goalReplay.active = false;
    this.hud.hideGoalBanner();
    this.stadium.stopGoalCelebration(TEAMS.home, TEAMS.away, this.score);

    this.gameMode = 'penalty';
    this.penalty = this._createInitialPenaltyState();
    this.penalty.active = true;

    this.hud.setPenaltyMode(true);
    this._setupPenaltyKick();
    this.audio.playWhistle(0.38);
    this._say(
      `Penalty Shootout! ${TEAMS.home.displayName} vs ${TEAMS.away.displayName} from 12 yards!`,
      'PENALTIES',
      true
    );
    return this.getPenaltyState();
  }

  exitPenaltyShootout() {
    if (this.gameMode !== 'penalty') return;
    this.gameMode = 'match';
    this.penalty.active = false;
    this.penaltyReticle.visible = false;
    this.hud.setPenaltyMode(false);
    this.hud.setDemoState(this.demoMode);
    this.stadium.stopGoalCelebration(TEAMS.home, TEAMS.away, this.score);
    this._resetKickoffPositions();
    this.audio.playWhistle(0.32);
    this._say(
      `Back to Full Match! ${TEAMS.home.displayName} vs ${TEAMS.away.displayName}.`,
      'LIVE',
      true
    );
  }

  _setupPenaltyKick() {
    const pen = this.penalty;
    const spotX = PITCH.halfLength - PITCH.penaltySpotDist; // 32.2
    const kickerTeam = pen.turn;
    const keeperTeam = pen.turn === 'home' ? 'away' : 'home';

    const kicker =
      this.players.find((p) => p.team === kickerTeam && p.num === 9) ||
      this.players.find((p) => p.team === kickerTeam && !p.isGK);
    const keeper = this.players.find((p) => p.team === keeperTeam && p.isGK);

    pen.kicker = kicker;
    pen.keeper = keeper;
    pen.phase = 'aim';
    pen.phaseTimer = 0;
    pen.aimZ = 0;
    pen.aimY = 1.35;
    pen.power = 0;
    pen.charging = false;
    pen.gkDived = false;
    pen.shotEvaluated = false;

    // Position all spectators neatly at midfield circle
    let specIdx = 0;
    for (const p of this.players) {
      p.vel.set(0, 0, 0);
      p.kickTimer = 0;
      p.diveTimer = 0;
      p.tackleTimer = 0;
      p.celebrateTimer = 0;
      if (p.id === kicker.id) {
        p.pos.set(spotX - 3.8, 0, -0.55);
        p.facing = 0;
      } else if (p.id === keeper.id) {
        p.pos.set(PITCH.halfLength - 0.55, 0, 0);
        p.facing = Math.PI;
      } else {
        const angle = (specIdx / 12) * Math.PI * 2;
        p.pos.set(-4 + Math.cos(angle) * 5.2, 0, Math.sin(angle) * 7.0);
        p.facing = 0;
        specIdx += 1;
      }
      p.syncTransform(0, this.elapsed);
    }

    this.ballHolder = null;
    this.ball.reset(spotX, 0);
    this.penaltyReticle.visible = pen.turn === 'home' && !pen.finished;
    this.penaltyReticle.position.set(PITCH.halfLength - 0.15, pen.aimY, pen.aimZ);

    pen.statusText =
      pen.turn === 'home'
        ? `${TEAMS.home.shortName} kick: Aim with WASD/Arrows, hold & release Space or click SHOOT!`
        : `${TEAMS.away.shortName} stepping up! Press A/D or Left/Right to dive your goalkeeper!`;

    this._syncPlayerIndicators();
    this.hud.updatePenaltyHud(pen);
  }

  shootPenalty(aimZ = null, aimY = null, powerNorm = 0.76) {
    if (this.gameMode !== 'penalty' || this.penalty.finished || this.penalty.phase !== 'aim') return false;
    const pen = this.penalty;
    pen.targetZ = clamp(
      aimZ !== null ? aimZ : pen.aimZ,
      -PITCH.goalHalfWidth + 0.45,
      PITCH.goalHalfWidth - 0.45
    );
    pen.targetY = clamp(aimY !== null ? aimY : pen.aimY, 0.42, PITCH.goalHeight - 0.3);
    pen.power = clamp(powerNorm, 0.32, 1.0);
    pen.charging = false;
    pen.phase = 'runup';
    pen.phaseTimer = 0;
    pen.statusText = `${pen.kicker.name} runs up to strike!`;
    this.hud.updatePenaltyHud(pen);
    return true;
  }

  _updatePenaltyMode(dt) {
    const pen = this.penalty;
    const spotX = PITCH.halfLength - PITCH.penaltySpotDist;

    // Update penalty camera right behind the penalty spot looking down goal
    this._tmpCamPos.set(spotX - 8.8, 3.15, pen.aimZ * 0.18);
    this._tmpCamTarget.set(PITCH.halfLength + 1.5, 1.45, pen.aimZ * 0.35);
    this.camera.position.lerp(this._tmpCamPos, Math.min(1, dt * 6.0));
    this.cameraTarget.lerp(this._tmpCamTarget, Math.min(1, dt * 7.5));
    this.camera.lookAt(this.cameraTarget);

    if (pen.finished) {
      this.ball.update(dt, {});
      for (const p of this.players) {
        p.updateTimers(dt);
        p.syncTransform(dt, this.elapsed);
      }
      return;
    }

    pen.phaseTimer += dt;

    if (pen.phase === 'aim') {
      if (pen.turn === 'home') {
        const mv = this._getHumanMoveVector();
        // A/D or Left/Right moves aim horizontally along goal Z (note: camera looks +X, so left = -Z, right = +Z)
        pen.aimZ = clamp(pen.aimZ + mv.x * 5.2 * dt, -PITCH.goalHalfWidth + 0.5, PITCH.goalHalfWidth - 0.5);
        pen.aimY = clamp(pen.aimY - mv.z * 3.1 * dt, 0.45, PITCH.goalHeight - 0.35);

        if (pen.charging) {
          pen.power += pen.powerDir * 1.15 * dt;
          if (pen.power >= 1.0) {
            pen.power = 1.0;
            pen.powerDir = -1;
          } else if (pen.power <= 0.25) {
            pen.power = 0.25;
            pen.powerDir = 1;
          }
        }

        // Demo mode auto-shoots cleanly after 1.1s
        if (this.demoMode && pen.phaseTimer > 1.1) {
          const autoZ = (Math.random() > 0.5 ? 1 : -1) * (2.2 + Math.random() * 1.3);
          const autoY = 0.7 + Math.random() * 1.55;
          this.shootPenalty(autoZ, autoY, 0.72 + Math.random() * 0.15);
        }
      } else {
        // Away AI kick after brief buildup
        if (pen.phaseTimer > 1.1) {
          const aiZ = (Math.random() > 0.5 ? 1 : -1) * (1.7 + Math.random() * 1.8);
          const aiY = 0.65 + Math.random() * 1.65;
          this.shootPenalty(aiZ, aiY, 0.72 + Math.random() * 0.18);
        }
      }

      this.penaltyReticle.visible = pen.turn === 'home';
      this.penaltyReticle.position.set(PITCH.halfLength - 0.15, pen.aimY, pen.aimZ);
      const pulse = 1 + Math.sin(this.elapsed * 7) * 0.08;
      this.penaltyReticle.scale.set(pulse, pulse, 1);
    } else if (pen.phase === 'runup') {
      this.penaltyReticle.visible = false;
      const kicker = pen.kicker;
      const runProgress = Math.min(1, pen.phaseTimer / 0.42);
      kicker.pos.x = lerp(spotX - 3.8, spotX - 0.75, runProgress);
      kicker.pos.z = lerp(-0.55, -0.05, runProgress);
      kicker.vel.set(7.5, 0, 1.0);
      kicker.facing = 0;

      // Keeper commits to dive right before impact
      if (!pen.gkDived && runProgress > 0.78) {
        pen.gkDived = true;
        let diveZ = 0;
        if (pen.turn === 'away' && !this.demoMode) {
          const mv = this._getHumanMoveVector();
          if (Math.abs(mv.x) > 0.1) {
            diveZ = Math.sign(mv.x) * 2.8;
          } else {
            diveZ = (Math.random() > 0.5 ? 1 : -1) * (1.8 + Math.random() * 1.4);
          }
        } else {
          // AI keeper guesses left or right (~40% correct corner)
          const guessesCorrect = Math.random() < 0.38;
          const sign = guessesCorrect
            ? Math.sign(pen.targetZ || 1)
            : -Math.sign(pen.targetZ || 1);
          diveZ = sign * (1.9 + Math.random() * 1.4);
        }
        pen.gkDiveZ = diveZ;
        pen.keeper.startDive(diveZ);
        pen.keeper.vel.set(0, 0, diveZ * 2.3);
      }

      if (runProgress >= 1) {
        kicker.vel.set(0, 0, 0);
        kicker.startKick();
        // Launch penalty ball toward target!
        const dx = PITCH.halfLength - spotX;
        const speed = lerp(22.0, 34.5, pen.power);
        const flightTime = dx / speed;
        const vz = pen.targetZ / flightTime;
        // Over-powered kick slightly lofts higher
        const loftBoost = pen.power > 0.94 ? 0.55 : 0;
        const vy = (pen.targetY - BALL_CONFIG.radius + 0.5 * BALL_CONFIG.gravity * flightTime * flightTime) / flightTime + loftBoost;

        this.ball.applyImpulse(speed, vy, vz, kicker);
        this.audio.playKick(1.0);
        pen.phase = 'flight';
        pen.phaseTimer = 0;
      }
    } else if (pen.phase === 'flight') {
      // Keeper slides laterally along goal line during dive
      const keeper = pen.keeper;
      keeper.pos.z = clamp(keeper.pos.z + keeper.vel.z * dt, -PITCH.goalHalfWidth + 0.5, PITCH.goalHalfWidth - 0.5);
      keeper.vel.multiplyScalar(Math.exp(-3.2 * dt));

      // Check keeper save before ball crosses goal line
      if (!pen.shotEvaluated) {
        const distToGk = Math.hypot(
          this.ball.pos.x - keeper.pos.x,
          this.ball.pos.z - keeper.pos.z
        );
        if (distToGk < 1.35 && this.ball.pos.y < 2.45 && this.ball.pos.x <= PITCH.halfLength) {
          pen.shotEvaluated = true;
          this.ball.vel.x = -Math.abs(this.ball.vel.x) * 0.35;
          this.ball.vel.y = 3.2;
          this.ball.vel.z += (Math.random() - 0.5) * 4.0;
          this.audio.playKick(0.8);
          this._recordPenaltyOutcome(false, `SAVED! Brilliant dive by ${keeper.name}!`);
        }
      }

      this.ball.update(dt, {
        onPostHit: (s) => this.audio.playCrossbarClang(s),
        onGoalScored: () => {
          if (!pen.shotEvaluated) {
            pen.shotEvaluated = true;
            this.stadium.triggerNetRipple('away');
            this.audio.playCrowdRoar();
            this._recordPenaltyOutcome(true, `GOAL! ${pen.kicker.name} buries the penalty!`);
          }
        },
      });

      if (!pen.shotEvaluated && pen.phaseTimer > 1.35) {
        pen.shotEvaluated = true;
        this._recordPenaltyOutcome(false, `MISSED! Off target from ${pen.kicker.name}!`);
      }
    } else if (pen.phase === 'result') {
      this.ball.update(dt, {});
      if (pen.phaseTimer > 1.55) {
        this._advancePenaltyTurn();
      }
    }

    for (const p of this.players) {
      p.updateTimers(dt);
      p.syncTransform(dt, this.elapsed);
    }

    this.hud.updatePenaltyHud(pen);
  }

  _recordPenaltyOutcome(scored, msg) {
    const pen = this.penalty;
    if (pen.turn === 'home') {
      pen.homeKicks.push(scored ? 'goal' : 'miss');
      if (scored) pen.homeGoals += 1;
    } else {
      pen.awayKicks.push(scored ? 'goal' : 'miss');
      if (scored) pen.awayGoals += 1;
    }

    if (scored && pen.kicker) {
      pen.kicker.celebrateTimer = 1.6;
      const club = TEAMS[pen.turn];
      this.stadium.triggerGoalCelebration(
        pen.turn,
        pen.kicker.name,
        club.primaryHex,
        club.accentHex,
        [pen.homeGoals, pen.awayGoals]
      );
    }

    pen.phase = 'result';
    pen.phaseTimer = 0;
    pen.statusText = msg;
    this._say(msg, scored ? 'GOAL' : 'SAVE', true);
    this.hud.updatePenaltyHud(pen);
  }

  _advancePenaltyTurn() {
    const pen = this.penalty;
    this.stadium.stopGoalCelebration(TEAMS.home, TEAMS.away, this.score);

    const hTaken = pen.homeKicks.length;
    const aTaken = pen.awayKicks.length;
    const hRem = Math.max(0, pen.maxRounds - hTaken);
    const aRem = Math.max(0, pen.maxRounds - aTaken);

    // Check decisive shootout result (regulation 5 kicks or sudden death)
    if (hTaken <= pen.maxRounds && aTaken <= pen.maxRounds) {
      if (pen.homeGoals > pen.awayGoals + aRem) {
        pen.finished = true;
        pen.winner = 'home';
      } else if (pen.awayGoals > pen.homeGoals + hRem) {
        pen.finished = true;
        pen.winner = 'away';
      } else if (hTaken === pen.maxRounds && aTaken === pen.maxRounds && pen.homeGoals !== pen.awayGoals) {
        pen.finished = true;
        pen.winner = pen.homeGoals > pen.awayGoals ? 'home' : 'away';
      }
    } else if (hTaken === aTaken && pen.homeGoals !== pen.awayGoals) {
      pen.finished = true;
      pen.winner = pen.homeGoals > pen.awayGoals ? 'home' : 'away';
    }

    if (pen.finished) {
      const winClub = TEAMS[pen.winner];
      pen.statusText = `${winClub.displayName} WIN THE SHOOTOUT (${pen.homeGoals} - ${pen.awayGoals})!`;
      this.audio.playWhistle(0.55);
      this.audio.playCrowdRoar();
      this._say(pen.statusText, 'GOAL', true);
      this.hud.updatePenaltyHud(pen);
      return;
    }

    if (pen.turn === 'home') {
      pen.turn = 'away';
    } else {
      pen.turn = 'home';
      pen.round += 1;
    }
    this._setupPenaltyKick();
  }

  // --- Full Match Physics & Gameplay Update ---
  _updateMatch(dt, rawDt) {
    // Handle active 2.6-second goal slow-mo replay & timely kickoff reset
    if (this.goalReplay.active) {
      const elapsedReplayMs = performance.now() - this.goalReplay.startedAtMs;
      const slowDt = dt * 0.26;
      this.ball.update(slowDt, {});
      for (const p of this.players) {
        p.updateTimers(slowDt);
        p.vel.multiplyScalar(Math.exp(-3.0 * slowDt));
        p.pos.x += p.vel.x * slowDt;
        p.pos.z += p.vel.z * slowDt;
        p.syncTransform(slowDt, this.elapsed);
      }

      this._updateReplayCamera(rawDt, elapsedReplayMs / this.goalReplay.durationMs);

      if (elapsedReplayMs >= this.goalReplay.durationMs) {
        this._finishGoalReplayAndReset();
      }
      return;
    }

    // Advance match clock
    this.clockSec += dt;
    if (this.kickoffFreezeTimer > 0) {
      this.kickoffFreezeTimer = Math.max(0, this.kickoffFreezeTimer - dt);
    }

    // Reset per-frame movement intents
    for (const p of this.players) {
      p.desiredDirX = 0;
      p.desiredDirZ = 0;
      p.sprinting = false;
      p.maxSpeedOverride = null;
    }

    // Human controls for active player when Demo Mode is off
    if (!this.demoMode && this.kickoffFreezeTimer <= 0) {
      const p = this.activePlayer;
      if (!p.isTackling && p.diveTimer <= 0) {
        const mv = this._getHumanMoveVector();
        if (mv.moving) {
          p.desiredDirX = mv.x;
          p.desiredDirZ = mv.z;
          p.sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && p.stamina > 8;
        }
      }

      if (this.shotCharging) {
        const distToBall = Math.hypot(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
        if ((this.ballHolder && this.ballHolder.team === 'home') || distToBall < 8.0) {
          this.shotCharge = Math.min(1.0, this.shotCharge + dt * 1.15);
        } else {
          this.shotCharging = false;
          this.shotCharge = 0;
        }
      }

      // Highlight best pass target when human holds ball
      if (this.ballHolder && this.ballHolder.id === p.id) {
        const mv = this._getHumanMoveVector();
        this.passTarget = this.ai.findBestPassTarget(
          p,
          this.players,
          mv.moving ? mv.x : null,
          mv.moving ? mv.z : null
        );
      } else {
        this.passTarget = null;
      }
    } else {
      this.passTarget = null;
      this.shotCharging = false;
      this.shotCharge = 0;
    }

    // AI decisions for all non-human players (or all 14 players in Demo Mode)
    if (this.kickoffFreezeTimer <= 0) {
      this.ai.update(dt, {
        players: this.players,
        ball: this.ball,
        ballHolder: this.ballHolder,
        activePlayer: this.activePlayer,
        demoMode: this.demoMode,
        formationProfile: this.currentFormation,
        actions: {
          movePlayerTowards: (p, tx, tz, sprint, speedOverride) =>
            this.movePlayerTowards(p, tx, tz, sprint, speedOverride),
          executePass: (passer, target) => this.executePass(passer, target),
          executeShot: (shooter, power) => this.executeShot(shooter, power),
          executeTackle: (tackler, dx, dz) => this.executeTackle(tackler, dx, dz),
        },
      });
    }

    // Integrate player physics, stamina, tackles & pitch bounds
    for (const p of this.players) {
      p.updateTimers(dt);

      if (p.isTackling) {
        const decay = 0.55 + 0.45 * (p.tackleTimer / PLAYER_CONFIG.tackleDuration);
        p.vel.x = p.tackleDir.x * PLAYER_CONFIG.tackleSpeed * decay;
        p.vel.z = p.tackleDir.z * PLAYER_CONFIG.tackleSpeed * decay;
      } else if (p.diveTimer > 0 && p.isGK) {
        p.vel.x *= Math.exp(-5.0 * dt);
        p.vel.z *= Math.exp(-2.8 * dt);
      } else {
        const baseSpeed = p.maxSpeedOverride
          ? p.maxSpeedOverride
          : p.sprinting
            ? PLAYER_CONFIG.sprintSpeed
            : PLAYER_CONFIG.walkSpeed;
        // Slight speed reduction while dribbling ball
        const dribbleFactor = this.ballHolder && this.ballHolder.id === p.id ? 0.95 : 1.0;
        const targetVx = p.desiredDirX * baseSpeed * dribbleFactor;
        const targetVz = p.desiredDirZ * baseSpeed * dribbleFactor;
        const blend = 1 - Math.exp(-PLAYER_CONFIG.acceleration * 0.28 * dt);
        p.vel.x = lerp(p.vel.x, targetVx, blend);
        p.vel.z = lerp(p.vel.z, targetVz, blend);

        if (p.sprinting && Math.hypot(p.desiredDirX, p.desiredDirZ) > 0.1) {
          p.stamina = Math.max(0, p.stamina - PLAYER_CONFIG.staminaDrain * dt);
        } else {
          p.stamina = Math.min(100, p.stamina + PLAYER_CONFIG.staminaRegen * dt);
        }
      }

      p.pos.x += p.vel.x * dt;
      p.pos.z += p.vel.z * dt;

      // Clamp players inside pitch apron
      p.pos.x = clamp(p.pos.x, -PITCH.halfLength + 0.45, PITCH.halfLength - 0.45);
      p.pos.z = clamp(p.pos.z, -PITCH.halfWidth + 0.45, PITCH.halfWidth - 0.45);

      const speed = Math.hypot(p.vel.x, p.vel.z);
      if (speed > 0.35 && !p.isTackling && p.diveTimer <= 0) {
        const targetFacing = Math.atan2(p.vel.z, p.vel.x);
        let diff = targetFacing - p.facing;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        p.facing += diff * Math.min(1, PLAYER_CONFIG.turnSpeed * dt);
      }
    }

    // Soft player-player collision separation
    const minSep = PLAYER_CONFIG.radius * 2.05;
    for (let i = 0; i < this.players.length; i++) {
      for (let j = i + 1; j < this.players.length; j++) {
        const a = this.players[i];
        const b = this.players[j];
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < minSep && dist > 0.001) {
          const push = (minSep - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          a.pos.x -= nx * push;
          a.pos.z -= nz * push;
          b.pos.x += nx * push;
          b.pos.z += nz * push;
        }
      }
    }

    // Resolve tackles against opponent ball holder
    if (this.ballHolder) {
      for (const p of this.players) {
        if (p.team === this.ballHolder.team || !p.isTackling) continue;
        const d = Math.hypot(p.pos.x - this.ballHolder.pos.x, p.pos.z - this.ballHolder.pos.z);
        if (d < PLAYER_CONFIG.tackleReach) {
          const victim = this.ballHolder;
          victim.pickupLockTimer = 0.65;
          this.ballHolder = p;
          p.pickupLockTimer = 0;
          this.ball.lastTouchTeam = p.team;
          this.ball.lastTouchPlayer = p;
          this.audio.playKick(0.55);
          if (p.team === 'home' && !this.demoMode && !p.isGK) {
            this.activePlayer = p;
          }
          this._say(`Clean tackle by ${p.name} to win possession off ${victim.name}!`, 'TACKLE', true);
          break;
        }
      }
    }

    // Ball possession & free-ball physics
    if (this.ballHolder) {
      const h = this.ballHolder;
      const offsetX = Math.cos(h.facing) * PLAYER_CONFIG.dribbleOffset;
      const offsetZ = Math.sin(h.facing) * PLAYER_CONFIG.dribbleOffset;
      this.ball.pos.set(h.pos.x + offsetX, BALL_CONFIG.radius, h.pos.z + offsetZ);
      this.ball.vel.set(h.vel.x, 0, h.vel.z);
      this.ball.lastTouchTeam = h.team;
      this.ball.lastTouchPlayer = h;
      this.ball.syncVisuals(dt);
    } else {
      // Check GK save or player pickup before / after integrating ball
      this.ball.update(dt, {
        onPostHit: (strength) => {
          this.audio.playCrossbarClang(strength);
          this._say('OFF THE WOODWORK! That rattled the frame of the goal!', 'POST', true);
        },
        onGoalScored: (scoringTeam) => this._onGoalScored(scoringTeam),
      });

      if (!this.goalReplay.active && !this.ball.inGoal) {
        this._checkBallInterceptionAndPickup();
      }
    }

    // Auto-switch human active player if a teammate wins possession
    if (!this.demoMode && this.ballHolder && this.ballHolder.team === 'home' && !this.ballHolder.isGK) {
      this.activePlayer = this.ballHolder;
    }

    for (const p of this.players) {
      p.syncTransform(dt, this.elapsed);
    }
    this._syncPlayerIndicators();
    this._updateBroadcastCamera(dt);
  }

  _checkBallInterceptionAndPickup() {
    const ballSpeed = this.ball.vel.length();

    // First check GK diving saves on fast incoming shots
    for (const gk of this.players) {
      if (!gk.isGK || gk.pickupLockTimer > 0) continue;
      const reach = gk.diveTimer > 0 ? 1.85 : 1.35;
      const dist = Math.hypot(this.ball.pos.x - gk.pos.x, this.ball.pos.z - gk.pos.z);
      if (dist < reach && this.ball.pos.y < 2.55) {
        if (ballSpeed > 13.5 && this.ball.lastTouchTeam !== gk.team) {
          // Dramatic parry / save!
          const clearDir = gk.team === 'home' ? 1 : -1;
          this.ball.applyImpulse(
            clearDir * (9.5 + Math.random() * 4.0),
            3.8,
            (Math.random() - 0.5) * 10.0,
            gk
          );
          gk.pickupLockTimer = 0.45;
          this.audio.playKick(0.85);
          this.audio.playCrowdRoar();
          this._say(`Superb save by ${gk.name} to keep it out!`, 'SAVE', true);
          return;
        } else {
          this.ballHolder = gk;
          this.ball.lastTouchTeam = gk.team;
          this.ball.lastTouchPlayer = gk;
          return;
        }
      }
    }

    // Outfield player pickup
    if (this.ball.pos.y > 1.55) return;
    let closest = null;
    let closestDist = PLAYER_CONFIG.dribbleReach;

    for (const p of this.players) {
      if (p.isGK || p.pickupLockTimer > 0) continue;
      const d = Math.hypot(this.ball.pos.x - p.pos.x, this.ball.pos.z - p.pos.z);
      if (d < closestDist) {
        closestDist = d;
        closest = p;
      }
    }

    if (closest) {
      this.ballHolder = closest;
      this.ball.lastTouchTeam = closest.team;
      this.ball.lastTouchPlayer = closest;
      if (closest.team === 'home' && !this.demoMode) {
        this.activePlayer = closest;
      }
    }
  }

  _updateBroadcastCamera(dt) {
    const focusX = clamp(this.ball.pos.x * 0.62, -23, 23);
    const focusZ = clamp(this.ball.pos.z * 0.44, -10, 10);

    this._tmpCamPos.set(focusX, 26.5, focusZ + 40.5);
    this._tmpCamTarget.set(focusX * 1.06, 0.85, focusZ * 0.85);

    const smooth = 1 - Math.exp(-4.8 * dt);
    this.camera.position.lerp(this._tmpCamPos, smooth);
    this.cameraTarget.lerp(this._tmpCamTarget, smooth);
    this.camera.lookAt(this.cameraTarget);
  }

  _updateReplayCamera(rawDt, progress) {
    // Dramatic low behind-goal / near-post slow-motion celebration sweep
    const t = clamp(progress, 0, 1);
    const side = this.goalReplay.scoringTeam === 'home' ? 1 : -1;
    const gx = side * PITCH.halfLength;
    const orbitAngle = (t - 0.35) * 0.72;

    const camX = gx + side * (5.2 - t * 1.4);
    const camY = 3.2 + Math.sin(t * Math.PI) * 1.6;
    const camZ = this.goalReplay.goalZ + Math.sin(orbitAngle) * 7.8 + 4.4;

    if (this.goalReplay.scorer) {
      this._tmpCamTarget.set(
        lerp(this.ball.pos.x, this.goalReplay.scorer.pos.x, 0.45),
        1.35,
        lerp(this.ball.pos.z, this.goalReplay.scorer.pos.z, 0.45)
      );
    } else {
      this._tmpCamTarget.set(this.ball.pos.x, 1.2, this.ball.pos.z);
    }

    const smooth = 1 - Math.exp(-6.5 * Math.min(rawDt, 0.1));
    this._tmpCamPos.set(camX, camY, camZ);
    this.camera.position.lerp(this._tmpCamPos, smooth);
    this.cameraTarget.lerp(this._tmpCamTarget, smooth);
    this.camera.lookAt(this.cameraTarget);
  }

  _renderFrame(dt, rawDt) {
    this.elapsed += dt;
    this.frameCount += 1;

    if (this.gameMode === 'penalty') {
      this._updatePenaltyMode(dt);
    } else {
      this._updateMatch(dt, rawDt);
    }

    this.stadium.update(rawDt, this.elapsed);

    this.hud.update({
      score: this.score,
      clockSec: this.clockSec,
      activePlayer: this.activePlayer,
      shotCharge: this.shotCharge,
      players: this.players,
      ball: this.ball,
    });

    this.renderer.render(this.scene, this.camera);
  }

  _loop(now) {
    const rawDt = Math.max(0.001, (now - this._lastTime) / 1000);
    this._lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    this._fpsAccum += rawDt;
    this._fpsFrames += 1;
    if (this._fpsAccum >= 0.5) {
      this.fps = Math.round(this._fpsFrames / this._fpsAccum);
      this._fpsAccum = 0;
      this._fpsFrames = 0;
    }

    this._renderFrame(dt, rawDt);
    requestAnimationFrame((t) => this._loop(t));
  }

  getPenaltyState() {
    const p = this.penalty;
    return {
      active: this.gameMode === 'penalty' && p.active,
      round: p.round,
      maxRounds: p.maxRounds,
      turn: p.turn,
      homeGoals: p.homeGoals,
      awayGoals: p.awayGoals,
      homeKicks: [...p.homeKicks],
      awayKicks: [...p.awayKicks],
      phase: p.phase,
      aimZ: Number(p.aimZ.toFixed(2)),
      aimY: Number(p.aimY.toFixed(2)),
      power: Number(p.power.toFixed(2)),
      finished: p.finished,
      winner: p.winner,
      statusText: p.statusText,
    };
  }

  _serializePlayer(p) {
    return {
      id: p.id,
      num: p.num,
      name: p.name,
      team: p.team,
      role: p.role,
      isGK: p.isGK,
      x: Number(p.pos.x.toFixed(3)),
      y: Number(p.pos.y.toFixed(3)),
      z: Number(p.pos.z.toFixed(3)),
      vx: Number(p.vel.x.toFixed(3)),
      vz: Number(p.vel.z.toFixed(3)),
      facing: Number(p.facing.toFixed(3)),
      stamina: Number(p.stamina.toFixed(1)),
      isTackling: p.isTackling,
    };
  }

  getState() {
    let nanCount = 0;
    const checkNum = (v) => {
      if (!Number.isFinite(v)) nanCount += 1;
    };
    checkNum(this.clockSec);
    checkNum(this.ball.pos.x);
    checkNum(this.ball.pos.y);
    checkNum(this.ball.pos.z);
    checkNum(this.ball.vel.x);
    checkNum(this.ball.vel.y);
    checkNum(this.ball.vel.z);

    const gkPositions = [];
    const allPlayerPositions = [];
    let outfieldCount = 0;

    for (const p of this.players) {
      checkNum(p.pos.x);
      checkNum(p.pos.y);
      checkNum(p.pos.z);
      checkNum(p.vel.x);
      checkNum(p.vel.z);
      const px = Number(p.pos.x.toFixed(3));
      const py = Number(p.pos.y.toFixed(3));
      const pz = Number(p.pos.z.toFixed(3));
      allPlayerPositions.push({
        id: p.id,
        team: p.team,
        role: p.role,
        x: px,
        y: py,
        z: pz,
      });
      if (p.isGK) {
        gkPositions.push({ x: px, y: py, z: pz });
      } else {
        outfieldCount += 1;
      }
    }

    const ballState = {
      x: Number(this.ball.pos.x.toFixed(3)),
      y: Number(this.ball.pos.y.toFixed(3)),
      z: Number(this.ball.pos.z.toFixed(3)),
      vx: Number(this.ball.vel.x.toFixed(3)),
      vy: Number(this.ball.vel.y.toFixed(3)),
      vz: Number(this.ball.vel.z.toFixed(3)),
      inGoal: this.ball.inGoal,
    };
    const playersList = this.players.map((p) => this._serializePlayer(p));
    const active = this._serializePlayer(this.activePlayer);
    const activePlayerPos = {
      x: active.x,
      y: active.y,
      z: active.z,
    };
    const stadiumParts = {
      pitch: Boolean(this.stadium.parts.pitch),
      goals: this.stadium.parts.goals,
      stands: this.stadium.parts.stands,
      floodlights: this.stadium.parts.floodlights,
    };
    const camPos = {
      x: Number(this.camera.position.x.toFixed(2)),
      y: Number(this.camera.position.y.toFixed(2)),
      z: Number(this.camera.position.z.toFixed(2)),
    };

    return {
      ready: true,
      score: [this.score[0], this.score[1]],
      clockSec: Number(this.clockSec.toFixed(2)),
      ball: ballState,
      activePlayerId: this.activePlayer.id,
      activePlayerPos,
      playersCount: this.players.length,
      outfieldCount,
      gkPositions,
      allPlayerPositions,
      stadiumParts,
      demoMode: this.demoMode,
      tackling: Boolean(this.activePlayer && this.activePlayer.isTackling),
      fps: this.fps,
      nanCount,
      // Additional metadata for UI / extended features
      mode: this.gameMode,
      muted: this.audio.muted,
      homeScore: this.score[0],
      awayScore: this.score[1],
      clock: this.hud.formatClock(this.clockSec),
      formation: this.currentFormationName,
      clubs: {
        home: {
          clubId: TEAMS.home.clubId,
          name: TEAMS.home.displayName,
          shortName: TEAMS.home.shortName,
          primaryHex: TEAMS.home.primaryHex,
          accentHex: TEAMS.home.accentHex,
        },
        away: {
          clubId: TEAMS.away.clubId,
          name: TEAMS.away.displayName,
          shortName: TEAMS.away.shortName,
          primaryHex: TEAMS.away.primaryHex,
          accentHex: TEAMS.away.accentHex,
        },
      },
      goalReplayActive: this.goalReplay.active,
      ballPos: { x: ballState.x, y: ballState.y, z: ballState.z },
      ballVel: { x: ballState.vx, y: ballState.vy, z: ballState.vz },
      ballHolderId: this.ballHolder ? this.ballHolder.id : null,
      activePlayer: active,
      playerCount: playersList.length,
      players: playersList,
      stadium: stadiumParts,
      camera: { ...camPos, mode: this.gameMode === 'penalty' ? 'penalty' : this.goalReplay.active ? 'replay' : 'broadcast' },
      cameraPos: camPos,
      frameCount: this.frameCount,
      commentary: this.hud.lastCommentary,
      penalty: this.getPenaltyState(),
    };
  }

  _exposeDebugApi() {
    const game = this;
    window.__FIFA_DEBUG__ = {
      ready: true,
      get score() {
        return [game.score[0], game.score[1]];
      },
      get clockSec() {
        return game.clockSec;
      },
      get demoMode() {
        return game.demoMode;
      },
      get mode() {
        return game.gameMode;
      },
      get formation() {
        return game.currentFormationName;
      },
      get clubs() {
        return { home: { ...TEAMS.home }, away: { ...TEAMS.away } };
      },
      get frameCount() {
        return game.frameCount;
      },
      get stadium() {
        return { ...game.stadium.parts };
      },
      get ball() {
        return {
          x: game.ball.pos.x,
          y: game.ball.pos.y,
          z: game.ball.pos.z,
          vx: game.ball.vel.x,
          vy: game.ball.vel.y,
          vz: game.ball.vel.z,
        };
      },
      get players() {
        return game.players.map((p) => game._serializePlayer(p));
      },
      get activePlayer() {
        return game._serializePlayer(game.activePlayer);
      },
      get penaltyState() {
        return game.getPenaltyState();
      },
      getState: () => game.getState(),
      triggerPass: () => game.triggerPass(),
      triggerShot: (power = 0.85) => game.triggerShot(power),
      triggerTackle: () => game.triggerTackle(),
      triggerGoalTest: (team = 'home') => game.triggerGoalTest(team),
      setDemoMode: (enabled) => game.setDemoMode(enabled),
      toggleDemoMode: () => game.toggleDemoMode(),
      resetMatch: () => game.resetMatch(true),
      setClub: (side, clubId) => game.setClub(side, clubId),
      setFormation: (name) => game.setFormation(name),
      cycleFormation: () => game.cycleFormation(),
      startPenaltyShootout: () => game.startPenaltyShootout(),
      exitPenaltyShootout: () => game.exitPenaltyShootout(),
      returnToMatch: () => game.exitPenaltyShootout(),
      shootPenalty: (aimZ, aimY, power) => game.shootPenalty(aimZ, aimY, power),
      switchPlayer: () => game.switchActivePlayer(),
      pass: () => game.triggerPass(),
      shoot: (power = 0.85) => game.triggerShot(power),
      tackle: () => game.triggerTackle(),
    };
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new Fifa27Game();
});
