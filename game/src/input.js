// input.js — one clear job: keyboard + mouse state for the human player.
// The match reads the returned object each tick; pass/shoot are edge flags
// that the game loop clears after the match consumes them.
export function createInput(canvas, toWorld) {
  const keys = new Set();
  const input = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    pass: false, // set on a quick click while we own the ball
    shoot: false, // set on releasing a held click
    shootPower: 0,
    holdingShot: false, // the mouse is down: show the charge meter
    charge: 0, // 0..1 while holding
    aimX: 0,
    aimY: 0,
    mouseX: 0,
    mouseY: 0,
  };

  let mouseDownAt = 0;
  let downPos = null;

  function updateMove() {
    let x = 0;
    let y = 0;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
    const len = Math.hypot(x, y) || 1;
    input.moveX = x / len;
    input.moveY = y / len;
    input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('Space');
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);
    updateMove();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    updateMove();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    updateMove();
  });

  function trackMouse(e) {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = ((e.clientX - rect.left) / rect.width) * canvas.width;
    input.mouseY = ((e.clientY - rect.top) / rect.height) * canvas.height;
    const w = toWorld(input.mouseX, input.mouseY);
    input.aimX = w.x;
    input.aimY = w.y;
  }

  canvas.addEventListener('mousemove', trackMouse);
  canvas.addEventListener('mousedown', (e) => {
    trackMouse(e);
    mouseDownAt = performance.now();
    downPos = { x: input.mouseX, y: input.mouseY };
    input.holdingShot = true;
    input.charge = 0;
  });
  window.addEventListener('mouseup', (e) => {
    if (!input.holdingShot) return;
    input.holdingShot = false;
    const held = (performance.now() - mouseDownAt) / 1000;
    trackMouse(e);
    if (held < 0.22) {
      input.pass = true;
    } else {
      input.shoot = true;
      input.shootPower = Math.min(1, held / 0.9);
    }
    input.charge = 0;
  });

  // Called every frame so the charge meter grows while the button is held.
  input.tick = () => {
    if (input.holdingShot) {
      input.charge = Math.min(1, (performance.now() - mouseDownAt) / 900);
    }
  };

  // The loop calls this after the match consumed the edge flags.
  input.consumeActions = () => {
    input.pass = false;
    input.shoot = false;
    input.shootPower = 0;
  };

  return input;
}
