import { PITCH, TEAMS } from './constants.js';

export class BroadcastHUD {
  constructor(callbacks) {
    this.elHomeScore = document.getElementById('hud-home-score');
    this.elAwayScore = document.getElementById('hud-away-score');
    this.elHomeName = document.getElementById('hud-home-name');
    this.elAwayName = document.getElementById('hud-away-name');
    this.elHomeBadge = document.getElementById('hud-home-badge');
    this.elAwayBadge = document.getElementById('hud-away-badge');
    this.elClock = document.getElementById('hud-clock');
    this.elPlayerName = document.getElementById('hud-player-name');
    this.elPlayerNum = document.getElementById('hud-player-num');
    this.elStaminaFill = document.getElementById('hud-stamina-fill');
    this.elPowerFill = document.getElementById('hud-power-fill');
    this.elPowerRow = document.getElementById('hud-power-row');
    this.elDemoBtn = document.getElementById('btn-demo-toggle');
    this.elMuteBtn = document.getElementById('btn-mute-toggle');
    this.elResetBtn = document.getElementById('btn-reset-match');
    this.elClubsBtn = document.getElementById('btn-clubs-toggle');
    this.elClubDrawer = document.getElementById('club-drawer');
    this.elFormationBtn = document.getElementById('btn-formation-toggle');
    this.elFormationLabel = document.getElementById('hud-formation-label');
    this.elPenaltiesBtn = document.getElementById('btn-penalties-toggle');
    this.elGoalBanner = document.getElementById('goal-banner');
    this.elGoalTeam = document.getElementById('goal-banner-team');
    this.elGoalScorer = document.getElementById('goal-banner-scorer');
    this.elReplayBadge = document.getElementById('replay-badge');
    this.elModeTag = document.getElementById('hud-mode-tag');

    // Broadcast Commentary Ticker
    this.elCommentaryText = document.getElementById('commentary-text');
    this.elCommentaryMin = document.getElementById('commentary-min');
    this.elCommentaryTag = document.getElementById('commentary-tag');
    this.lastCommentary = '';

    // Penalty Shootout HUD elements
    this.elPenaltyHud = document.getElementById('penalty-hud');
    this.elPenaltyRound = document.getElementById('penalty-round-label');
    this.elPenaltyHomeName = document.getElementById('penalty-home-name');
    this.elPenaltyAwayName = document.getElementById('penalty-away-name');
    this.elPenaltyHomeDots = document.getElementById('penalty-home-dots');
    this.elPenaltyAwayDots = document.getElementById('penalty-away-dots');
    this.elPenaltyScore = document.getElementById('penalty-score');
    this.elPenaltyStatus = document.getElementById('penalty-status');
    this.elPenaltyPowerFill = document.getElementById('penalty-power-fill');
    this.elPenaltyShootBtn = document.getElementById('btn-penalty-shoot');
    this.elPenaltyExitBtn = document.getElementById('btn-penalty-exit');
    this.elPenaltyAgainBtn = document.getElementById('btn-penalty-again');

    this.radarCanvas = document.getElementById('radar-canvas');
    this.radarCtx = this.radarCanvas ? this.radarCanvas.getContext('2d') : null;

    if (this.elDemoBtn && callbacks.onToggleDemo) {
      this.elDemoBtn.addEventListener('click', () => {
        this.elDemoBtn.blur();
        callbacks.onToggleDemo();
      });
    }
    if (this.elMuteBtn && callbacks.onToggleMute) {
      this.elMuteBtn.addEventListener('click', () => {
        this.elMuteBtn.blur();
        callbacks.onToggleMute();
      });
    }
    if (this.elResetBtn && callbacks.onReset) {
      this.elResetBtn.addEventListener('click', () => {
        this.elResetBtn.blur();
        callbacks.onReset();
      });
    }
    if (this.elClubsBtn && this.elClubDrawer) {
      this.elClubsBtn.addEventListener('click', () => {
        this.elClubsBtn.blur();
        const open = this.elClubDrawer.classList.toggle('open');
        this.elClubsBtn.classList.toggle('active', open);
      });
    }
    if (this.elClubDrawer && callbacks.onSelectClub) {
      this.elClubDrawer.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-side][data-club]');
        if (!btn) return;
        btn.blur();
        callbacks.onSelectClub(btn.dataset.side, btn.dataset.club);
      });
    }
    if (this.elFormationBtn && callbacks.onCycleFormation) {
      this.elFormationBtn.addEventListener('click', () => {
        this.elFormationBtn.blur();
        callbacks.onCycleFormation();
      });
    }
    if (this.elPenaltiesBtn && callbacks.onTogglePenalties) {
      this.elPenaltiesBtn.addEventListener('click', () => {
        this.elPenaltiesBtn.blur();
        callbacks.onTogglePenalties();
      });
    }
    if (this.elPenaltyExitBtn && callbacks.onExitPenalties) {
      this.elPenaltyExitBtn.addEventListener('click', () => {
        this.elPenaltyExitBtn.blur();
        callbacks.onExitPenalties();
      });
    }
    if (this.elPenaltyAgainBtn && callbacks.onRestartPenalties) {
      this.elPenaltyAgainBtn.addEventListener('click', () => {
        this.elPenaltyAgainBtn.blur();
        callbacks.onRestartPenalties();
      });
    }
    if (this.elPenaltyShootBtn && callbacks.onPenaltyShootClick) {
      this.elPenaltyShootBtn.addEventListener('click', () => {
        this.elPenaltyShootBtn.blur();
        callbacks.onPenaltyShootClick();
      });
    }
  }

  formatClock(seconds) {
    const total = Math.max(0, Math.floor(seconds));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  setDemoState(demoMode) {
    if (this.elDemoBtn) {
      this.elDemoBtn.classList.toggle('active', demoMode);
      this.elDemoBtn.textContent = demoMode ? 'DEMO: ON' : 'DEMO: OFF';
    }
    if (this.elModeTag) {
      this.elModeTag.textContent = demoMode ? 'AI vs AI LIVE' : 'LIVE MATCH';
      this.elModeTag.classList.toggle('demo-live', demoMode);
    }
  }

  setMuteState(muted) {
    if (this.elMuteBtn) {
      this.elMuteBtn.classList.toggle('muted', muted);
      this.elMuteBtn.textContent = muted ? 'AUDIO: OFF' : 'AUDIO: ON';
    }
  }

  updateClubs(homeClub, awayClub) {
    if (this.elHomeName) this.elHomeName.textContent = homeClub.shortName;
    if (this.elAwayName) this.elAwayName.textContent = awayClub.shortName;
    if (this.elHomeBadge) {
      this.elHomeBadge.style.background = homeClub.badgeBg;
      this.elHomeBadge.style.borderColor = homeClub.badgeBorder;
      this.elHomeBadge.style.color = homeClub.badgeText;
      this.elHomeBadge.textContent = homeClub.shortName.slice(0, 2);
      this.elHomeBadge.title = homeClub.displayName;
    }
    if (this.elAwayBadge) {
      this.elAwayBadge.style.background = awayClub.badgeBg;
      this.elAwayBadge.style.borderColor = awayClub.badgeBorder;
      this.elAwayBadge.style.color = awayClub.badgeText;
      this.elAwayBadge.textContent = awayClub.shortName.slice(0, 2);
      this.elAwayBadge.title = awayClub.displayName;
    }
    if (this.elPenaltyHomeName) this.elPenaltyHomeName.textContent = homeClub.shortName;
    if (this.elPenaltyAwayName) this.elPenaltyAwayName.textContent = awayClub.shortName;

    if (this.elClubDrawer) {
      const buttons = this.elClubDrawer.querySelectorAll('button[data-side][data-club]');
      buttons.forEach((btn) => {
        const selected =
          (btn.dataset.side === 'home' && btn.dataset.club === homeClub.clubId) ||
          (btn.dataset.side === 'away' && btn.dataset.club === awayClub.clubId);
        btn.classList.toggle('selected', selected);
      });
    }
  }

  toggleClubDrawer(force) {
    if (!this.elClubDrawer) return false;
    const open = typeof force === 'boolean'
      ? (this.elClubDrawer.classList.toggle('open', force), force)
      : this.elClubDrawer.classList.toggle('open');
    if (this.elClubsBtn) this.elClubsBtn.classList.toggle('active', open);
    return open;
  }

  setFormation(formationName) {
    if (this.elFormationLabel) this.elFormationLabel.textContent = formationName;
    if (this.elFormationBtn) {
      this.elFormationBtn.textContent = `FORM: ${formationName}`;
      this.elFormationBtn.dataset.formation = formationName;
    }
  }

  pushCommentary(text, clockSec = 0, tag = 'LIVE') {
    if (!text) return;
    this.lastCommentary = text;
    if (this.elCommentaryText) {
      this.elCommentaryText.textContent = text;
      this.elCommentaryText.classList.remove('pulse');
      // Trigger reflow for subtle ticker transition
      void this.elCommentaryText.offsetWidth;
      this.elCommentaryText.classList.add('pulse');
    }
    if (this.elCommentaryMin) {
      this.elCommentaryMin.textContent = this.formatClock(clockSec);
    }
    if (this.elCommentaryTag) {
      this.elCommentaryTag.textContent = tag;
      this.elCommentaryTag.classList.toggle('goal', tag === 'GOAL');
    }
  }

  setPenaltyMode(active) {
    if (this.elPenaltyHud) this.elPenaltyHud.classList.toggle('visible', active);
    if (this.elPenaltiesBtn) {
      this.elPenaltiesBtn.classList.toggle('active', active);
      this.elPenaltiesBtn.textContent = active ? 'FULL MATCH' : 'PENALTIES';
    }
    if (this.elModeTag && active) {
      this.elModeTag.textContent = 'PENALTY SHOOTOUT';
      this.elModeTag.classList.add('demo-live');
    }
  }

  updatePenaltyHud(pen) {
    if (!pen || !this.elPenaltyHud) return;
    if (this.elPenaltyRound) {
      this.elPenaltyRound.textContent = pen.finished
        ? 'SHOOTOUT COMPLETE'
        : `ROUND ${Math.min(pen.round, pen.maxRounds)}/${pen.maxRounds} - ${pen.turn === 'home' ? TEAMS.home.shortName : TEAMS.away.shortName} KICK`;
    }
    if (this.elPenaltyScore) {
      this.elPenaltyScore.textContent = `${pen.homeGoals} - ${pen.awayGoals}`;
    }
    if (this.elPenaltyStatus) {
      this.elPenaltyStatus.textContent = pen.statusText || '';
    }
    if (this.elPenaltyPowerFill) {
      this.elPenaltyPowerFill.style.width = `${Math.round(Math.max(0, Math.min(1, pen.power)) * 100)}%`;
    }
    const renderDots = (container, kicks, total) => {
      if (!container) return;
      const slots = Math.max(total, kicks.length);
      let html = '';
      for (let i = 0; i < slots; i++) {
        const res = kicks[i];
        const cls = res === 'goal' ? 'pen-dot goal' : res === 'miss' ? 'pen-dot miss' : 'pen-dot';
        const sym = res === 'goal' ? 'O' : res === 'miss' ? 'X' : '';
        html += `<span class="${cls}">${sym}</span>`;
      }
      container.innerHTML = html;
    };
    renderDots(this.elPenaltyHomeDots, pen.homeKicks, pen.maxRounds);
    renderDots(this.elPenaltyAwayDots, pen.awayKicks, pen.maxRounds);

    if (this.elPenaltyAgainBtn) {
      this.elPenaltyAgainBtn.style.display = pen.finished ? 'inline-flex' : 'none';
    }
    if (this.elPenaltyShootBtn) {
      this.elPenaltyShootBtn.disabled = pen.finished || pen.turn !== 'home' || pen.phase !== 'aim';
    }
  }

  showGoalBanner(scoringTeamId, scorerName, isSlowMoReplay = true) {
    if (!this.elGoalBanner) return;
    const team = TEAMS[scoringTeamId] || TEAMS.home;
    this.elGoalBanner.classList.remove('home', 'away', 'visible');
    this.elGoalBanner.classList.add(scoringTeamId, 'visible');
    this.elGoalBanner.style.setProperty('--club-primary', team.primaryHex);
    this.elGoalBanner.style.setProperty('--club-accent', team.accentHex);
    if (this.elGoalTeam) this.elGoalTeam.textContent = `${team.name} SCORES!`;
    if (this.elGoalScorer) this.elGoalScorer.textContent = scorerName || team.shortName;
    if (this.elReplayBadge) {
      this.elReplayBadge.classList.toggle('visible', Boolean(isSlowMoReplay));
    }
  }

  hideGoalBanner() {
    if (!this.elGoalBanner) return;
    this.elGoalBanner.classList.remove('visible');
    if (this.elReplayBadge) {
      this.elReplayBadge.classList.remove('visible');
    }
  }

  update({ score, clockSec, activePlayer, shotCharge, players, ball }) {
    if (this.elHomeScore) this.elHomeScore.textContent = String(score[0]);
    if (this.elAwayScore) this.elAwayScore.textContent = String(score[1]);
    if (this.elClock) this.elClock.textContent = this.formatClock(clockSec);

    if (activePlayer) {
      if (this.elPlayerName) this.elPlayerName.textContent = activePlayer.name;
      if (this.elPlayerNum) this.elPlayerNum.textContent = `#${activePlayer.num}`;
      if (this.elStaminaFill) {
        const pct = Math.max(0, Math.min(100, activePlayer.stamina));
        this.elStaminaFill.style.width = `${pct.toFixed(1)}%`;
        this.elStaminaFill.style.background =
          pct > 35
            ? 'linear-gradient(90deg, #22c55e, #4ade80)'
            : 'linear-gradient(90deg, #ef4444, #f59e0b)';
      }
    }

    if (this.elPowerFill) {
      const pPct = Math.max(0, Math.min(100, shotCharge * 100));
      this.elPowerFill.style.width = `${pPct.toFixed(1)}%`;
    }
    if (this.elPowerRow) {
      this.elPowerRow.classList.toggle('charging', shotCharge > 0.01);
    }

    this._renderRadar(players, ball, activePlayer);
  }

  _renderRadar(players, ball, activePlayer) {
    const ctx = this.radarCtx;
    if (!ctx) return;

    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const pad = 10;
    const pw = w - pad * 2;
    const ph = h - pad * 2;

    ctx.clearRect(0, 0, w, h);

    // Pitch turf stripes
    ctx.fillStyle = '#0d3f22';
    ctx.fillRect(0, 0, w, h);
    const stripes = 8;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(34, 197, 94, 0.22)' : 'rgba(21, 128, 61, 0.16)';
      ctx.fillRect(pad + (i * pw) / stripes, pad, pw / stripes, ph);
    }

    // Crisp pitch markings
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.65)';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(pad, pad, pw, ph);

    // Halfway line & center circle
    ctx.beginPath();
    ctx.moveTo(w * 0.5, pad);
    ctx.lineTo(w * 0.5, h - pad);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.5, ph * 0.17, 0, Math.PI * 2);
    ctx.stroke();

    // Penalty boxes
    const penW = (PITCH.penaltyDepth / PITCH.length) * pw;
    const penH = ((PITCH.penaltyHalfWidth * 2) / PITCH.width) * ph;
    ctx.strokeRect(pad, h * 0.5 - penH * 0.5, penW, penH);
    ctx.strokeRect(w - pad - penW, h * 0.5 - penH * 0.5, penW, penH);

    // Coordinate mapping helper
    const mapX = (x) => pad + ((x + PITCH.halfLength) / PITCH.length) * pw;
    const mapY = (z) => pad + ((z + PITCH.halfWidth) / PITCH.width) * ph;

    // Players
    for (const p of players) {
      const px = Math.max(pad - 3, Math.min(w - pad + 3, mapX(p.pos.x)));
      const py = Math.max(pad - 3, Math.min(h - pad + 3, mapY(p.pos.z)));
      const isActive = activePlayer && p.id === activePlayer.id;

      if (isActive) {
        ctx.beginPath();
        ctx.arc(px, py, 6.2, 0, Math.PI * 2);
        ctx.strokeStyle = '#facc15';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      ctx.beginPath();
      if (p.isGK) {
        // Diamond marker for goalkeepers
        ctx.moveTo(px, py - 4.5);
        ctx.lineTo(px + 4.5, py);
        ctx.lineTo(px, py + 4.5);
        ctx.lineTo(px - 4.5, py);
        ctx.closePath();
        ctx.fillStyle = p.team === 'home' ? '#c8f526' : '#fb923c';
      } else {
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = p.team === 'home' ? (TEAMS.home.radarHex || '#38bdf8') : (TEAMS.away.radarHex || '#f87171');
      }
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Ball
    const bx = Math.max(pad - 3, Math.min(w - pad + 3, mapX(ball.pos.x)));
    const by = Math.max(pad - 3, Math.min(h - pad + 3, mapY(ball.pos.z)));
    ctx.beginPath();
    ctx.arc(bx, by, 3.4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
}
