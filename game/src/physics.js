// physics.js — one clear job: how the ball and the players move.
// No DOM here: the match state machine and the renderer both use it.
import { BALL, PLAYER } from './config.js';

export const BALL_RADIUS = BALL.radius;
export const PLAYER_RADIUS = PLAYER.radius;

const GRAVITY = 520; // px/s^2 pulling a lofted ball back down

export function createBall(x, y) {
  return { x, y, z: 0, vx: 0, vy: 0, vz: 0, owner: null };
}

// Flat kick along an angle, at a speed in px/s.
export function kickBall(ball, angle, power) {
  ball.vx = Math.cos(angle) * power;
  ball.vy = Math.sin(angle) * power;
  ball.vz = 0;
  ball.owner = null;
}

// A shot that rises: same flat kick plus an upward speed, so the ball
// visibly climbs (its shadow stays on the grass) and then lands.
export function loftShot(ball, angle, power, vz) {
  kickBall(ball, angle, power);
  ball.vz = vz;
  ball.z = 0.01;
}

// True when the ball's centre has crossed a goal line inside the mouth.
// Returns the team that scored: the left goal is the home goal, so a ball
// crossing it scores for the away team, and vice versa.
export function checkGoal(ball, pitch) {
  const halfMouth = pitch.goalWidth / 2;
  const inMouth = Math.abs(ball.y - pitch.cy) < halfMouth;
  if (!inMouth) return null;
  if (ball.x < pitch.left) return 'away';
  if (ball.x > pitch.left + pitch.width) return 'home';
  return null;
}

// One physics step: roll, friction, bounce off the lines, land a lofted ball.
export function stepBall(ball, dt, pitch) {
  // A ball with an owner is carried by the player; the match moves it.
  if (ball.owner) return;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;

  // Vertical flight: rise, fall, land flat on the grass.
  if (ball.z > 0 || ball.vz > 0) {
    ball.vz -= GRAVITY * dt;
    ball.z += ball.vz * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = 0;
    }
  }

  // Rolling friction: exponential decay, then a full stop.
  const damp = Math.exp(-BALL.friction * dt);
  ball.vx *= damp;
  ball.vy *= damp;
  if (Math.hypot(ball.vx, ball.vy) < BALL.stopSpeed) {
    ball.vx = 0;
    ball.vy = 0;
  }

  const r = BALL_RADIUS;
  const halfMouth = pitch.goalWidth / 2;
  const inMouth = Math.abs(ball.y - pitch.cy) < halfMouth;

  // Touchlines (top/bottom) always bounce.
  if (ball.y - r < pitch.top) {
    ball.y = pitch.top + r;
    ball.vy = Math.abs(ball.vy) * 0.55;
  }
  if (ball.y + r > pitch.top + pitch.height) {
    ball.y = pitch.top + pitch.height - r;
    ball.vy = -Math.abs(ball.vy) * 0.55;
  }

  // Goal lines: inside the mouth the ball enters the net and nestles there;
  // outside the mouth it bounces back into play.
  const left = pitch.left;
  const right = pitch.left + pitch.width;
  if (ball.x - r < left) {
    if (inMouth) {
      const netBack = left - pitch.goalDepth + r;
      if (ball.x < netBack) {
        ball.x = netBack;
        ball.vx = 0;
      }
    } else {
      ball.x = left + r;
      ball.vx = Math.abs(ball.vx) * 0.55;
    }
  }
  if (ball.x + r > right) {
    if (inMouth) {
      const netBack = right + pitch.goalDepth - r;
      if (ball.x > netBack) {
        ball.x = netBack;
        ball.vx = 0;
      }
    } else {
      ball.x = right - r;
      ball.vx = -Math.abs(ball.vx) * 0.55;
    }
  }
}

// Keep a player inside the pitch (players never leave the grass).
export function keepInPitch(p, pitch) {
  const r = PLAYER_RADIUS;
  p.x = Math.max(pitch.left + r, Math.min(pitch.left + pitch.width - r, p.x));
  p.y = Math.max(pitch.top + r, Math.min(pitch.top + pitch.height - r, p.y));
}

// Soft body: push two overlapping players apart along their centre line.
export function separatePlayers(players) {
  const minD = PLAYER_RADIUS * 2;
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.001 && d < minD) {
        const push = (minD - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

// Move a player toward a target point at a speed, with snappy acceleration.
// Returns nothing; mutates the player's velocity and position.
export function movePlayerToward(p, tx, ty, speed, dt) {
  const dx = tx - p.x;
  const dy = ty - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 2) {
    p.vx *= 0.8;
    p.vy *= 0.8;
  } else {
    const wantX = (dx / d) * speed;
    const wantY = (dy / d) * speed;
    const k = Math.min(1, PLAYER.accel * dt);
    p.vx += (wantX - p.vx) * k;
    p.vy += (wantY - p.vy) * k;
  }
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.speed = Math.hypot(p.vx, p.vy);
}
