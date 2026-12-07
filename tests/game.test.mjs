// Tests for Garuda vs Samudra — 5-a-side soccer game logic.
// Run: node --test tests/game.test.mjs
// These tests cover the pure-logic modules (no DOM): random, physics, ai, match.
import test from 'node:test';
import assert from 'node:assert/strict';

import { mulberry32 } from '../game/src/random.js';
import {
  createBall, stepBall, kickBall, loftShot, checkGoal, keepInPitch,
  separatePlayers, BALL_RADIUS,
} from '../game/src/physics.js';
import { PITCH, MATCH_SECONDS, TEAMS } from '../game/src/config.js';
import {
  nearestToBall, choosePassTarget, keeperTarget, decideAiMove,
} from '../game/src/ai.js';
import {
  createMatch, startMatch, updateMatch, applyGoal, PHASES,
} from '../game/src/match.js';

function mkPlayer(team, role, x, y, num) {
  return {
    id: `${team}-${num}`, team, role, num, x, y, vx: 0, vy: 0,
    stamina: 100, sprinting: false, hasBall: false, speed: 0,
  };
}

// ---------- random ----------
test('random: same seed gives same sequence', () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 20; i++) assert.equal(a(), b());
});

test('random: different seeds differ', () => {
  const a = mulberry32(1);
  const b = mulberry32(2);
  assert.notEqual(a(), b());
});

test('random: values stay in [0, 1)', () => {
  const rng = mulberry32(7);
  for (let i = 0; i < 1000; i++) {
    const v = rng();
    assert.ok(v >= 0 && v < 1, `out of range: ${v}`);
  }
});

// ---------- physics ----------
test('physics: friction slows a rolling ball to rest', () => {
  const ball = createBall(PITCH.cx, PITCH.cy);
  kickBall(ball, 0, 400); // straight right, 400 px/s
  let speed = 0;
  for (let i = 0; i < 600; i++) { // 10s at 60fps
    stepBall(ball, 1 / 60, PITCH);
    speed = Math.hypot(ball.vx, ball.vy);
  }
  assert.ok(speed < 5, `ball should nearly stop, speed=${speed}`);
});

test('physics: kick aims the ball along the angle', () => {
  const ball = createBall(500, 300);
  kickBall(ball, Math.PI / 2, 300); // straight down
  assert.ok(Math.abs(ball.vx) < 0.01);
  assert.ok(ball.vy > 299 && ball.vy < 301);
});

test('physics: ball bounces off the top touchline', () => {
  const ball = createBall(PITCH.cx, PITCH.top + 5);
  ball.vy = -300;
  stepBall(ball, 1 / 60, PITCH);
  assert.ok(ball.vy > 0, 'should bounce back down');
  assert.ok(ball.y >= PITCH.top + BALL_RADIUS - 0.5);
});

test('physics: ball crossing the goal mouth counts as a goal', () => {
  const ball = createBall(PITCH.left - 5, PITCH.cy);
  ball.vx = -200;
  const goal = checkGoal(ball, PITCH);
  assert.equal(goal, 'away'); // left goal belongs to the away defence: home scores... see note
});

test('physics: ball crossing outside the mouth bounces, no goal', () => {
  const ball = createBall(PITCH.left - 5, PITCH.top + 10);
  ball.vx = -200;
  assert.equal(checkGoal(ball, PITCH), null);
  stepBall(ball, 1 / 60, PITCH);
  assert.ok(ball.vx > 0, 'should bounce off the goal line outside the mouth');
});

test('physics: lofted shot rises then lands', () => {
  const ball = createBall(500, 300);
  loftShot(ball, 0, 500, 140);
  assert.ok(ball.z > 0, 'ball should be airborne');
  assert.ok(ball.vz > 0, 'rising at first');
  let landed = false;
  for (let i = 0; i < 300; i++) {
    stepBall(ball, 1 / 60, PITCH);
    if (ball.z === 0 && i > 5) { landed = true; break; }
  }
  assert.ok(landed, 'ball must land within 5s');
});

test('physics: players do not overlap after separation', () => {
  const a = mkPlayer('home', 'FW', 500, 300, 9);
  const b = mkPlayer('away', 'DF', 505, 300, 4);
  separatePlayers([a, b]);
  const d = Math.hypot(a.x - b.x, a.y - b.y);
  assert.ok(d >= 24 - 0.01, `players pushed apart, d=${d}`);
});

// ---------- ai ----------
test('ai: nearestToBall picks the closest teammate', () => {
  const ball = { x: 500, y: 300 };
  const team = [
    mkPlayer('home', 'FW', 100, 100, 9),
    mkPlayer('home', 'MF', 480, 310, 8),
    mkPlayer('home', 'DF', 900, 600, 4),
  ];
  assert.equal(nearestToBall(team, ball).num, 8);
});

test('ai: pass target is the teammate most aligned with the aim', () => {
  const passer = mkPlayer('home', 'MF', 500, 300, 8);
  const mates = [
    mkPlayer('home', 'FW', 800, 300, 9), // straight ahead
    mkPlayer('home', 'FW', 500, 100, 10), // to the side
    mkPlayer('home', 'DF', 200, 300, 4), // behind
  ];
  const target = choosePassTarget(passer, mates, { x: 900, y: 300 });
  assert.equal(target.num, 9);
});

test('ai: keeper tracks the ball along the goal line', () => {
  const keeper = mkPlayer('home', 'GK', PITCH.left + 30, PITCH.cy, 1);
  const t1 = keeperTarget(keeper, { x: 800, y: 200 }, PITCH, 'home');
  const t2 = keeperTarget(keeper, { x: 800, y: 500 }, PITCH, 'home');
  assert.ok(t1.y < PITCH.cy && t2.y > PITCH.cy, 'keeper mirrors ball height');
  assert.ok(t1.x < PITCH.left + 80 && t2.x < PITCH.left + 80, 'keeper stays near goal');
});

test('ai: outfield AI chases the loose ball when closest', () => {
  const me = mkPlayer('away', 'MF', 480, 300, 8);
  const mates = [mkPlayer('away', 'FW', 900, 100, 9)];
  const ball = { x: 500, y: 300, vx: 0, vy: 0 };
  const move = decideAiMove(me, mates, [], ball, PITCH, 'away', 0.016);
  const d = Math.hypot(move.x - ball.x, move.y - ball.y);
  const myD = Math.hypot(me.x - ball.x, me.y - ball.y);
  assert.ok(d < myD, 'AI should move toward the ball');
});

// ---------- match ----------
test('match: full lifecycle title -> kickoff -> play -> goal -> kickoff -> fulltime', () => {
  const m = createMatch(1234);
  assert.equal(m.phase, PHASES.TITLE);
  startMatch(m);
  assert.equal(m.phase, PHASES.KICKOFF);
  assert.equal(m.clock, MATCH_SECONDS);
  // kickoff countdown ticks into play
  updateMatch(m, {}, 0.6);
  updateMatch(m, {}, 0.6);
  assert.equal(m.phase, PHASES.PLAY);
  // clock runs down only in play
  const before = m.clock;
  updateMatch(m, {}, 1);
  assert.ok(m.clock < before);
  // a goal
  applyGoal(m, 'home');
  assert.equal(m.score.home, 1);
  assert.equal(m.phase, PHASES.GOAL);
  updateMatch(m, {}, 1);
  updateMatch(m, {}, 1);
  updateMatch(m, {}, 1.5);
  assert.equal(m.phase, PHASES.KICKOFF, 'celebration ends in a fresh kickoff');
  assert.equal(m.score.home, 1, 'score survives the reset');
  // run the clock out
  m.clock = 0.5;
  m.phase = PHASES.PLAY;
  updateMatch(m, {}, 1);
  assert.equal(m.phase, PHASES.FULLTIME);
});

test('match: clock does not run on the title screen', () => {
  const m = createMatch(99);
  updateMatch(m, {}, 5);
  assert.equal(m.clock, MATCH_SECONDS);
});

test('match: teams and names are original', () => {
  assert.equal(TEAMS.home.name, 'Garuda FC');
  assert.equal(TEAMS.away.name, 'Samudra FC');
  assert.notEqual(TEAMS.home.color, TEAMS.away.color);
});

test('match: kickoff resets players to formation spots', () => {
  const m = createMatch(5);
  startMatch(m);
  const spots = m.players.map((p) => `${p.x},${p.y}`).join('|');
  updateMatch(m, {}, 1.2); // into play
  // scatter everyone far away
  for (const p of m.players) { p.x = 10; p.y = 10; }
  applyGoal(m, 'away');
  updateMatch(m, {}, 4);
  assert.equal(m.phase, PHASES.KICKOFF);
  const spots2 = m.players.map((p) => `${p.x},${p.y}`).join('|');
  assert.equal(spots2, spots, 'kickoff restores formation spots');
});
