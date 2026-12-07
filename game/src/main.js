// main.js — one clear job: wire the match, the input, the sound and the
// renderer together into the game loop, and own the screen flow (title,
// pause, full time, staged screenshot scenes, autopilot demo).
import { CANVAS, PITCH } from './config.js';
import { createMatch, startMatch, updateMatch, PHASES } from './match.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { decideAiMove } from './ai.js';
import { applyShot, spawnConfetti } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = CANVAS.width;
canvas.height = CANVAS.height;

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed') || (Date.now() % 100000));
const shotName = params.get('shot');
const autopilot = params.get('auto') === '1';

const state = createMatch(seed);
const renderer = createRenderer(canvas);
const input = createInput(canvas, (sx, sy) => renderer.view.toWorld(sx, sy));
const audio = createAudio();

if (shotName) {
  if (applyShot(state, shotName)) {
    state.frozen = true;
  }
} else if (autopilot) {
  startMatch(state);
}

// -- screen flow ---------------------------------------------------------
function kickOff() {
  audio.ensure();
  audio.click();
  startMatch(state);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && state.phase === PHASES.TITLE) kickOff();
  if (e.code === 'KeyR' && (state.phase === PHASES.FULLTIME || state.phase === PHASES.TITLE)) kickOff();
  if (e.code === 'KeyP' && (state.phase === PHASES.PLAY || state.phase === PHASES.KICKOFF || state.phase === PHASES.GOAL)) {
    state.paused = !state.paused;
  }
});
canvas.addEventListener('click', () => {
  if (state.phase === PHASES.TITLE) kickOff();
});

// -- autopilot: the human's player plays itself (demo / headless test) ---
// Decisions refresh every 0.45s like the AI's, so the ball is dribbled
// between decisions instead of passed every frame.
let autoDecision = null;
let autoTimer = 0;
function driveAutopilot(dt) {
  const me = state.controlled;
  if (!me || state.phase !== PHASES.PLAY) {
    input.moveX = 0;
    input.moveY = 0;
    input.sprint = false;
    return;
  }
  autoTimer -= dt;
  if (autoTimer <= 0 || !autoDecision) {
    const mates = state.players.filter((p) => p.team === 'home' && p !== me);
    const foes = state.players.filter((p) => p.team === 'away');
    autoDecision = decideAiMove(me, mates, foes, state.ball, PITCH, 'home', dt, state.rng);
    autoTimer = 0.45;
    // Fire a pass or shot once, on the fresh decision.
    if (state.ball.owner === me) {
      if (autoDecision.action === 'shoot') {
        input.shoot = true;
        input.shootPower = autoDecision.power ?? 0.7;
        input.aimX = me.x + Math.cos(autoDecision.angle) * 200;
        input.aimY = me.y + Math.sin(autoDecision.angle) * 200;
      } else if (autoDecision.action === 'pass' && autoDecision.target) {
        input.pass = true;
        input.aimX = autoDecision.target.x;
        input.aimY = autoDecision.target.y;
      }
    }
  }
  const d = autoDecision;
  const dx = d.x - me.x;
  const dy = d.y - me.y;
  const len = Math.hypot(dx, dy) || 1;
  input.moveX = len > 8 ? dx / len : 0;
  input.moveY = len > 8 ? dy / len : 0;
  input.sprint = len > 120 && state.ball.owner !== me;
}

// -- events: sound and juice ---------------------------------------------
function drainEvents() {
  for (const ev of state.events) {
    if (ev.type === 'goal') {
      audio.cheer();
      audio.whistle(false);
      audio.murmur();
      renderer.shake(7, 500);
      const gx = ev.team === 'home' ? PITCH.left + PITCH.width : PITCH.left;
      spawnConfetti(state, gx, PITCH.cy, 70);
    } else if (ev.type === 'whistle') {
      audio.whistle(state.phase === PHASES.FULLTIME);
    } else if (ev.type === 'shoot' || ev.type === 'pass' || ev.type === 'steal' || ev.type === 'trap') {
      audio.kick();
    } else if (ev.type === 'save') {
      audio.cheer();
    }
  }
  state.events.length = 0;
  audio.setMurmur(state.crowd * 0.8);
}

// -- the loop ------------------------------------------------------------
let last = performance.now();
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  const time = now / 1000;
  input.tick();
  if (!state.frozen && !state.paused) {
    if (autopilot) driveAutopilot(dt);
    updateMatch(state, input, dt);
    drainEvents();
  }
  renderer.draw(state, time, dt, input);
  input.consumeActions();
  // Autopilot debug: mirror the match state into the title so a headless
  // run can read it back without a console.
  if (autopilot) {
    document.title = `${state.phase} ${Math.ceil(state.clock)} ${state.score.home}-${state.score.away}`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug handle for headless playtests.
window.__game = { state, input };
