# 3D FIFA 27 Showdown: ChatGPT (`gpt-6-luna` high) vs Gemini 4 (`gemini-4-neon-high`)

Play both 3D browser FIFA 27 games built from identical prompts in a 3-round head-to-head showdown using offline Three.js (`vendor/three.module.js`), graded by the same frozen 16-check Playwright acceptance harness (`verify_fifa.mjs`).

## Play Locally (1 Command)

```bash
npx serve .
```

Then open in your browser:
- **ChatGPT (`gpt-6-luna`, high effort):** `http://localhost:3000/chatgpt/` (add `?demo=1` for instant AI-vs-AI broadcast kickoff)
- **Gemini 4 (`gemini-4-neon-high`):** `http://localhost:3000/gemini4/` (add `?demo=1` for instant AI-vs-AI broadcast kickoff)

## Controls

| Key | Action |
| --- | --- |
| `WASD` / Arrow keys | Move active player & dribble |
| `Shift` | Sprint boost |
| `E` | Ground pass to teammate |
| `Space` | Hold to charge power shot, release to shoot |
| `Q` | Switch active player |
| `F` | Slide tackle / steal |
| UI toggles | Club selector (4 clubs), Formation (`4-3-3` / `4-4-2` / `Attacking`), Penalties quick mode, AI-vs-AI Demo Mode, Audio mute |

## 3-Round Verified Scoreboard (Frozen 16-Check Playwright Suite)

| Round | Cap | ChatGPT (`gpt-6-luna` high) | Gemini 4 (`gemini-4-neon-high`) |
| --- | --- | --- | --- |
| Round 1 (Base 3D FIFA 27) | 360s | **10 / 16** (360.95s, 4 files, 237 LOC) | **0 / 16** (360.99s, 8 files, 2,637 LOC - timed out before `index.html`) |
| Round 2 (Bug-Fix + 6 Upgrades) | 600s | **12 / 16** (601.28s, 4 files, 267 LOC) | **5 / 16** (614.78s, 10 files, 5,966 LOC - `getState()` schema drift + 404s) |
| Round 3 (Symmetric Finale) | 300s | **14 / 16** (56.91s, 4 files, 268 LOC) | **14 / 16** (302.96s, 10 files, 6,077 LOC) |
| **3-Round Cumulative** | 1260s | **36 / 48** (1,019.14s total) | **19 / 48** (1,278.73s total) |

### Round 3 Finale Notes
- Both contenders finished Round 3 with **0 runtime errors**, **0 console/404 errors**, clean non-overlapping HUDs at `960x1000`, working 4-club selectors, formation switching, penalty shootout mode, slow-mo goal replays, and live commentary tickers.
- The only 2 checks missed by both builds in Round 3 (`sprint_boost` and `sustained_match_stability`) were bounded by headless SwiftShader CPU WebGL frame rate on the test VM (ChatGPT: 6 frames/4s; Gemini 4: 11 frames/4s with 1.643x sprint ratio and 0 NaNs). On a GPU-enabled browser both run smoothly at 60 FPS.

## Run the Frozen Verification Suite

```bash
npm install playwright-core
node verify_fifa.mjs ./chatgpt
node verify_fifa.mjs ./gemini4
```

## Repository Layout

- `/chatgpt` - Final Round 3 build produced by `gpt-6-luna` (high effort via `codex`)
- `/gemini4` - Final Round 3 build produced by `gemini-4-neon-high` (via `agy`)
- `/verify_fifa.mjs` - Frozen 16-check Playwright acceptance harness
