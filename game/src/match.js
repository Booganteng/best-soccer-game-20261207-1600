// match.js — one clear job: the match state machine.
// Title -> kickoff -> play -> goal -> kickoff ... -> full time.
// Owns the clock, the score, possession, tackling, stamina and control
// switching. Rendering, input devices and sound live in other files.
import {
  PITCH, TEAMS, MATCH_SECONDS, KICKOFF_SECONDS, GOAL_SECONDS,
  PLAYER, BALL, AI,
} from './config.js';
import { mulberry32 } from './random.js';
import {
  createBall, stepBall, kickBall, loftShot, checkGoal, keepInPitch,
  separatePlayers, movePlayerToward,
} from './physics.js';
import { nearestToBall, choosePassTarget, decideAiMove } from './ai.js';

export const PHASES = {
  TITLE: 'title',
  KICKOFF: 'kickoff',
  PLAY: 'play',
  GOAL: 'goal',
  FULLTIME: 'fulltime',
};

// Formation spots (world coords). Home defends the left goal, attacks right;
// away mirrors across the centre line. Deterministic, so a kickoff reset
// always restores exactly these spots.
const FORMATION = {
  home: [
    { role: 'GK', num: 1, x: 46, y: 340 },
    { role: 'DF', num: 4, x: 255, y: 195 },
    { role: 'DF', num: 5, x: 255, y: 485 },
    { role: 'MF', num: 8, x: 430, y: 340 },
    { role: 'FW', num: 9, x: 525, y: 340 },
  ],
  away: [
    { role: 'GK', num: 1, x: 1004, y: 340 },
    { role: 'DF', num: 4, x: 795, y: 195 },
    { role: 'DF', num: 5, x: 795, y: 485 },
    { role: 'MF', num: 8, x: 620, y: 340 },
    { role: 'FW', num: 9, x: 615, y: 400 },
  ],
};

function makePlayer(teamKey, spot) {
  return {
    id: `${teamKey}-${spot.num}`,
    team: teamKey,
    role: spot.role,
    num: spot.num,
    x: spot.x,
    y: spot.y,
    vx: 0,
    vy: 0,
    speed: 0,
    stamina: PLAYER.staminaMax,
    sprinting: false,
    homeBase: { x: spot.x, y: spot.y },
    facing: teamKey === 'home' ? 0 : Math.PI,
    aiTimer: 0,
    decision: null,
    tackleTimer: 0,
  };
}

export function createMatch(seed) {
  const players = [];
  for (const spot of FORMATION.home) players.push(makePlayer('home', spot));
  for (const spot of FORMATION.away) players.push(makePlayer('away', spot));
  const state = {
    seed,
    rng: mulberry32(seed),
    phase: PHASES.TITLE,
    clock: MATCH_SECONDS,
    score: { home: 0, away: 0 },
    players,
    ball: createBall(PITCH.cx, PITCH.cy),
    controlled: players.find((p) => p.team === 'home' && p.role === 'FW'),
    kickoffTeam: 'home',
    kickoffTimer: 0,
    goalTimer: 0,
    crowd: 0, // 0..1 crowd excitement (jumps on a goal, then fades)
    events: [], // { type: 'goal'|'whistle'|'save'|'kickoff', ... } for sound/UI
    lastScorer: null,
  };
  return state;
}

export function teamPlayers(state, teamKey) {
  return state.players.filter((p) => p.team === teamKey);
}

// Put everyone on their formation spots and give the kickoff team's
// forward the ball at the centre spot.
export function resetKickoff(state, kickoffTeam) {
  state.kickoffTeam = kickoffTeam;
  for (const p of state.players) {
    const spot = FORMATION[p.team].find((s) => s.num === p.num && s.role === p.role);
    p.x = spot.x;
    p.y = spot.y;
    p.vx = 0;
    p.vy = 0;
    p.speed = 0;
    p.stamina = PLAYER.staminaMax;
    p.sprinting = false;
    p.facing = p.team === 'home' ? 0 : Math.PI;
    p.aiTimer = 0;
    p.decision = null;
    p.tackleTimer = 0;
  }
  const taker = state.players.find(
    (p) => p.team === kickoffTeam && p.role === 'FW',
  );
  state.ball = createBall(PITCH.cx, PITCH.cy);
  state.ball.owner = taker;
  state.controlled =
    kickoffTeam === 'home'
      ? taker
      : teamPlayers(state, 'home').find((p) => p.role === 'FW');
  state.kickoffTimer = KICKOFF_SECONDS;
  state.phase = PHASES.KICKOFF;
}

// Start (or restart) a match from the title / full-time screen.
export function startMatch(state) {
  state.score = { home: 0, away: 0 };
  state.clock = MATCH_SECONDS;
  state.crowd = 0;
  state.events = [];
  state.lastScorer = null;
  resetKickoff(state, 'home');
  state.events.push({ type: 'whistle' });
}

// A goal was scored by `teamKey`: count it, celebrate, then kick off again
// with the conceding team taking the restart.
export function applyGoal(state, teamKey) {
  state.score[teamKey] += 1;
  state.lastScorer = teamKey;
  state.phase = PHASES.GOAL;
  state.goalTimer = GOAL_SECONDS;
  state.crowd = 1;
  state.ball.owner = null;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.events.push({ type: 'goal', team: teamKey });
}

// --- possession helpers -------------------------------------------------

function teamOf(state, teamKey) {
  return state.players.filter((p) => p.team === teamKey);
}

// Who controls the human's player: the ball's owner when we have it, else
// the nearest outfield player to the ball. Never the goalkeeper.
function updateControl(state) {
  const home = teamOf(state, 'home').filter((p) => p.role !== 'GK');
  const owner = state.ball.owner;
  if (owner && owner.team === 'home' && owner.role !== 'GK') {
    state.controlled = owner;
    return;
  }
  if (!owner) {
    const near = nearestToBall(home, state.ball);
    if (near) state.controlled = near;
  }
}

// A pass: the ball leaves its owner toward a teammate, leading their run.
function doPass(state, passer, aim) {
  const mates = teamOf(state, passer.team).filter(
    (p) => p !== passer && p.role !== 'GK',
  );
  const target = choosePassTarget(passer, mates, aim);
  const ball = state.ball;
  ball.owner = null;
  if (target) {
    // Lead the runner a little, and scale the pace to the distance: a
    // short pass arrives soft enough to trap, a long one still travels.
    const lead = 0.12;
    const tx = target.x + target.vx * lead;
    const ty = target.y + target.vy * lead;
    const dist = Math.hypot(tx - ball.x, ty - ball.y);
    const speed = Math.max(280, Math.min(BALL.passSpeed, dist * 1.7));
    const angle = Math.atan2(ty - ball.y, tx - ball.x);
    kickBall(ball, angle, speed);
  } else {
    const angle = Math.atan2(aim.y - ball.y, aim.x - ball.x);
    kickBall(ball, angle, BALL.passSpeed);
  }
  state.events.push({ type: 'pass' });
}

// A shot: a rising ball toward the aim point, power 0..1.
function doShoot(state, shooter, aim, power) {
  const ball = state.ball;
  ball.owner = null;
  const angle = Math.atan2(aim.y - ball.y, aim.x - ball.x);
  const speed = BALL.shotMinSpeed + (BALL.shotMaxSpeed - BALL.shotMinSpeed) * power;
  loftShot(ball, angle, speed, BALL.shotLoft * (0.4 + 0.6 * power));
  state.events.push({ type: 'shoot' });
}

// --- per-tick updates ---------------------------------------------------

function updateStamina(p, sprinting, dt) {
  if (sprinting) {
    p.stamina = Math.max(0, p.stamina - PLAYER.sprintDrain * dt);
  } else {
    p.stamina = Math.min(
      PLAYER.staminaMax,
      p.stamina + PLAYER.staminaRegen * dt,
    );
  }
  p.sprinting = sprinting;
}

function playerSpeed(p, sprinting) {
  const tired = p.stamina < PLAYER.tiredBelow;
  let speed = p.role === 'GK' ? PLAYER.keeperSpeed : PLAYER.aiSpeed;
  if (sprinting && !tired) speed = PLAYER.sprintSpeed;
  if (tired) speed *= 0.85;
  return speed;
}

function updateHuman(state, input, dt) {
  const me = state.controlled;
  if (!me) return;
  const mx = input.moveX || 0;
  const my = input.moveY || 0;
  const moving = Math.hypot(mx, my) > 0.01;
  const wantSprint = !!input.sprint && moving;
  const speed = playerSpeed(me, wantSprint);
  if (moving) {
    const len = Math.hypot(mx, my);
    const k = Math.min(1, PLAYER.accel * dt);
    me.vx += ((mx / len) * speed - me.vx) * k;
    me.vy += ((my / len) * speed - me.vy) * k;
    me.facing = Math.atan2(my, mx);
  } else {
    me.vx *= 0.8;
    me.vy *= 0.8;
  }
  me.x += me.vx * dt;
  me.y += me.vy * dt;
  me.speed = Math.hypot(me.vx, me.vy);
  updateStamina(me, wantSprint, dt);

  // Ball actions, only with the ball at our feet.
  if (state.ball.owner === me) {
    const aim = { x: input.aimX ?? me.x + 200, y: input.aimY ?? me.y };
    if (input.shoot) {
      doShoot(state, me, aim, input.shootPower ?? 0.7);
    } else if (input.pass) {
      doPass(state, me, aim);
    }
  }
}

function updateAiPlayer(state, p, dt) {
  const ball = state.ball;
  p.aiTimer -= dt;
  if (p.aiTimer <= 0 || !p.decision) {
    const mates = teamOf(state, p.team).filter((m) => m !== p);
    const foes = teamOf(state, p.team === 'home' ? 'away' : 'home');
    p.decision = decideAiMove(p, mates, foes, state.ball, PITCH, p.team, dt, state.rng);
    // The ball carrier commits to a dribble for half a second instead of
    // re-deciding every tick — otherwise the ball ping-pongs.
    p.aiTimer = ball.owner === p ? 0.45 : AI.reaction;
  }
  const d = p.decision;
  // Act on the ball when the decision says so.
  if (ball.owner === p && d.action === 'shoot') {
    doShoot(state, p, { x: ball.x + Math.cos(d.angle) * 100, y: ball.y + Math.sin(d.angle) * 100 }, d.power ?? 0.7);
    return;
  }
  if (ball.owner === p && d.action === 'pass' && d.target) {
    doPass(state, p, { x: d.target.x, y: d.target.y });
    return;
  }
  const sprinting = ball.owner !== p && Math.hypot(d.x - p.x, d.y - p.y) > 60;
  let speed = playerSpeed(p, sprinting && p.stamina > PLAYER.tiredBelow);
  // A keeper dives at full stretch for an incoming shot.
  if (p.role === 'GK' && !ball.owner) {
    const shotSpeed = Math.hypot(ball.vx || 0, ball.vy || 0);
    const towardOwn = p.team === 'home' ? (ball.vx || 0) < 0 : (ball.vx || 0) > 0;
    if (shotSpeed > 380 && towardOwn) speed = 330;
  }
  // The ball carrier gets a step on the chasers, so attacks develop
  // instead of dying in a midfield scrum.
  if (ball.owner === p) speed = Math.max(speed, 232);
  movePlayerToward(p, d.x, d.y, speed, dt);
  if (Math.hypot(p.vx, p.vy) > 20) p.facing = Math.atan2(p.vy, p.vx);
  updateStamina(p, sprinting, dt);
}

function updatePossession(state, dt) {
  const ball = state.ball;
  // Carry the ball with its owner, a step ahead in their facing direction.
  if (ball.owner) {
    const o = ball.owner;
    ball.x = o.x + Math.cos(o.facing) * BALL.dribbleOffset;
    ball.y = o.y + Math.sin(o.facing) * BALL.dribbleOffset;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    // Tackle: an opponent glued to the carrier steals it.
    const foes = teamOf(state, o.team === 'home' ? 'away' : 'home');
    for (const foe of foes) {
      const d = Math.hypot(foe.x - o.x, foe.y - o.y);
      if (d < PLAYER.tackleRange) {
        foe.tackleTimer += dt;
        if (foe.tackleTimer >= PLAYER.tackleTime) {
          ball.owner = foe;
          foe.tackleTimer = 0;
          foe.aiTimer = 0.45;
          state.events.push({ type: 'steal' });
          updateControl(state);
          return;
        }
      } else {
        foe.tackleTimer = 0;
      }
    }
    return;
  }
  // Loose ball: trap it when it rolls slowly past a player.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed < PLAYER.trapSpeed) {
    let best = null;
    let bestD = Infinity;
    for (const p of state.players) {
      const d = Math.hypot(p.x - ball.x, p.y - ball.y);
      if (d < PLAYER.controlRadius && d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (best) {
      ball.owner = best;
      ball.vx = 0;
      ball.vy = 0;
      // A fresh trap gets a dribble window before the next decision.
      best.aiTimer = 0.45;
      state.events.push({ type: 'trap' });
      updateControl(state);
    }
  }
}

// A keeper smothering a fast shot: deflect it wide.
function updateKeeperSaves(state) {
  const ball = state.ball;
  if (ball.owner) return;
  const speed = Math.hypot(ball.vx, ball.vy);
  // Only a low, fast ball can be smothered; a rising shot beats the hands.
  if (speed < 380 || ball.z > 12) return;
  for (const gk of state.players.filter((p) => p.role === 'GK')) {
    const d = Math.hypot(gk.x - ball.x, gk.y - ball.y);
    if (d < 18) {
      const away = gk.team === 'home' ? 1 : -1;
      const angle = Math.atan2(ball.y - PITCH.cy, ball.x - PITCH.cx) + away * 0.7;
      kickBall(ball, angle, 300);
      state.events.push({ type: 'save' });
      return;
    }
  }
}

function updatePlay(state, input, dt) {
  state.clock = Math.max(0, state.clock - dt);
  updateHuman(state, input, dt);
  for (const p of state.players) {
    if (p === state.controlled) continue;
    updateAiPlayer(state, p, dt);
  }
  for (const p of state.players) keepInPitch(p, PITCH);
  separatePlayers(state.players);
  stepBall(state.ball, dt, PITCH);
  updatePossession(state, dt);
  updateKeeperSaves(state);
  updateControl(state);
  state.crowd = Math.max(0, state.crowd - 0.55 * dt);

  const goal = checkGoal(state.ball, PITCH);
  if (goal) {
    applyGoal(state, goal);
    return;
  }
  if (state.clock <= 0) {
    state.phase = PHASES.FULLTIME;
    state.events.push({ type: 'whistle' });
  }
}

// Advance the match by dt seconds. `input` is the human's control state
// ({ moveX, moveY, sprint, pass, shoot, shootPower, aimX, aimY }).
// Long steps are split into 50ms substeps so physics and timers stay
// stable no matter how the caller drives the loop.
export function updateMatch(state, input, dt) {
  let remaining = dt;
  let guard = 0;
  while (remaining > 0 && guard < 400) {
    const step = Math.min(remaining, 0.05);
    remaining -= step;
    guard += 1;
    updateStep(state, input || {}, step);
  }
}

function updateStep(state, input, dt) {
  switch (state.phase) {
    case PHASES.TITLE:
      break;
    case PHASES.KICKOFF:
      state.kickoffTimer -= dt;
      if (state.kickoffTimer <= 0) state.phase = PHASES.PLAY;
      break;
    case PHASES.PLAY:
      updatePlay(state, input || {}, dt);
      break;
    case PHASES.GOAL:
      state.goalTimer -= dt;
      state.crowd = Math.max(0.55, state.crowd - 0.2 * dt);
      if (state.goalTimer <= 0) {
        const conceding = state.lastScorer === 'home' ? 'away' : 'home';
        resetKickoff(state, conceding);
      }
      break;
    case PHASES.FULLTIME:
      break;
    default:
      break;
  }
}
