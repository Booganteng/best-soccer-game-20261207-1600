// Full-match simulation: drive both teams with the AI (the human's player
// uses the same autopilot the browser demo uses) and prove the match
// produces goals, ends on time, and never leaves the pitch or goes NaN.
// Run: node --test tests/simulate.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import { PITCH } from '../game/src/config.js';
import { createMatch, startMatch, updateMatch, PHASES } from '../game/src/match.js';
import { decideAiMove } from '../game/src/ai.js';

let autoDecision = null;
let autoTimer = 0;
function autopilotInput(state, dt) {
  const input = { moveX: 0, moveY: 0, sprint: false };
  const me = state.controlled;
  if (!me || state.phase !== PHASES.PLAY) return input;
  autoTimer -= dt;
  if (autoTimer <= 0 || !autoDecision) {
    const mates = state.players.filter((p) => p.team === 'home' && p !== me);
    const foes = state.players.filter((p) => p.team === 'away');
    autoDecision = decideAiMove(me, mates, foes, state.ball, PITCH, 'home', dt, state.rng);
    autoTimer = 0.45;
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
  return input;
}

function playFullMatch(seed) {
  const state = createMatch(seed);
  autoDecision = null;
  autoTimer = 0;
  startMatch(state);
  const dt = 1 / 60;
  let steps = 0;
  let goals = 0;
  let lastTotal = 0;
  while (state.phase !== PHASES.FULLTIME && steps < 60 * 200) {
    const input = autopilotInput(state, dt);
    updateMatch(state, input, dt);
    const total = state.score.home + state.score.away;
    if (total > lastTotal) {
      goals += total - lastTotal;
      lastTotal = total;
    }
    steps += 1;
    assert.ok(
      state.players.every((p) => !Number.isNaN(p.x) && !Number.isNaN(p.y)),
      `NaN player at step ${steps}`,
    );
    assert.ok(!Number.isNaN(state.ball.x) && !Number.isNaN(state.ball.y), 'NaN ball');
  }
  assert.equal(state.phase, PHASES.FULLTIME, 'match must end in full time');
  assert.ok(state.clock === 0, 'clock must reach zero');
  assert.ok(
    state.players.every((p) => p.x >= -1 && p.x <= 1051 && p.y >= -1 && p.y <= 681),
    'every player stays on the pitch',
  );
  return { score: state.score, goals, steps };
}

test('simulation: a full match ends and produces goals', () => {
  const seeds = [7, 21, 42, 99];
  let totalGoals = 0;
  const scores = [];
  for (const seed of seeds) {
    const r = playFullMatch(seed);
    scores.push(`${r.score.home}-${r.score.away}`);
    totalGoals += r.goals;
  }
  console.log('    simulated scores:', scores.join(', '));
  assert.ok(totalGoals >= 3, `expected >= 3 goals across 4 matches, got ${totalGoals}`);
});
