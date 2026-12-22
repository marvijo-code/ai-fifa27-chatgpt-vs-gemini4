import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm'
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const urlObj = new URL(req.url, 'http://127.0.0.1');
        let reqPath = decodeURIComponent(urlObj.pathname);
        if (reqPath === '/') reqPath = '/index.html';
        const fullPath = path.resolve(rootDir, '.' + reqPath);
        if (!fullPath.startsWith(path.resolve(rootDir))) {
          res.writeHead(403);
          res.end('Forbidden');
          return;
        }
        if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(fullPath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(fullPath).pipe(res);
      } catch (err) {
        res.writeHead(500);
        res.end(String(err));
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

function dist3(a, b) {
  if (!a || !b) return 0;
  const dx = (a.x ?? 0) - (b.x ?? 0);
  const dy = (a.y ?? 0) - (b.y ?? 0);
  const dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.hypot(dx, dy, dz);
}

function distXZ(a, b) {
  if (!a || !b) return 0;
  return Math.hypot((a.x ?? 0) - (b.x ?? 0), (a.z ?? 0) - (b.z ?? 0));
}

function hasNaNDeep(obj) {
  if (typeof obj === 'number') return Number.isNaN(obj) || !Number.isFinite(obj);
  if (Array.isArray(obj)) return obj.some(hasNaNDeep);
  if (obj && typeof obj === 'object') return Object.values(obj).some(hasNaNDeep);
  return false;
}

async function runVerification(contenderDir, screenshotOut) {
  const absDir = path.resolve(contenderDir);
  if (!fs.existsSync(path.join(absDir, 'index.html'))) {
    const empty = {
      dir: absDir,
      passed: 0,
      total: 16,
      checks: {},
      errors: ['index.html missing']
    };
    console.log(JSON.stringify(empty, null, 2));
    process.exit(1);
  }

  const { server, port } = await startStaticServer(absDir);
  const baseUrl = `http://127.0.0.1:${port}/?demo=1`;

  let browser;
  const pageErrors = [];
  const consoleErrors = [];
  const failedRequests = [];
  const checks = {};

  const record = (name, pass, detail) => {
    checks[name] = { pass: Boolean(pass), detail };
  };

  try {
    browser = await chromium.launch({
      executablePath: '/usr/bin/google-chrome',
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--ignore-gpu-blocklist',
        '--autoplay-policy=no-user-gesture-required'
      ]
    });

    const context = await browser.newContext({
      viewport: { width: 960, height: 1000 },
      deviceScaleFactor: 1
    });
    const page = await context.newPage();

    page.on('pageerror', (err) => pageErrors.push(String(err)));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('requestfailed', (req) => {
      failedRequests.push(`${req.url()} (${req.failure()?.errorText || 'failed'})`);
    });

    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2500);

    // Wait up to 8s for __FIFA_DEBUG__ ready
    await page.waitForFunction(
      () => typeof window.__FIFA_DEBUG__ === 'object' && window.__FIFA_DEBUG__ && typeof window.__FIFA_DEBUG__.getState === 'function',
      { timeout: 8000 }
    ).catch(() => {});

    const getState = async () => {
      return await page.evaluate(() => {
        if (!window.__FIFA_DEBUG__ || typeof window.__FIFA_DEBUG__.getState !== 'function') return null;
        try {
          return window.__FIFA_DEBUG__.getState();
        } catch (e) {
          return { __error: String(e) };
        }
      });
    };

    const initialState = await getState();

    // Check 2: canvas_3d_rendered (plus pixel diversity & pitch green check)
    const canvasAudit = await page.evaluate(async () => {
      const canvases = Array.from(document.querySelectorAll('canvas'));
      if (!canvases.length) return { ok: false, reason: 'no canvas element' };
      // Pick largest canvas
      canvases.sort((a, b) => (b.clientWidth * b.clientHeight) - (a.clientWidth * a.clientHeight));
      const c = canvases[0];
      const rect = c.getBoundingClientRect();
      return {
        ok: rect.width >= 800 && rect.height >= 700,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        count: canvases.length
      };
    });

    // Take screenshot to inspect real rendered pixels (works even without preserveDrawingBuffer)
    const shotBuf = await page.screenshot({ type: 'png' });
    if (screenshotOut) {
      fs.writeFileSync(screenshotOut, shotBuf);
    }

    // Analyze PNG pixels inside browser via OffscreenCanvas/2D canvas
    const pixelAudit = await page.evaluate(async (b64) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await new Promise((res, rej) => { img.onload = res; img.onerror = rej; });
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 166;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let greenPixels = 0;
      let nonDarkPixels = 0;
      const buckets = new Set();
      const total = c.width * c.height;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (r + g + b > 45) nonDarkPixels++;
        if (g > 60 && g > r + 15 && g > b + 12) greenPixels++;
        buckets.add(`${r >> 4},${g >> 4},${b >> 4}`);
      }
      return {
        greenRatio: +(greenPixels / total).toFixed(4),
        nonDarkRatio: +(nonDarkPixels / total).toFixed(4),
        colorBuckets: buckets.size
      };
    }, shotBuf.toString('base64'));

    record(
      'canvas_3d_rendered',
      canvasAudit.ok && pixelAudit.greenRatio >= 0.08 && pixelAudit.colorBuckets >= 20 && pixelAudit.nonDarkRatio >= 0.2,
      { canvasAudit, pixelAudit }
    );

    // Check 3: stadium_and_goals
    const sp = initialState?.stadiumParts || {};
    const stadiumOk = Boolean(sp.pitch) && (Number(sp.goals) >= 2) && ((Number(sp.stands) >= 1) || (Number(sp.floodlights) >= 2));
    record('stadium_and_goals', stadiumOk, sp);

    // Check 4: players_and_gk
    const pCount = Number(initialState?.playersCount ?? initialState?.allPlayerPositions?.length ?? 0);
    const gkPos = Array.isArray(initialState?.gkPositions) ? initialState.gkPositions : [];
    const gkValid = gkPos.length >= 2 && gkPos.every((g) => g && Number.isFinite(g.x) && Number.isFinite(g.z));
    const outfieldOk = (Number(initialState?.outfieldCount ?? (pCount - gkPos.length)) >= 10) && pCount >= 12;
    record('players_and_gk', outfieldOk && gkValid, { playersCount: pCount, outfieldCount: initialState?.outfieldCount, gkCount: gkPos.length });

    // Check 5: hud_scoreboard_visible
    const hudAudit = await page.evaluate(() => {
      const text = (document.body.innerText || '').replace(/\s+/g, ' ').trim();
      const hasClock = /\b\d{1,2}:\d{2}\b/.test(text);
      const hasScore = /\b\d+\s*[-:–]\s*\d+\b/.test(text) || /\b\d+\s+\d+\b/.test(text);
      const visibleElements = Array.from(document.querySelectorAll('div,header,section,span')).filter((el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 40 && r.height > 14 && (el.innerText || '').trim().length > 0;
      }).length;
      return { hasClock, hasScore, visibleElements, sampleText: text.slice(0, 160) };
    });
    record('hud_scoreboard_visible', hudAudit.hasClock && hudAudit.hasScore && hudAudit.visibleElements >= 2, hudAudit);

    // Check 6: ball_physics_active
    const ball0 = initialState?.ball;
    const ballValid = Boolean(ball0) && Number.isFinite(ball0.x) && Number.isFinite(ball0.y) && Number.isFinite(ball0.z) &&
      Math.abs(ball0.x) <= 100 && Math.abs(ball0.z) <= 120 && ball0.y >= -1 && ball0.y <= 50;
    record('ball_physics_active', ballValid, ball0 || 'missing');

    // Check 14 (test while in demo mode first so AI moves naturally): ai_players_move
    await page.evaluate(() => {
      if (window.__FIFA_DEBUG__?.setDemoMode) window.__FIFA_DEBUG__.setDemoMode(true);
    });
    const sAi0 = await getState();
    await page.waitForTimeout(2600);
    const sAi1 = await getState();
    let movedAiCount = 0;
    if (Array.isArray(sAi0?.allPlayerPositions) && Array.isArray(sAi1?.allPlayerPositions)) {
      const map0 = new Map(sAi0.allPlayerPositions.map((p, idx) => [p.id ?? idx, p]));
      for (let i = 0; i < sAi1.allPlayerPositions.length; i++) {
        const p1 = sAi1.allPlayerPositions[i];
        const p0 = map0.get(p1.id ?? i);
        if (p0 && distXZ(p0, p1) >= 0.35) movedAiCount++;
      }
    }
    record('ai_players_move', movedAiCount >= 6, { movedAiCount, totalTracked: sAi1?.allPlayerPositions?.length || 0 });

    // Switch off demo mode for manual control checks (7, 8, 9, 10, 11, 12, 13)
    await page.evaluate(() => {
      if (window.__FIFA_DEBUG__?.setDemoMode) window.__FIFA_DEBUG__.setDemoMode(false);
    });
    await page.waitForTimeout(300);
    await page.mouse.click(480, 500);
    await page.waitForTimeout(150);

    // Check 7: move_player (KeyW + KeyD)
    const sMove0 = await getState();
    await page.keyboard.down('KeyW');
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(700);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('KeyD');
    const sMove1 = await getState();
    const walkDist = distXZ(sMove0?.activePlayerPos, sMove1?.activePlayerPos);
    record('move_player', walkDist >= 0.5, { walkDist: +walkDist.toFixed(3), from: sMove0?.activePlayerPos, to: sMove1?.activePlayerPos });

    // Check 8: sprint_boost (ShiftLeft + KeyW vs normal KeyW over equal duration)
    await page.evaluate(() => { if (window.__FIFA_DEBUG__?.resetMatch) window.__FIFA_DEBUG__.resetMatch(); });
    await page.waitForTimeout(250);
    const sNorm0 = await getState();
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(550);
    await page.keyboard.up('KeyW');
    const sNorm1 = await getState();
    const normDist = distXZ(sNorm0?.activePlayerPos, sNorm1?.activePlayerPos);

    await page.evaluate(() => { if (window.__FIFA_DEBUG__?.resetMatch) window.__FIFA_DEBUG__.resetMatch(); });
    await page.waitForTimeout(250);
    const sSprint0 = await getState();
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(550);
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ShiftLeft');
    const sSprint1 = await getState();
    const sprintDist = distXZ(sSprint0?.activePlayerPos, sSprint1?.activePlayerPos);
    record('sprint_boost', sprintDist > normDist * 1.08 && sprintDist >= 0.8, {
      normDist: +normDist.toFixed(3),
      sprintDist: +sprintDist.toFixed(3),
      ratio: normDist > 0 ? +(sprintDist / normDist).toFixed(3) : 0
    });

    // Check 9: pass_action
    await page.evaluate(() => { if (window.__FIFA_DEBUG__?.resetMatch) window.__FIFA_DEBUG__.resetMatch(); });
    await page.waitForTimeout(200);
    const sPass0 = await getState();
    await page.evaluate(() => {
      if (window.__FIFA_DEBUG__?.triggerPass) window.__FIFA_DEBUG__.triggerPass();
    });
    await page.keyboard.press('KeyE');
    await page.waitForTimeout(350);
    const sPass1 = await getState();
    const passBallMove = dist3(sPass0?.ball, sPass1?.ball);
    const passSpeed = sPass1?.ball ? Math.hypot(sPass1.ball.vx || 0, sPass1.ball.vy || 0, sPass1.ball.vz || 0) : 0;
    record('pass_action', passBallMove >= 0.4 || passSpeed >= 2.0, {
      passBallMove: +passBallMove.toFixed(3),
      passSpeed: +passSpeed.toFixed(3)
    });

    // Check 10: shoot_action + Check 13: gk_ai_reacts
    await page.evaluate(() => { if (window.__FIFA_DEBUG__?.resetMatch) window.__FIFA_DEBUG__.resetMatch(); });
    await page.waitForTimeout(200);
    const sShot0 = await getState();
    await page.evaluate(() => {
      if (window.__FIFA_DEBUG__?.triggerShot) window.__FIFA_DEBUG__.triggerShot();
    });
    const sShotImmediate = await getState();
    await page.waitForTimeout(700);
    const sShot1 = await getState();
    const shotSpeedImm = sShotImmediate?.ball ? Math.hypot(sShotImmediate.ball.vx || 0, sShotImmediate.ball.vy || 0, sShotImmediate.ball.vz || 0) : 0;
    const shotSpeedLater = sShot1?.ball ? Math.hypot(sShot1.ball.vx || 0, sShot1.ball.vy || 0, sShot1.ball.vz || 0) : 0;
    const shotDist = dist3(sShot0?.ball, sShot1?.ball);
    const shotMaxVel = Math.max(shotSpeedImm, shotSpeedLater);
    record('shoot_action', shotDist >= 1.2 || shotMaxVel >= 5.0, {
      shotDist: +shotDist.toFixed(3),
      shotSpeedImm: +shotSpeedImm.toFixed(3),
      shotSpeedLater: +shotSpeedLater.toFixed(3),
      vyImm: +(sShotImmediate?.ball?.vy ?? 0).toFixed(3)
    });

    // Check 13: gk_ai_reacts (compare GK positions over live shot + 1.5s demo ball movement)
    await page.evaluate(() => { if (window.__FIFA_DEBUG__?.setDemoMode) window.__FIFA_DEBUG__.setDemoMode(true); });
    const sGkA = await getState();
    await page.waitForTimeout(1800);
    const sGkB = await getState();
    let maxGkMove = 0;
    for (const [gA, gB] of [[sShot0?.gkPositions, sShot1?.gkPositions], [sGkA?.gkPositions, sGkB?.gkPositions]]) {
      if (Array.isArray(gA) && Array.isArray(gB)) {
        for (let i = 0; i < Math.min(gA.length, gB.length); i++) {
          maxGkMove = Math.max(maxGkMove, distXZ(gA[i], gB[i]));
        }
      }
    }
    record('gk_ai_reacts', maxGkMove >= 0.15, { maxGkMove: +maxGkMove.toFixed(3) });

    // Check 11: switch_player (KeyQ)
    await page.evaluate(() => { if (window.__FIFA_DEBUG__?.setDemoMode) window.__FIFA_DEBUG__.setDemoMode(false); });
    await page.waitForTimeout(200);
    const sSw0 = await getState();
    await page.keyboard.press('KeyQ');
    await page.waitForTimeout(200);
    const sSw1 = await getState();
    const switched = sSw0?.activePlayerId !== undefined && sSw1?.activePlayerId !== undefined && sSw0.activePlayerId !== sSw1.activePlayerId;
    record('switch_player', switched, { before: sSw0?.activePlayerId, after: sSw1?.activePlayerId });

    // Check 12: tackle_steal (KeyF + triggerTackle)
    const sTac0 = await getState();
    await page.keyboard.press('KeyF');
    const tacImmediate = await page.evaluate(() => {
      if (window.__FIFA_DEBUG__?.triggerTackle) window.__FIFA_DEBUG__.triggerTackle();
      return window.__FIFA_DEBUG__?.getState?.() || null;
    });
    await page.waitForTimeout(250);
    const sTac1 = await getState();
    const tackleOk = !hasNaNDeep(sTac1?.activePlayerPos) && !hasNaNDeep(sTac1?.ball) &&
      (Boolean(tacImmediate?.tackling) || Boolean(sTac1?.tackling) || distXZ(sTac0?.activePlayerPos, sTac1?.activePlayerPos) >= 0.05);
    record('tackle_steal', tackleOk, { tacklingImmediate: tacImmediate?.tackling, tacklingAfter: sTac1?.tackling, nanCount: sTac1?.nanCount });

    // Check 15: goal_and_reset
    await page.evaluate(() => {
      if (window.__FIFA_DEBUG__?.resetMatch) window.__FIFA_DEBUG__.resetMatch();
    });
    await page.waitForTimeout(250);
    const sGoal0 = await getState();
    const score0 = (sGoal0?.score?.[0] || 0) + (sGoal0?.score?.[1] || 0);
    await page.evaluate(() => {
      if (window.__FIFA_DEBUG__?.triggerGoalTest) window.__FIFA_DEBUG__.triggerGoalTest();
    });
    // Wait up to 4.5s for score increment and kickoff reset
    let scoreInc = false;
    let resetNearCenter = false;
    let sGoalLatest = null;
    for (let i = 0; i < 18; i++) {
      await page.waitForTimeout(250);
      sGoalLatest = await getState();
      const sc = (sGoalLatest?.score?.[0] || 0) + (sGoalLatest?.score?.[1] || 0);
      if (sc > score0) {
        scoreInc = true;
        if (sGoalLatest?.ball && Math.hypot(sGoalLatest.ball.x, sGoalLatest.ball.z) <= 6.0) {
          resetNearCenter = true;
          break;
        }
      }
    }
    record('goal_and_reset', scoreInc && resetNearCenter, {
      scoreBefore: sGoal0?.score,
      scoreAfter: sGoalLatest?.score,
      ballAfterReset: sGoalLatest?.ball,
      scoreInc,
      resetNearCenter
    });

    // Check 16: sustained_match_stability (4s demo mode, 0 NaNs, clock advancing, >=20 frames)
    await page.evaluate(() => {
      if (window.__FIFA_DEBUG__?.setDemoMode) window.__FIFA_DEBUG__.setDemoMode(true);
      window.__VERIFY_FRAMES__ = 0;
      const tick = () => {
        window.__VERIFY_FRAMES__++;
        if (window.__VERIFY_COUNTING__) requestAnimationFrame(tick);
      };
      window.__VERIFY_COUNTING__ = true;
      requestAnimationFrame(tick);
    });
    const sStab0 = await getState();
    await page.waitForTimeout(4000);
    const stabFrames = await page.evaluate(() => {
      window.__VERIFY_COUNTING__ = false;
      return window.__VERIFY_FRAMES__;
    });
    const sStab1 = await getState();
    const clockDelta = (sStab1?.clockSec ?? 0) - (sStab0?.clockSec ?? 0);
    const noNans = (sStab1?.nanCount ?? 0) === 0 && !hasNaNDeep(sStab1?.ball) && !hasNaNDeep(sStab1?.allPlayerPositions);
    record('sustained_match_stability', noNans && clockDelta > 0.5 && stabFrames >= 20, {
      clockBefore: sStab0?.clockSec,
      clockAfter: sStab1?.clockSec,
      clockDelta: +clockDelta.toFixed(2),
      framesIn4s: stabFrames,
      nanCount: sStab1?.nanCount ?? 0
    });

    // Check 1: zero_runtime_errors (evaluated last to catch any error during the entire run!)
    const fatalConsole = consoleErrors.filter((m) => !/favicon\.ico/i.test(m));
    const fatalNet = failedRequests.filter((m) => !/favicon\.ico/i.test(m));
    record('zero_runtime_errors', pageErrors.length === 0 && fatalConsole.length === 0 && fatalNet.length === 0, {
      pageErrors,
      consoleErrors: fatalConsole,
      failedRequests: fatalNet
    });

    const orderedNames = [
      'zero_runtime_errors',
      'canvas_3d_rendered',
      'stadium_and_goals',
      'players_and_gk',
      'hud_scoreboard_visible',
      'ball_physics_active',
      'move_player',
      'sprint_boost',
      'pass_action',
      'shoot_action',
      'switch_player',
      'tackle_steal',
      'gk_ai_reacts',
      'ai_players_move',
      'goal_and_reset',
      'sustained_match_stability'
    ];

    const orderedChecks = {};
    let passed = 0;
    for (const k of orderedNames) {
      orderedChecks[k] = checks[k] || { pass: false, detail: 'not executed' };
      if (orderedChecks[k].pass) passed++;
    }

    const report = {
      dir: absDir,
      passed,
      total: 16,
      checks: orderedChecks
    };
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (browser) await browser.close();
    server.close();
  }
}

const [, , dirArg, shotArg] = process.argv;
if (!dirArg) {
  console.error('Usage: node verify_fifa.mjs <contender_dir> [screenshot_out.png]');
  process.exit(2);
}
runVerification(dirArg, shotArg).catch((err) => {
  console.error(err);
  process.exit(1);
});
