import { PITCH, PLAYER_CONFIG } from './constants.js';

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export class MatchAI {
  constructor() {
    this.decisionTimers = new Map();
  }

  reset() {
    this.decisionTimers.clear();
  }

  _tickDecision(playerId, dt, interval = 0.45) {
    const prev = this.decisionTimers.get(playerId) ?? Math.random() * interval;
    const next = prev - dt;
    if (next <= 0) {
      this.decisionTimers.set(playerId, interval * (0.8 + Math.random() * 0.4));
      return true;
    }
    this.decisionTimers.set(playerId, next);
    return false;
  }

  findBestPassTarget(passer, players, aimDirX = null, aimDirZ = null) {
    const teammates = players.filter((p) => p.team === passer.team && p.id !== passer.id && !p.isGK);
    if (teammates.length === 0) return null;

    const dirX = aimDirX !== null ? aimDirX : Math.cos(passer.facing);
    const dirZ = aimDirZ !== null ? aimDirZ : Math.sin(passer.facing);
    const dirLen = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / dirLen;
    const nz = dirZ / dirLen;
    const attackDir = passer.team === 'home' ? 1 : -1;

    let best = null;
    let bestScore = -Infinity;

    for (const mate of teammates) {
      const dx = mate.pos.x - passer.pos.x;
      const dz = mate.pos.z - passer.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 2.2) continue;

      const dot = (dx / dist) * nx + (dz / dist) * nz;
      // Favor alignment with movement/facing direction, reasonable pass distance, and forward progress
      const distScore = dist <= 26 ? 1.0 - Math.abs(dist - 14) / 28 : 0.25;
      const forwardBonus = ((dx * attackDir) / Math.max(1, dist)) * 0.42;

      // Penalize tightly marked teammates
      let nearestOpp = 99;
      for (const opp of players) {
        if (opp.team === passer.team) continue;
        const od = Math.hypot(opp.pos.x - mate.pos.x, opp.pos.z - mate.pos.z);
        if (od < nearestOpp) nearestOpp = od;
      }
      const spaceBonus = Math.min(0.6, nearestOpp * 0.09);

      const score = dot * 1.85 + distScore * 0.75 + forwardBonus + spaceBonus;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }

    return best || teammates[0];
  }

  update(dt, context) {
    const {
      players,
      ball,
      ballHolder,
      activePlayer,
      demoMode,
      formationProfile,
      actions, // { movePlayerTowards, executePass, executeShot, executeTackle }
    } = context;

    // Identify nearest outfield chaser for each team
    const nearestChaser = { home: null, away: null };
    const nearestDist = { home: Infinity, away: Infinity };

    for (const p of players) {
      if (p.isGK) continue;
      if (!demoMode && p.id === activePlayer.id) continue;
      const d = Math.hypot(ball.pos.x - p.pos.x, ball.pos.z - p.pos.z);
      if (d < nearestDist[p.team]) {
        nearestDist[p.team] = d;
        nearestChaser[p.team] = p;
      }
    }

    for (const p of players) {
      // Skip human-controlled player unless Demo Mode is active
      if (!demoMode && p.id === activePlayer.id) continue;
      if (p.isTackling || p.diveTimer > 0) continue;

      if (p.isGK) {
        this._updateGoalkeeper(p, dt, ball, ballHolder, players, actions);
      } else {
        this._updateOutfield(
          p,
          dt,
          ball,
          ballHolder,
          players,
          nearestChaser[p.team],
          actions,
          p.team === 'home' ? formationProfile : null
        );
      }
    }
  }

  _updateGoalkeeper(gk, dt, ball, ballHolder, players, actions) {
    const isHome = gk.team === 'home';
    const goalLineX = isHome ? -PITCH.halfLength : PITCH.halfLength;
    const attackDir = isHome ? 1 : -1;

    // If GK holds the ball, quickly clear/pass upfield to an open teammate
    if (ballHolder && ballHolder.id === gk.id) {
      const target = this.findBestPassTarget(gk, players, attackDir, 0);
      if (target) {
        actions.executePass(gk, target);
      } else {
        actions.executeShot(gk, 0.6);
      }
      return;
    }

    // Predict incoming shot intersection with GK line
    const distBallToGoal = Math.abs(ball.pos.x - goalLineX);
    const movingTowardsGoal = isHome ? ball.vel.x < -7.5 : ball.vel.x > 7.5;

    let targetZ = clamp(ball.pos.z * 0.72, -PITCH.goalHalfWidth + 0.75, PITCH.goalHalfWidth - 0.75);
    let targetX = goalLineX + attackDir * 2.2;

    if (movingTowardsGoal && distBallToGoal < 52) {
      const timeToLine = Math.max(0.05, Math.abs((goalLineX + attackDir * 1.4 - ball.pos.x) / ball.vel.x));
      if (timeToLine < 2.4) {
        const predictedZ = ball.pos.z + ball.vel.z * timeToLine;
        targetZ = clamp(predictedZ, -PITCH.goalHalfWidth + 0.55, PITCH.goalHalfWidth - 0.55);
        targetX = goalLineX + attackDir * 1.6;

        // Dive if ball is fast and slightly to the side
        const lateralDelta = targetZ - gk.pos.z;
        if (Math.abs(lateralDelta) > 1.35 && distBallToGoal < 12.5 && gk.diveTimer <= 0) {
          gk.startDive(lateralDelta);
          gk.vel.z = Math.sign(lateralDelta) * 9.5;
          return;
        }
      }
    } else if (distBallToGoal < 14 && !ballHolder) {
      // Rush out slightly for loose balls right inside the box
      targetX = clamp(
        ball.pos.x,
        isHome ? -PITCH.halfLength + 1.2 : PITCH.halfLength - 9.5,
        isHome ? -PITCH.halfLength + 9.5 : PITCH.halfLength - 1.2
      );
      targetZ = clamp(ball.pos.z, -PITCH.sixYardHalfWidth, PITCH.sixYardHalfWidth);
    } else {
      // Dynamic angle positioning off goal line based on ball distance
      const stepOut = clamp(4.2 - distBallToGoal * 0.045, 1.5, 4.2);
      targetX = goalLineX + attackDir * stepOut;
    }

    actions.movePlayerTowards(gk, targetX, targetZ, true, PLAYER_CONFIG.gkSpeed);

    // Face the ball when near target spot
    const dxB = ball.pos.x - gk.pos.x;
    const dzB = ball.pos.z - gk.pos.z;
    if (Math.hypot(targetX - gk.pos.x, targetZ - gk.pos.z) < 0.75) {
      gk.facing = Math.atan2(dzB, dxB);
    }
  }

  _updateOutfield(p, dt, ball, ballHolder, players, teamChaser, actions, formationProfile = null) {
    const attackDir = p.team === 'home' ? 1 : -1;
    const oppGoalX = attackDir * PITCH.halfLength;
    const isCarrier = ballHolder && ballHolder.id === p.id;
    const teamHasBall = ballHolder && ballHolder.team === p.team;

    if (isCarrier) {
      // AI ball carrier: dribble toward opponent goal, evade nearby pressure, pass or shoot
      const distToGoal = Math.hypot(oppGoalX - p.pos.x, -p.pos.z);

      // Find closest opponent pressuring carrier
      let closestOpp = null;
      let closestOppDist = Infinity;
      for (const opp of players) {
        if (opp.team === p.team || opp.isGK) continue;
        const d = Math.hypot(opp.pos.x - p.pos.x, opp.pos.z - p.pos.z);
        if (d < closestOppDist) {
          closestOppDist = d;
          closestOpp = opp;
        }
      }

      // Decision tick for passing / shooting
      if (this._tickDecision(p.id, dt, 0.36)) {
        // Shoot when inside attacking range
        if (distToGoal < 23.5 && (p.pos.x * attackDir) > 14) {
          const shotPower = clamp(0.62 + (distToGoal / 38) * 0.32, 0.58, 0.94);
          actions.executeShot(p, shotPower);
          return;
        }

        // Pass if pressured closely or an open forward teammate is well ahead
        const forwardMate = this.findBestPassTarget(p, players, attackDir, 0);
        if (forwardMate) {
          const mateAhead = (forwardMate.pos.x - p.pos.x) * attackDir;
          if ((closestOppDist < 4.4 && mateAhead > -2) || (mateAhead > 9.5 && Math.random() < 0.55)) {
            actions.executePass(p, forwardMate);
            return;
          }
        }
      }

      // Compute dribble vector toward opponent goal with slight evasion away from nearest defender
      let targetX = oppGoalX - attackDir * 8.0;
      let targetZ = clamp(p.pos.z * 0.55, -10, 10);

      if (closestOpp && closestOppDist < 5.5) {
        const evadeZ = p.pos.z >= closestOpp.pos.z ? 4.8 : -4.8;
        targetZ = clamp(p.pos.z + evadeZ, -PITCH.halfWidth + 4, PITCH.halfWidth - 4);
      }

      const wantsSprint = distToGoal > 16 && p.stamina > 30;
      actions.movePlayerTowards(p, targetX, targetZ, wantsSprint);
      return;
    }

    // If this player is the designated chaser for a loose ball or pressing opponent carrier
    if (teamChaser && teamChaser.id === p.id && !teamHasBall) {
      const distToBall = Math.hypot(ball.pos.x - p.pos.x, ball.pos.z - p.pos.z);

      // Attempt timed tackle when closing in on an opponent ball carrier
      if (
        ballHolder &&
        ballHolder.team !== p.team &&
        distToBall < 2.65 &&
        distToBall > 1.0 &&
        p.tackleCooldown <= 0 &&
        this._tickDecision(p.id, dt, 0.65)
      ) {
        if (Math.random() < 0.42) {
          actions.executeTackle(p, ball.pos.x - p.pos.x, ball.pos.z - p.pos.z);
          return;
        }
      }

      // Chase predicted slightly-ahead ball position
      const leadX = clamp(ball.pos.x + ball.vel.x * 0.16, -PITCH.halfLength + 1.5, PITCH.halfLength - 1.5);
      const leadZ = clamp(ball.pos.z + ball.vel.z * 0.16, -PITCH.halfWidth + 1.5, PITCH.halfWidth - 1.5);
      actions.movePlayerTowards(p, leadX, leadZ, distToBall > 4.5 && p.stamina > 25);
      return;
    }

    // Tactical positioning & supporting runs (respects active formation profile)
    const attackPush = formationProfile?.attackPush ?? 1.0;
    const defendDrop = formationProfile?.defendDrop ?? 1.0;
    const pressBonus = formationProfile?.pressBonus ?? 0;

    let shiftX = ball.pos.x * 0.48 + attackDir * pressBonus;
    let shiftZ = ball.pos.z * 0.34;

    if (teamHasBall) {
      // Attacking support runs: forwards and mids push up into space
      if (p.role === 'FWD') shiftX += attackDir * 15.5 * attackPush;
      else if (p.role === 'MID') shiftX += attackDir * 10.5 * attackPush;
      else if (p.role === 'DEF') shiftX += attackDir * 5.0 * attackPush;
    } else {
      // Defensive shape: tuck back toward own goal
      if (p.role === 'DEF') shiftX -= attackDir * 6.5 * defendDrop;
      else if (p.role === 'MID') shiftX -= attackDir * 4.0 * defendDrop;
    }

    let targetX = clamp(p.homePos.x * 0.55 + shiftX, -PITCH.halfLength + 5.5, PITCH.halfLength - 5.5);
    let targetZ = clamp(p.homePos.z * 0.78 + shiftZ, -PITCH.halfWidth + 3.5, PITCH.halfWidth - 3.5);

    // Keep slight separation from teammates so players don't stack
    for (const other of players) {
      if (other.id === p.id || other.team !== p.team || other.isGK) continue;
      const dx = targetX - other.pos.x;
      const dz = targetZ - other.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 4.5 && d > 0.01) {
        targetX += (dx / d) * (4.5 - d) * 0.45;
        targetZ += (dz / d) * (4.5 - d) * 0.45;
      }
    }

    const distToTarget = Math.hypot(targetX - p.pos.x, targetZ - p.pos.z);
    actions.movePlayerTowards(p, targetX, targetZ, distToTarget > 12 && p.stamina > 45);
  }
}
