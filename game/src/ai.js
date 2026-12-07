// ai.js — one clear job: what the computer-controlled players do.
// Pure decisions (no DOM): given the world, return where to run and what
// to do with the ball. The match state machine executes the decision.
import { AI, PITCH } from './config.js';

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function attackDir(teamKey) {
  return teamKey === 'home' ? 1 : -1;
}

function goalCentre(teamKey) {
  // The goal the team attacks.
  return teamKey === 'home'
    ? { x: PITCH.left + PITCH.width, y: PITCH.cy }
    : { x: PITCH.left, y: PITCH.cy };
}

function ownGoalCentre(teamKey) {
  return teamKey === 'home'
    ? { x: PITCH.left, y: PITCH.cy }
    : { x: PITCH.left + PITCH.width, y: PITCH.cy };
}

// The teammate closest to the ball.
export function nearestToBall(team, ball) {
  let best = null;
  let bestD = Infinity;
  for (const p of team) {
    const d = dist(p, ball);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

// The teammate best placed to receive a pass aimed at `aim` (a point):
// most aligned with the aim direction, preferring nearer teammates.
export function choosePassTarget(passer, mates, aim) {
  const ax = aim.x - passer.x;
  const ay = aim.y - passer.y;
  const aLen = Math.hypot(ax, ay) || 1;
  let best = null;
  let bestScore = -Infinity;
  for (const m of mates) {
    const dx = m.x - passer.x;
    const dy = m.y - passer.y;
    const d = Math.hypot(dx, dy) || 1;
    const alignment = (dx * ax + dy * ay) / (d * aLen);
    const score = alignment - d / 1500;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

// Where the keeper should stand: on the goal line, mirroring the ball's
// height (clamped to the mouth), rushing out when the ball gets close —
// and diving at a fast shot's crossing point when one is incoming.
export function keeperTarget(keeper, ball, pitch, teamKey) {
  const own = ownGoalCentre(teamKey);
  const dir = teamKey === 'home' ? 1 : -1; // out of the goal, onto the pitch
  const halfMouth = pitch.goalWidth / 2;
  // A fast ball flying at our goal: dive for where it crosses the line.
  if (!ball.owner) {
    const speed = Math.hypot(ball.vx || 0, ball.vy || 0);
    const towardOwn = teamKey === 'home' ? (ball.vx || 0) < 0 : (ball.vx || 0) > 0;
    if (speed > 380 && towardOwn && Math.abs(ball.vx || 0) > 50) {
      const t = Math.abs(ball.x - own.x) / Math.abs(ball.vx);
      const crossY = ball.y + (ball.vy || 0) * t;
      return {
        x: own.x + dir * (AI.keeperLine + 24),
        y: Math.max(
          pitch.cy - halfMouth + 10,
          Math.min(pitch.cy + halfMouth - 10, crossY),
        ),
      };
    }
  }
  let x = own.x + dir * AI.keeperLine;
  const y = Math.max(
    pitch.cy - halfMouth + 24,
    Math.min(pitch.cy + halfMouth - 24, ball.y),
  );
  const ballDist = Math.abs(ball.x - own.x);
  if (ballDist < AI.keeperRush) {
    // Rush out toward the ball, up to 70px off the line.
    const rush = Math.min(70, AI.keeperRush - ballDist);
    x = own.x + dir * (AI.keeperLine + rush);
  }
  return { x, y };
}

// Decide one AI player's move for this tick.
// Returns { x, y, action, target, angle, power } where action is one of
// 'move' | 'shoot' | 'pass'. The match executes shoot/pass; 'move' just runs.
export function decideAiMove(me, mates, opponents, ball, pitch, teamKey, dt, rng) {
  const dir = attackDir(teamKey);
  const goal = goalCentre(teamKey);
  const owner = ball.owner || null;

  // --- goalkeeper: always guard the line ---
  if (me.role === 'GK') {
    const t = keeperTarget(me, ball, pitch, teamKey);
    return { x: t.x, y: t.y, action: 'move' };
  }

  // --- I have the ball: shape the move ---
  if (owner === me) {
    const goalD = dist(me, goal);
    const angleToGoal = Math.atan2(goal.y - me.y, goal.x - me.x);
    // Shoot only when the goal lies roughly upfield (within ~63 degrees of
    // the direction we attack), so the AI does not shoot backwards.
    const attackAngle = dir > 0 ? 0 : Math.PI;
    let offAttack = angleToGoal - attackAngle;
    while (offAttack > Math.PI) offAttack -= 2 * Math.PI;
    while (offAttack < -Math.PI) offAttack += 2 * Math.PI;
    const nearestFoe = opponents.length
      ? Math.min(...opponents.map((o) => dist(o, me)))
      : Infinity;
    // Shoot when close and roughly facing the goal — at the far corner,
    // away from the keeper, not at the centre where they stand.
    if (goalD < AI.shootRange && Math.abs(offAttack) < 1.1) {
      const keeper = opponents.find((o) => o.role === 'GK');
      const corners = [
        { x: goal.x, y: PITCH.cy - PITCH.goalWidth / 2 + 16 },
        { x: goal.x, y: PITCH.cy + PITCH.goalWidth / 2 - 16 },
      ];
      const corner = keeper
        ? corners.reduce((a, b) =>
            Math.abs(a.y - keeper.y) > Math.abs(b.y - keeper.y) ? a : b)
        : corners[0];
      const cornerAngle = Math.atan2(corner.y - me.y, corner.x - me.x);
      const wobble = (rng ? rng() - 0.5 : 0) * 0.1;
      return {
        x: goal.x, y: goal.y, action: 'shoot',
        angle: cornerAngle + wobble,
        power: 0.7 + (rng ? rng() * 0.3 : 0.15),
      };
    }
    // Pressed hard: sometimes beat the marker with a sidestep instead of
    // passing, so attacks can develop instead of going backwards.
    if (nearestFoe < AI.passPressure && mates.length) {
      const sidestep = rng ? rng() < 0.45 : false;
      if (sidestep) {
        const side = (rng() < 0.5 ? -1 : 1) * 130;
        return {
          x: me.x + dir * 70,
          y: me.y + side,
          action: 'move',
        };
      }
      const aim = { x: me.x + dir * 300, y: me.y };
      const target = choosePassTarget(me, mates, aim);
      if (target) return { x: me.x, y: me.y, action: 'pass', target };
    }
    // A marker ahead blocks the straight run: dribble around their far side
    // instead of running into the wall.
    if (nearestFoe < 80 && opponents.length) {
      const foe = opponents.reduce((a, b) =>
        dist(a, me) < dist(b, me) ? a : b);
      const foeAhead = (foe.x - me.x) * dir > 0;
      if (foeAhead) {
        const around = me.y > foe.y ? 130 : -130;
        return {
          x: me.x + dir * 90,
          y: me.y + around,
          action: 'move',
        };
      }
    }
    // Otherwise dribble upfield, drifting toward the goal.
    return {
      x: me.x + dir * 140,
      y: me.y + (goal.y - me.y) * 0.25,
      action: 'move',
    };
  }

  // --- a teammate has the ball: find space upfield ---
  if (owner && owner.team === teamKey) {
    const base = me.homeBase || { x: me.x, y: me.y };
    return {
      x: base.x + (ball.x - base.x) * 0.28 + dir * 60,
      y: base.y + (ball.y - base.y) * 0.28,
      action: 'move',
    };
  }

  // --- the opponents have it: press or mark goal-side ---
  if (owner && owner.team !== teamKey) {
    const team = [me, ...mates];
    const sorted = [...team].sort((a, b) => dist(a, ball) - dist(b, ball));
    const pressers = sorted.slice(0, AI.pressCount);
    if (pressers.includes(me)) {
      // Chase the carrier, aiming a step ahead of them.
      return {
        x: owner.x + (owner.vx || 0) * 0.15,
        y: owner.y + (owner.vy || 0) * 0.15,
        action: 'move',
      };
    }
    // Mark goal-side: between the ball and our goal, spread by role —
    // but step up and engage when the carrier gets close to the box.
    const own = ownGoalCentre(teamKey);
    if (dist(me, owner) < 130) {
      return {
        x: owner.x + (owner.vx || 0) * 0.1,
        y: owner.y + (owner.vy || 0) * 0.1,
        action: 'move',
      };
    }
    const t = 0.45 + (me.num % 3) * 0.12;
    return {
      x: ball.x + (own.x - ball.x) * t,
      y: ball.y + (own.y - ball.y) * t,
      action: 'move',
    };
  }

  // --- loose ball: the nearest player chases, the rest hold shape ---
  const team = [me, ...mates];
  if (nearestToBall(team, ball) === me) {
    // Run to where the ball will be, not where it is, so a rolling pass
    // is met instead of chased forever.
    const lead = 0.3;
    return {
      x: ball.x + (ball.vx || 0) * lead,
      y: ball.y + (ball.vy || 0) * lead,
      action: 'move',
    };
  }
  const base = me.homeBase || { x: me.x, y: me.y };
  return {
    x: base.x + (ball.x - base.x) * 0.25,
    y: base.y + (ball.y - base.y) * 0.25,
    action: 'move',
  };
}
