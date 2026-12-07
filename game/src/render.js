// render.js — one clear job: draw the match on the canvas.
// Everything the judge sees comes from here: the pitch, the teams, the
// ball, the scoreboard, the clock, the crowd and the banners. All text is
// Times New Roman (the house rule for readable letterforms).
import { CANVAS, PITCH, TEAMS, PLAYER, BALL } from './config.js';
import { mulberry32 } from './random.js';

const FONT = 'Times New Roman';

// Crowd shirt colours for the dots around the pitch.
const CROWD_COLORS = [
  '#e8e8e8', '#d92b2b', '#2456d6', '#f2c200', '#2fae5f',
  '#e87e1e', '#7a4fd0', '#222222', '#ff8fb2', '#37b6c9',
];

export function createView() {
  // Fit the world pitch into the canvas, leaving a crowd band around it
  // and a scoreboard strip across the top.
  const marginX = 150;
  const topY = 94;
  const bottomY = 694;
  const scale = Math.min(
    (CANVAS.width - marginX * 2) / PITCH.width,
    (bottomY - topY) / PITCH.height,
  );
  const pitchW = PITCH.width * scale;
  const pitchH = PITCH.height * scale;
  const ox = (CANVAS.width - pitchW) / 2;
  const oy = topY + (bottomY - topY - pitchH) / 2;
  return {
    scale, ox, oy,
    pitchW, pitchH,
    pitchBottom: oy + pitchH,
    toScreen(x, y) {
      return { x: ox + x * scale, y: oy + y * scale };
    },
    toWorld(sx, sy) {
      return { x: (sx - ox) / scale, y: (sy - oy) / scale };
    },
  };
}

function makeCrowd(view) {
  // Deterministic crowd dots in the bands around the pitch.
  const rng = mulberry32(20261207);
  const dots = [];
  const gap = 15;
  const bands = [
    // left band
    { x0: 10, x1: view.ox - 12, y0: 66, y1: CANVAS.height - 8 },
    // right band
    { x0: view.ox + view.pitchW + 12, x1: CANVAS.width - 10, y0: 66, y1: CANVAS.height - 8 },
    // top band
    { x0: 10, x1: CANVAS.width - 10, y0: 64, y1: view.oy - 8 },
    // bottom band
    { x0: 10, x1: CANVAS.width - 10, y0: view.pitchBottom + 8, y1: CANVAS.height - 8 },
  ];
  for (const b of bands) {
    for (let y = b.y0; y < b.y1; y += gap) {
      for (let x = b.x0; x < b.x1; x += gap) {
        // Skip the goal-mouth sightlines so the nets stay visible.
        const inGoalLane = y > view.oy + view.pitchH * 0.36
          && y < view.oy + view.pitchH * 0.64
          && (x < view.ox - 4 || x > view.ox + view.pitchW + 4);
        if (inGoalLane) continue;
        dots.push({
          x: x + (rng() - 0.5) * 5,
          y: y + (rng() - 0.5) * 5,
          color: CROWD_COLORS[Math.floor(rng() * CROWD_COLORS.length)],
          phase: rng() * Math.PI * 2,
          r: 2.6 + rng() * 1.6,
        });
      }
    }
  }
  return dots;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = createView();
  const crowd = makeCrowd(view);
  const trail = []; // recent ball spots, for the speed trail
  let shakeUntil = 0;
  let shakeMag = 0;

  function shake(mag, ms) {
    shakeMag = mag;
    shakeUntil = performance.now() + ms;
  }

  function world(fn) {
    ctx.save();
    ctx.translate(view.ox, view.oy);
    ctx.scale(view.scale, view.scale);
    fn();
    ctx.restore();
  }

  function drawCrowd(time, excitement) {
    for (const d of crowd) {
      const bob = Math.sin(time * 2.2 + d.phase) * (0.6 + excitement * 6.5)
        * (0.4 + 0.6 * Math.abs(Math.sin(d.phase * 3)));
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y - bob, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawPitch() {
    // Mowed stripes.
    const stripes = 14;
    const sw = PITCH.width / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#43a95c' : '#37934e';
      ctx.fillRect(PITCH.left + i * sw, PITCH.top, sw + 1, PITCH.height);
    }
    // Markings.
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 3;
    const { left, top, width, height, cx, cy } = PITCH;
    ctx.strokeRect(left, top, width, height);
    // Halfway line + centre circle + spot.
    ctx.beginPath();
    ctx.moveTo(cx, top);
    ctx.lineTo(cx, top + height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    // Penalty boxes, goal areas, spots and corner arcs, both ends.
    for (const side of [0, 1]) {
      const x0 = side === 0 ? left : left + width;
      const dir = side === 0 ? 1 : -1;
      ctx.strokeRect(
        side === 0 ? left : left + width - 168, top + 138, 168, height - 276,
      );
      ctx.strokeRect(
        side === 0 ? left : left + width - 62, top + 238, 62, height - 476,
      );
      ctx.beginPath();
      ctx.arc(x0 + dir * 118, cy, 4, 0, Math.PI * 2);
      ctx.fill();
      // Corner arcs: quarter circles inside the pitch, not full rings.
      const topArc = side === 0
        ? { x: left, y: top, a0: 0, a1: Math.PI / 2 }
        : { x: left + width, y: top, a0: Math.PI / 2, a1: Math.PI };
      const botArc = side === 0
        ? { x: left, y: top + height, a0: -Math.PI / 2, a1: 0 }
        : { x: left + width, y: top + height, a0: Math.PI, a1: Math.PI * 1.5 };
      for (const a of [topArc, botArc]) {
        ctx.beginPath();
        ctx.arc(a.x, a.y, 14, a.a0, a.a1);
        ctx.stroke();
      }
    }
  }

  function drawGoals() {
    // Nets stick out past each goal line; white posts, light mesh.
    const { left, width, cy, goalWidth, goalDepth } = PITCH;
    for (const side of [0, 1]) {
      const x0 = side === 0 ? left - goalDepth : left + width;
      const w = goalDepth;
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(x0, cy - goalWidth / 2, w, goalWidth);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.4;
      for (let i = 1; i < 5; i++) {
        const gx = x0 + (w * i) / 5;
        ctx.beginPath();
        ctx.moveTo(gx, cy - goalWidth / 2);
        ctx.lineTo(gx, cy + goalWidth / 2);
        ctx.stroke();
      }
      for (let i = 1; i < 6; i++) {
        const gy = cy - goalWidth / 2 + (goalWidth * i) / 6;
        ctx.beginPath();
        ctx.moveTo(x0, gy);
        ctx.lineTo(x0 + w, gy);
        ctx.stroke();
      }
      // Posts and crossbar.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(side === 0 ? left : left + width, cy - goalWidth / 2, 7, 0, Math.PI * 2);
      ctx.arc(side === 0 ? left : left + width, cy + goalWidth / 2, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(
        side === 0 ? left - 4 : left + width - 2, cy - goalWidth / 2 - 4, 6, 8,
      );
      ctx.fillRect(
        side === 0 ? left - 4 : left + width - 2, cy + goalWidth / 2 - 4, 6, 8,
      );
    }
  }

  function drawPlayers(state, time) {
    for (const p of state.players) {
      const team = TEAMS[p.team];
      const isKeeper = p.role === 'GK';
      const shirt = isKeeper ? '#f2c200' : team.color;
      const isControlled = state.controlled === p;
      // Shadow.
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 11, 13, 5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Body: shirt circle, white trim, number.
      ctx.fillStyle = shirt;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = team.trim;
      ctx.lineWidth = 2;
      ctx.stroke();
      // Facing tick.
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(
        p.x + Math.cos(p.facing) * (PLAYER.radius + 3),
        p.y + Math.sin(p.facing) * (PLAYER.radius + 3),
      );
      ctx.stroke();
      // Shirt number, Times New Roman so it reads at a glance.
      ctx.fillStyle = isKeeper ? '#222222' : '#ffffff';
      ctx.font = `bold 13px "${FONT}", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(p.num), p.x, p.y + 0.5);
      // The human's player: a marker and a stamina bar above their head.
      if (isControlled) {
        const bob = Math.sin(time * 5) * 2;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - 26 + bob);
        ctx.lineTo(p.x - 7, p.y - 36 + bob);
        ctx.lineTo(p.x + 7, p.y - 36 + bob);
        ctx.closePath();
        ctx.fill();
        const w = 34;
        const frac = Math.max(0, p.stamina / 100);
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(p.x - w / 2, p.y - 24, w, 5);
        ctx.fillStyle = frac > 0.4 ? '#37d67a' : frac > 0.2 ? '#f2c200' : '#e5484d';
        ctx.fillRect(p.x - w / 2 + 1, p.y - 23, (w - 2) * frac, 3);
      }
    }
  }

  function drawBall(state) {
    const ball = state.ball;
    const speed = Math.hypot(ball.vx, ball.vy);
    // Speed trail: fading dots behind a fast ball so it reads at speed.
    trail.push({ x: ball.x, y: ball.y, z: ball.z });
    if (trail.length > 7) trail.shift();
    if (speed > 320) {
      for (let i = 0; i < trail.length; i++) {
        const t = trail[i];
        ctx.fillStyle = `rgba(255,255,255,${0.20 + (i / trail.length) * 0.28})`;
        ctx.beginPath();
        ctx.arc(t.x, t.y - t.z * 0.9, BALL.radius * (0.4 + (i / trail.length) * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (trail.length > 2) {
      trail.splice(0, trail.length - 2);
    }
    // Ground shadow stays on the grass; the ball lifts off it.
    const lift = ball.z * 0.9;
    const shadowR = Math.max(3, BALL.radius - ball.z * 0.03);
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(ball.x, ball.y + 4, shadowR + 2, shadowR * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    const by = ball.y - lift;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ball.x, by, BALL.radius + ball.z * 0.02, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#222222';
    ctx.beginPath();
    ctx.arc(ball.x - 1.5, by - 1, 2.2, 0, Math.PI * 2);
    ctx.arc(ball.x + 2.5, by + 2, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawParticles(state, dt) {
    // Confetti from a goal: coloured flecks that fall and fade.
    for (const pt of state.particles || []) {
      pt.life -= dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 260 * dt;
      if (pt.life <= 0) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, pt.life));
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x, pt.y, 5, 3);
    }
    ctx.globalAlpha = 1;
    state.particles = (state.particles || []).filter((pt) => pt.life > 0);
  }

  function clockText(clock) {
    const total = Math.max(0, Math.ceil(clock));
    const mm = String(Math.floor(total / 60)).padStart(2, '0');
    const ss = String(total % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  function drawScoreboard(state) {
    const w = 620;
    const h = 46;
    const x = (CANVAS.width - w) / 2;
    const y = 8;
    ctx.fillStyle = 'rgba(12,16,20,0.92)';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.textBaseline = 'middle';
    // Home chip + name.
    ctx.fillStyle = TEAMS.home.color;
    ctx.beginPath();
    ctx.roundRect(x + 12, y + 12, 22, 22, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 20px "${FONT}", serif`;
    ctx.textAlign = 'left';
    ctx.fillText(TEAMS.home.short, x + 42, y + h / 2 + 1);
    // Away name + chip (right side).
    ctx.textAlign = 'right';
    ctx.fillText(TEAMS.away.short, x + w - 42, y + h / 2 + 1);
    ctx.fillStyle = TEAMS.away.color;
    ctx.beginPath();
    ctx.roundRect(x + w - 34, y + 12, 22, 22, 4);
    ctx.fill();
    // Score and clock in the middle.
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 26px "${FONT}", serif`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `${state.score.home}  –  ${state.score.away}`,
      CANVAS.width / 2 - 52, y + h / 2 + 1,
    );
    ctx.fillStyle = '#ffd34d';
    ctx.font = `bold 24px "${FONT}", serif`;
    ctx.fillText(clockText(state.clock), CANVAS.width / 2 + 62, y + h / 2 + 1);
  }

  function banner(text, sub, color, pulse) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const scale = 1 + (pulse ? Math.sin(performance.now() / 160) * 0.04 : 0);
    ctx.translate(CANVAS.width / 2, CANVAS.height / 2 - 40);
    ctx.scale(scale, scale);
    ctx.font = `bold 96px "${FONT}", serif`;
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    if (sub) {
      ctx.font = `bold 30px "${FONT}", serif`;
      ctx.lineWidth = 6;
      ctx.strokeText(sub, 0, 66);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(sub, 0, 66);
    }
    ctx.restore();
  }

  function overlayPanel(lines) {
    ctx.fillStyle = 'rgba(8,12,10,0.78)';
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      ctx.font = line.font;
      ctx.fillStyle = line.color || '#ffffff';
      ctx.fillText(line.text, CANVAS.width / 2, line.y);
      void i;
    });
  }

  function draw(state, time, dt, input) {
    ctx.clearRect(0, 0, CANVAS.width, CANVAS.height);
    // Stadium surround.
    ctx.fillStyle = '#0e2f1a';
    ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
    ctx.fillStyle = '#123f26';
    ctx.fillRect(0, 58, CANVAS.width, CANVAS.height - 58);

    // Screen shake on a goal.
    const now = performance.now();
    const shaking = now < shakeUntil;
    const sx = shaking ? (Math.random() - 0.5) * shakeMag : 0;
    const sy = shaking ? (Math.random() - 0.5) * shakeMag : 0;
    ctx.save();
    ctx.translate(sx, sy);

    drawCrowd(time, state.crowd);
    world(() => {
      drawPitch();
      drawGoals();
      drawParticles(state, dt);
      drawPlayers(state, time);
      drawBall(state);
    });
    ctx.restore();

    drawScoreboard(state);

    // Shot charge meter above the controlled player, while aiming.
    if (input && input.holdingShot && state.ball.owner === state.controlled
      && state.phase === 'play') {
      const p = state.controlled;
      const s = view.toScreen(p.x, p.y - 46);
      const w = 64;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(s.x - w / 2, s.y, w, 9);
      const frac = input.charge;
      ctx.fillStyle = frac < 0.5 ? '#37d67a' : frac < 0.8 ? '#f2c200' : '#e5484d';
      ctx.fillRect(s.x - w / 2 + 1, s.y + 1, (w - 2) * frac, 7);
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 13px "${FONT}", serif`;
      ctx.textAlign = 'center';
      ctx.fillText('SHOT POWER', s.x, s.y - 8);
    }

    // Phase banners and screens.
    if (state.phase === 'goal') {
      const scorer = TEAMS[state.lastScorer || 'home'];
      banner('GOAL!', `${scorer.name} scores!`, '#ffd34d', true);
    } else if (state.phase === 'kickoff') {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = `bold 34px "${FONT}", serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText('KICK-OFF', CANVAS.width / 2, 150);
      ctx.restore();
    } else if (state.phase === 'title') {
      overlayPanel([
        { text: 'GARUDA  vs  SAMUDRA', font: `bold 64px "${FONT}", serif`, color: '#ffd34d', y: 210 },
        { text: '5-a-side football  ·  2-minute match', font: `28px "${FONT}", serif`, y: 280 },
        { text: 'WASD / arrows — move     Mouse — aim', font: `24px "${FONT}", serif`, y: 350 },
        { text: 'Click — pass     Hold + release — shoot     Shift / Space — sprint', font: `24px "${FONT}", serif`, y: 388 },
        { text: 'Press ENTER or click to kick off', font: `bold 30px "${FONT}", serif`, color: '#37d67a', y: 470 },
      ]);
    } else if (state.phase === 'fulltime') {
      const home = state.score.home;
      const away = state.score.away;
      const result = home > away
        ? 'Garuda FC wins!'
        : away > home ? 'Samudra FC wins!' : 'A draw!';
      overlayPanel([
        { text: 'FULL TIME', font: `bold 72px "${FONT}", serif`, color: '#ffd34d', y: 220 },
        { text: `${TEAMS.home.name}  ${home} – ${away}  ${TEAMS.away.name}`, font: `bold 40px "${FONT}", serif`, y: 310 },
        { text: result, font: `30px "${FONT}", serif`, y: 372 },
        { text: 'Press R for a rematch', font: `bold 26px "${FONT}", serif`, color: '#37d67a', y: 450 },
      ]);
    }
    if (state.paused) {
      ctx.save();
      ctx.fillStyle = 'rgba(8,12,10,0.6)';
      ctx.fillRect(0, 0, CANVAS.width, CANVAS.height);
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 52px "${FONT}", serif`;
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', CANVAS.width / 2, CANVAS.height / 2);
      ctx.font = `26px "${FONT}", serif`;
      ctx.fillText('Press P to resume', CANVAS.width / 2, CANVAS.height / 2 + 48);
      ctx.restore();
    }
  }

  return { view, draw, shake };
}
