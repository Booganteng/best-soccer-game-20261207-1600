// shots.js — one clear job: stage the game for its screenshots.
// Each scene is a real render of the game's own code in the browser: the
// match is put in a chosen state and frozen, so the screenshot catches the
// game's best moment. Nothing here edits or composites an image.
import { PITCH, GOAL_SECONDS } from './config.js';
import { startMatch, PHASES } from './match.js';
import { loftShot, stepBall } from './physics.js';

const CONFETTI_COLORS = ['#ffd34d', '#d92b2b', '#2456d6', '#37d67a', '#ffffff', '#f2c200'];

export function spawnConfetti(state, x, y, count) {
  state.particles = state.particles || [];
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x: x + (state.rng() - 0.5) * 260,
      y: y + (state.rng() - 0.5) * 120,
      vx: (state.rng() - 0.5) * 160,
      vy: 40 + state.rng() * 120,
      color: CONFETTI_COLORS[Math.floor(state.rng() * CONFETTI_COLORS.length)],
      life: 1.6 + state.rng() * 1.2,
    });
  }
}

function setScore(state, home, away) {
  state.score = { home, away };
}

function placePlayer(state, team, num, x, y) {
  const p = state.players.find((pl) => pl.team === team && pl.num === num);
  if (p) {
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
  }
  return p;
}

// Stage one of four scenes and freeze the match there.
// Returns true when the scene name is known.
export function applyShot(state, name) {
  startMatch(state);
  state.frozen = true;
  switch (name) {
    case 'kickoff': {
      // Both teams in formation, ball on the centre spot.
      return true;
    }
    case 'attack': {
      // A shot in flight: Garuda's striker has just hit a rising shot at
      // the Samudra goal while the keeper dives across.
      setScore(state, 1, 0);
      state.clock = 67; // 01:07 left on the clock
      state.phase = PHASES.PLAY;
      const striker = placePlayer(state, 'home', 9, 812, 298);
      placePlayer(state, 'home', 8, 700, 430);
      placePlayer(state, 'home', 4, 620, 180);
      placePlayer(state, 'away', 4, 880, 240);
      placePlayer(state, 'away', 5, 850, 470);
      placePlayer(state, 'away', 8, 760, 340);
      const keeper = placePlayer(state, 'away', 1, 988, 352);
      if (keeper) keeper.facing = Math.PI * 0.9;
      const ball = state.ball;
      ball.owner = null;
      ball.x = 872;
      ball.y = 316;
      const angle = Math.atan2(PITCH.cy - ball.y, PITCH.left + PITCH.width - ball.x);
      loftShot(ball, angle, 780, 150);
      // Step the shot forward a few frames so the frozen frame catches it
      // mid-flight: risen off the grass and closing on the goal.
      for (let i = 0; i < 8; i++) stepBall(ball, 1 / 60, PITCH);
      if (striker) striker.facing = angle;
      state.controlled = striker;
      state.crowd = 0.55;
      return true;
    }
    case 'goal': {
      // The ball is in the net, the crowd is up, confetti is falling.
      setScore(state, 2, 1);
      state.clock = 34; // 00:34 left
      state.phase = PHASES.GOAL;
      state.lastScorer = 'home';
      state.goalTimer = GOAL_SECONDS;
      state.crowd = 1;
      const ball = state.ball;
      ball.owner = null;
      ball.x = PITCH.left + PITCH.width + 18;
      ball.y = PITCH.cy + 8;
      ball.vx = 0;
      ball.vy = 0;
      const scorer = placePlayer(state, 'home', 9, 930, 300);
      if (scorer) scorer.facing = -0.4;
      placePlayer(state, 'home', 8, 880, 420);
      placePlayer(state, 'away', 1, 990, 380);
      spawnConfetti(state, PITCH.left + PITCH.width - 120, PITCH.cy, 90);
      return true;
    }
    case 'fulltime': {
      // The final whistle: the full-time panel over the final score.
      setScore(state, 2, 1);
      state.clock = 0;
      state.phase = PHASES.FULLTIME;
      state.lastScorer = 'home';
      return true;
    }
    default:
      return false;
  }
}
