import * as THREE from 'three';
import { PITCH } from './constants.js';

function configureTexture(tex, srgb = true) {
  if (srgb) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = 1;
  tex.needsUpdate = true;
  return tex;
}

export function createPitchTexture() {
  const width = 2048;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Pitch margins inside texture (small grass apron around lines)
  const padX = 76;
  const padY = 58;
  const fieldW = width - padX * 2;
  const fieldH = height - padY * 2;

  // Base deep lush stadium turf
  ctx.fillStyle = '#1b6d31';
  ctx.fillRect(0, 0, width, height);

  // Alternating mowed vertical grass stripes across pitch length
  const numStripes = 16;
  const stripeW = fieldW / numStripes;
  for (let i = -2; i < numStripes + 2; i++) {
    const sx = padX + i * stripeW;
    ctx.fillStyle = i % 2 === 0 ? '#24863c' : '#1c7332';
    ctx.fillRect(sx, 0, stripeW + 0.5, height);
  }

  // Subtle horizontal cross-cut mower shimmer bands
  for (let r = 0; r < 10; r++) {
    ctx.fillStyle = r % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.025)';
    ctx.fillRect(0, (r * height) / 10, width, height / 10);
  }

  // Subtle turf grain texture & crisp grass blade micro-contrast
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4000; i++) {
    const gx = rand() * width;
    const gy = rand() * height;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright ? 'rgba(145, 235, 130, 0.065)' : 'rgba(8, 42, 16, 0.065)';
    ctx.fillRect(gx, gy, 2.5, 1.8);
  }

  // Subtle realistic goalmouth turf wear near both 6-yard boxes
  for (const gx of [padX + 24, width - padX - 24]) {
    const wear = ctx.createRadialGradient(gx, height * 0.5, 4, gx, height * 0.5, 52);
    wear.addColorStop(0, 'rgba(128, 114, 62, 0.16)');
    wear.addColorStop(1, 'rgba(128, 114, 62, 0.0)');
    ctx.fillStyle = wear;
    ctx.fillRect(gx - 56, height * 0.5 - 56, 112, 112);
  }

  // Subtle floodlit center vignette glow
  const radial = ctx.createRadialGradient(
    width * 0.5, height * 0.5, height * 0.08,
    width * 0.5, height * 0.5, width * 0.56
  );
  radial.addColorStop(0, 'rgba(165, 255, 160, 0.09)');
  radial.addColorStop(0.7, 'rgba(255, 255, 255, 0.0)');
  radial.addColorStop(1, 'rgba(0, 15, 10, 0.18)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, width, height);

  // Helper to convert pitch meters to canvas pixels
  const mx = (xMeters) => padX + ((xMeters + PITCH.halfLength) / PITCH.length) * fieldW;
  const mz = (zMeters) => padY + ((zMeters + PITCH.halfWidth) / PITCH.width) * fieldH;
  const sxScale = fieldW / PITCH.length;
  const szScale = fieldH / PITCH.width;

  // Crisp bright white painted lines
  ctx.strokeStyle = '#f8fafc';
  ctx.fillStyle = '#f8fafc';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';

  // Outer boundary (touchlines + goal lines)
  ctx.strokeRect(mx(-PITCH.halfLength), mz(-PITCH.halfWidth), fieldW, fieldH);

  // Halfway line
  ctx.beginPath();
  ctx.moveTo(mx(0), mz(-PITCH.halfWidth));
  ctx.lineTo(mx(0), mz(PITCH.halfWidth));
  ctx.stroke();

  // Center circle (draw ellipse to match exact world-space circle)
  ctx.beginPath();
  ctx.ellipse(
    mx(0),
    mz(0),
    PITCH.centerCircleRadius * sxScale,
    PITCH.centerCircleRadius * szScale,
    0,
    0,
    Math.PI * 2
  );
  ctx.stroke();

  // Center spot
  ctx.beginPath();
  ctx.arc(mx(0), mz(0), 6.5, 0, Math.PI * 2);
  ctx.fill();

  // Left & Right penalty areas, 6-yard boxes, penalty spots, penalty arcs
  const drawEndMarkings = (side) => {
    const goalLineX = side * PITCH.halfLength;
    const penBoxInnerX = goalLineX - side * PITCH.penaltyDepth;
    const sixBoxInnerX = goalLineX - side * PITCH.sixYardDepth;

    // Penalty box
    const penX0 = Math.min(mx(goalLineX), mx(penBoxInnerX));
    const penW = Math.abs(mx(goalLineX) - mx(penBoxInnerX));
    ctx.strokeRect(
      penX0,
      mz(-PITCH.penaltyHalfWidth),
      penW,
      PITCH.penaltyHalfWidth * 2 * szScale
    );

    // 6-yard box
    const sixX0 = Math.min(mx(goalLineX), mx(sixBoxInnerX));
    const sixW = Math.abs(mx(goalLineX) - mx(sixBoxInnerX));
    ctx.strokeRect(
      sixX0,
      mz(-PITCH.sixYardHalfWidth),
      sixW,
      PITCH.sixYardHalfWidth * 2 * szScale
    );

    // Penalty spot
    const spotX = goalLineX - side * PITCH.penaltySpotDist;
    ctx.beginPath();
    ctx.arc(mx(spotX), mz(0), 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Penalty arc (D outside penalty box)
    const arcRadius = 7.4;
    const dxBox = PITCH.penaltyDepth - PITCH.penaltySpotDist;
    const halfAngle = Math.acos(Math.min(0.99, dxBox / arcRadius));
    ctx.beginPath();
    if (side < 0) {
      // Left side: arc bulges right (+X, angle around 0)
      ctx.ellipse(
        mx(spotX),
        mz(0),
        arcRadius * sxScale,
        arcRadius * szScale,
        0,
        -halfAngle,
        halfAngle
      );
    } else {
      // Right side: arc bulges left (-X, angle around PI)
      ctx.ellipse(
        mx(spotX),
        mz(0),
        arcRadius * sxScale,
        arcRadius * szScale,
        0,
        Math.PI - halfAngle,
        Math.PI + halfAngle
      );
    }
    ctx.stroke();
  };

  drawEndMarkings(-1);
  drawEndMarkings(1);

  // 4 Corner arcs
  const rX = PITCH.cornerArcRadius * sxScale;
  const rZ = PITCH.cornerArcRadius * szScale;
  const corners = [
    { x: -PITCH.halfLength, z: -PITCH.halfWidth, a0: 0, a1: Math.PI * 0.5 },
    { x: PITCH.halfLength, z: -PITCH.halfWidth, a0: Math.PI * 0.5, a1: Math.PI },
    { x: PITCH.halfLength, z: PITCH.halfWidth, a0: Math.PI, a1: Math.PI * 1.5 },
    { x: -PITCH.halfLength, z: PITCH.halfWidth, a0: Math.PI * 1.5, a1: Math.PI * 2 },
  ];
  for (const c of corners) {
    ctx.beginPath();
    ctx.ellipse(mx(c.x), mz(c.z), rX, rZ, 0, c.a0, c.a1);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return configureTexture(tex, true);
}

export function createSoccerBallTexture() {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Crisp white synthetic leather base
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, width, height);

  // Subtle panel seam grid
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  for (let x = 0; x < width; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }

  // Draw bold classic pentagon / geometric match-ball panels so spin is immediately readable
  const drawPolygon = (cx, cy, r, sides, fill, stroke) => {
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 - Math.PI / 2;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r * 0.85;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 3;
    ctx.stroke();
  };

  // Top & bottom polar bands
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, 24);
  ctx.fillRect(0, height - 24, width, 24);

  // Equatorial pentagon ring (dark navy + bright FIFA 27 cyan accents)
  for (let i = 0; i < 6; i++) {
    const cx = (i + 0.5) * (width / 6);
    drawPolygon(cx, height * 0.5, 26, 5, '#0f172a', '#38bdf8');
    drawPolygon(cx + width / 12, height * 0.24, 21, 5, '#1e293b', '#f59e0b');
    drawPolygon(cx + width / 12, height * 0.76, 21, 5, '#1e293b', '#38bdf8');
  }

  // Diagonal dynamic FIFA 27 energy stripes
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = 4;
  for (let i = -2; i < 8; i++) {
    ctx.beginPath();
    ctx.moveTo(i * 80, 28);
    ctx.lineTo(i * 80 + 95, height - 28);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return configureTexture(tex, true);
}

export function createGoalNetTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.88)';
  ctx.lineWidth = 4;

  const step = 32;
  for (let i = -size; i <= size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 3);
  return configureTexture(tex, true);
}

export function createCrowdTexture(teamBias = 'mixed') {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Dark stadium concrete steps background
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  const palettes = {
    home: ['#1d4ed8', '#2563eb', '#3b82f6', '#60a5fa', '#e2e8f0', '#1e293b', '#0284c7', '#facc15'],
    away: ['#b91c1c', '#dc2626', '#ef4444', '#f87171', '#f8fafc', '#1e293b', '#f59e0b', '#334155'],
    mixed: ['#1d4ed8', '#dc2626', '#2563eb', '#ef4444', '#f8fafc', '#f59e0b', '#38bdf8', '#1e293b', '#475569'],
  };
  const colors = palettes[teamBias] || palettes.mixed;
  const skinTones = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'];

  let seed = teamBias === 'home' ? 101 : teamBias === 'away' ? 202 : 303;
  const rand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const rows = 18;
  const cols = 64;
  const rowH = height / rows;
  const colW = width / cols;

  for (let r = 0; r < rows; r++) {
    const yBase = r * rowH;
    // Step riser shadow
    ctx.fillStyle = r % 2 === 0 ? '#111a2e' : '#182238';
    ctx.fillRect(0, yBase, width, rowH);
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(0, yBase, width, 2);

    for (let c = 0; c < cols; c++) {
      // Leave periodic vertical stadium aisle stairways
      if (c % 16 === 0) {
        ctx.fillStyle = '#334155';
        ctx.fillRect(c * colW + 2, yBase, colW - 4, rowH);
        continue;
      }
      if (rand() < 0.08) continue; // occasional empty seat

      const x = c * colW + colW * 0.5 + (rand() - 0.5) * 3;
      const y = yBase + rowH * 0.62;
      const shirt = colors[Math.floor(rand() * colors.length)];
      const skin = skinTones[Math.floor(rand() * skinTones.length)];

      // Torso / shoulders
      ctx.fillStyle = shirt;
      ctx.beginPath();
      ctx.roundRect(x - colW * 0.36, y - rowH * 0.16, colW * 0.72, rowH * 0.54, 3);
      ctx.fill();

      // Head
      ctx.fillStyle = skin;
      ctx.beginPath();
      ctx.arc(x, y - rowH * 0.28, Math.min(colW, rowH) * 0.22, 0, Math.PI * 2);
      ctx.fill();

      // Occasional raised scarf/flag
      if (rand() < 0.08) {
        ctx.fillStyle = rand() > 0.5 ? '#38bdf8' : '#facc15';
        ctx.fillRect(x - colW * 0.45, y - rowH * 0.48, colW * 0.9, 3);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return configureTexture(tex, true);
}

export function createAdBoardTexture() {
  const width = 1024;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const panels = [
    { bg: '#0b1936', accent: '#38bdf8', text: 'FIFA 27', sub: 'CHAMPIONS NIGHT' },
    { bg: '#153263', accent: '#facc15', text: 'PRO LEAGUE', sub: 'LIVE BROADCAST' },
    { bg: '#1d1236', accent: '#f43f5e', text: 'STADIUM 3D', sub: 'ULTIMATE MATCH' },
    { bg: '#082f49', accent: '#22d3ee', text: 'FIFA 27', sub: 'WORLD TOURNAMENT' },
  ];

  const pw = width / panels.length;
  panels.forEach((p, idx) => {
    const x = idx * pw;
    ctx.fillStyle = p.bg;
    ctx.fillRect(x, 0, pw, height);

    // Top & bottom neon accent bars
    ctx.fillStyle = p.accent;
    ctx.fillRect(x, 0, pw, 10);
    ctx.fillRect(x, height - 10, pw, 10);

    // Diagonal decorative slash
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.moveTo(x + 14, 0);
    ctx.lineTo(x + 48, 0);
    ctx.lineTo(x + 28, height);
    ctx.lineTo(x - 6, height);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 40px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.text, x + pw * 0.5, height * 0.44);

    ctx.fillStyle = p.accent;
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(p.sub, x + pw * 0.5, height * 0.76);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  return configureTexture(tex, true);
}

export function createFloodlightGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.22, 'rgba(220, 240, 255, 0.85)');
  g.addColorStop(0.55, 'rgba(120, 185, 255, 0.25)');
  g.addColorStop(1, 'rgba(60, 120, 255, 0.0)');

  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  return configureTexture(tex, true);
}

let _cachedSoftShadowTex = null;

export function createSoftShadowTexture() {
  if (_cachedSoftShadowTex) return _cachedSoftShadowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.5);
  g.addColorStop(0, 'rgba(2, 12, 6, 0.72)');
  g.addColorStop(0.45, 'rgba(2, 12, 6, 0.42)');
  g.addColorStop(0.78, 'rgba(2, 12, 6, 0.12)');
  g.addColorStop(1, 'rgba(2, 12, 6, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  _cachedSoftShadowTex = configureTexture(tex, false);
  return _cachedSoftShadowTex;
}

export function createRibbonLedTexture(homeClub, awayClub, flashText = '') {
  const width = 1024;
  const height = 64;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const hName = homeClub?.name || 'MANCHESTER BLUE';
  const aName = awayClub?.name || 'BAYERN RED';
  const hColor = homeClub?.primaryHex || '#6cabdd';
  const aColor = awayClub?.primaryHex || '#dc052d';
  const accent = homeClub?.accentHex || '#38bdf8';

  ctx.fillStyle = '#071022';
  ctx.fillRect(0, 0, width, height);

  if (flashText) {
    const grad = ctx.createLinearGradient(0, 0, width, 0);
    grad.addColorStop(0, hColor);
    grad.addColorStop(0.5, accent);
    grad.addColorStop(1, hColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#090d16';
    ctx.font = '900 34px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < 3; i++) {
      ctx.fillText(flashText, (i + 0.5) * (width / 3), height * 0.52);
    }
  } else {
    const segs = [
      { bg: '#0b1936', bar: hColor, text: hName },
      { bg: '#0f172a', bar: '#facc15', text: 'FIFA 27 CHAMPIONS' },
      { bg: '#1b1024', bar: aColor, text: aName },
      { bg: '#082032', bar: '#38bdf8', text: 'STADIUM 3D LIVE' },
    ];
    const sw = width / segs.length;
    segs.forEach((s, idx) => {
      const x = idx * sw;
      ctx.fillStyle = s.bg;
      ctx.fillRect(x, 0, sw, height);
      ctx.fillStyle = s.bar;
      ctx.fillRect(x, 0, sw, 8);
      ctx.fillRect(x, height - 8, sw, 8);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 22px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.text, x + sw * 0.5, height * 0.52);
    });
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  return configureTexture(tex, true);
}

export function createJumbotronTexture(homeClub, awayClub, score = [0, 0], flashText = '', flashHex = '') {
  const width = 512;
  const height = 192;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (flashText) {
    ctx.fillStyle = flashHex || '#facc15';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(8, 15, 32, 0.82)';
    ctx.fillRect(14, 14, width - 28, height - 28);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, width - 28, height - 28);

    ctx.fillStyle = '#facc15';
    ctx.font = '900 58px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GOAL!', width * 0.5, 76);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(flashText.slice(0, 28), width * 0.5, 138);
  } else {
    ctx.fillStyle = '#071022';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 5;
    ctx.strokeRect(6, 6, width - 12, height - 12);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FIFA 27 STADIUM LIVE', width * 0.5, 34);

    // Home color bar
    ctx.fillStyle = homeClub?.badgeBg || '#6cabdd';
    ctx.fillRect(28, 62, 160, 92);
    ctx.fillStyle = homeClub?.badgeText || '#0f172a';
    ctx.font = '900 34px system-ui, -apple-system, sans-serif';
    ctx.fillText(homeClub?.shortName || 'MNC', 108, 108);

    // Away color bar
    ctx.fillStyle = awayClub?.badgeBg || '#dc052d';
    ctx.fillRect(width - 188, 62, 160, 92);
    ctx.fillStyle = awayClub?.badgeText || '#ffffff';
    ctx.font = '900 34px system-ui, -apple-system, sans-serif';
    ctx.fillText(awayClub?.shortName || 'BAY', width - 108, 108);

    // Score
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 56px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${score[0]} - ${score[1]}`, width * 0.5, 110);
  }

  const tex = new THREE.CanvasTexture(canvas);
  return configureTexture(tex, true);
}

export function createKitTexture(primaryHex, accentHex, numberText, options = {}) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const pattern = options.pattern || 'solid';
  const stripeHex = options.stripeHex || 'rgba(255,255,255,0.12)';
  const numberHex = options.numberHex || '#ffffff';

  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, size, size);

  if (pattern === 'stripes') {
    // Bold vertical club stripes (e.g. Barcelona Blau blue/garnet)
    ctx.fillStyle = stripeHex;
    const stripeW = 32;
    for (let x = 0; x < size; x += stripeW * 2) {
      ctx.fillRect(x, 0, stripeW, size);
    }
  } else if (pattern === 'hoops') {
    // Subtle athletic horizontal tonal chevron/bands (e.g. Bayern Red)
    ctx.fillStyle = stripeHex;
    for (let y = 36; y < size - 24; y += 46) {
      ctx.fillRect(0, y, size, 18);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.09)';
    ctx.fillRect(0, 72, size, 10);
  } else {
    // Subtle vertical athletic mesh sheen
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let i = 0; i < size; i += 32) {
      ctx.fillRect(i, 0, 14, size);
    }
  }

  // Collar V-neck trim & hem accent
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, size, 22);
  ctx.fillRect(0, size - 16, size, 16);

  // V-neck collar detail
  ctx.beginPath();
  ctx.moveTo(size * 0.36, 0);
  ctx.lineTo(size * 0.5, 42);
  ctx.lineTo(size * 0.64, 0);
  ctx.closePath();
  ctx.fillStyle = accentHex;
  ctx.fill();

  // Subtle side athletic piping
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 8, size);
  ctx.fillRect(size - 8, 0, 8, size);

  // Small club crest emblem on upper-left chest
  ctx.beginPath();
  ctx.arc(size * 0.74, 54, 15, 0, Math.PI * 2);
  ctx.fillStyle = accentHex;
  ctx.fill();
  ctx.strokeStyle = numberHex;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Crisp squad number with subtle contrast outline
  if (numberText) {
    ctx.font = '900 102px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.strokeStyle = numberHex === '#1e293b' ? 'rgba(255,255,255,0.55)' : 'rgba(15,23,42,0.58)';
    ctx.strokeText(String(numberText), size * 0.5, size * 0.56);
    ctx.fillStyle = numberHex;
    ctx.fillText(String(numberText), size * 0.5, size * 0.56);
  }

  const tex = new THREE.CanvasTexture(canvas);
  return configureTexture(tex, true);
}
