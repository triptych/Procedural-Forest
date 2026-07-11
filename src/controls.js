// ---------------------------------------------------------------
// First-person walker: keyboard + mouse (pointer lock) and touch
// (joystick to walk, drag the scene to look)
// ---------------------------------------------------------------
export const EYE = 2.0;
export const walker = { x: 0, y: 0, z: 0 };
export const view = { yaw: 0, pitch: 0 };

const keys = {};
let locked = false;

export function isCoarsePointer() {
  return ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
}

export function setupKeyboardMouse(renderer) {
  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') renderer.domElement.requestPointerLock();
  });
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === renderer.domElement;
  });
  document.addEventListener('mousemove', (e) => {
    if (!locked) return;
    view.yaw -= e.movementX * 0.0022;
    view.pitch -= e.movementY * 0.0022;
    view.pitch = Math.max(-1.35, Math.min(1.35, view.pitch));
  });
  window.addEventListener('keydown', e => { keys[e.code] = true; });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
}

const joy = { x: 0, y: 0, active: false };
let lastTouchInput = -Infinity;
const JOY_R = 44;
let joyId = null, joyCenter = null;
let lookId = null, lookLast = null;

export function setupTouch(renderer, coarse) {
  const joyEl = document.getElementById('joystick');
  const knobEl = document.getElementById('knob');

  function enableTouchUI() {
    joyEl.style.display = 'block';
    document.getElementById('controlsHint').innerHTML =
      'Left stick to walk — push to the edge to run. Drag the scene to look around.';
  }
  if (coarse) enableTouchUI();
  window.addEventListener('touchstart', enableTouchUI, { once: true });

  function setKnob(dx, dy) {
    knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }
  joyEl.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (joyId !== null) return;
    const t = e.changedTouches[0];
    joyId = t.identifier;
    const r = joyEl.getBoundingClientRect();
    joyCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    joy.active = true;
    lastTouchInput = performance.now();
  }, { passive: false });
  joyEl.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier !== joyId) continue;
      let dx = t.clientX - joyCenter.x;
      let dy = t.clientY - joyCenter.y;
      const d = Math.hypot(dx, dy);
      if (d > JOY_R) { dx = dx / d * JOY_R; dy = dy / d * JOY_R; }
      setKnob(dx, dy);
      joy.x = dx / JOY_R;
      joy.y = dy / JOY_R;
      lastTouchInput = performance.now();
    }
  }, { passive: false });
  function joyEnd(e) {
    for (const t of e.changedTouches) {
      if (t.identifier !== joyId) continue;
      joyId = null;
      joy.x = 0; joy.y = 0; joy.active = false;
      setKnob(0, 0);
    }
  }
  joyEl.addEventListener('touchend', joyEnd);
  joyEl.addEventListener('touchcancel', joyEnd);

  renderer.domElement.addEventListener('touchstart', (e) => {
    e.preventDefault();
    if (lookId === null) {
      const t = e.changedTouches[0];
      lookId = t.identifier;
      lookLast = { x: t.clientX, y: t.clientY };
    }
    lastTouchInput = performance.now();
  }, { passive: false });
  renderer.domElement.addEventListener('touchmove', (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (t.identifier !== lookId) continue;
      view.yaw -= (t.clientX - lookLast.x) * 0.005;
      view.pitch -= (t.clientY - lookLast.y) * 0.005;
      view.pitch = Math.max(-1.35, Math.min(1.35, view.pitch));
      lookLast = { x: t.clientX, y: t.clientY };
      lastTouchInput = performance.now();
    }
  }, { passive: false });
  function lookEnd(e) {
    for (const t of e.changedTouches) {
      if (t.identifier === lookId) lookId = null;
    }
  }
  renderer.domElement.addEventListener('touchend', lookEnd);
  renderer.domElement.addEventListener('touchcancel', lookEnd);
}

let idleTime = 0;

// Advances the walker's x/z from input for this frame; returns
// nothing — callers read `walker` and `view` directly afterward.
export function stepWalker(dt) {
  const joyMag = Math.hypot(joy.x, joy.y);
  const touchRecent = (performance.now() - lastTouchInput) < 4000;

  if (locked || joyMag > 0.05 || touchRecent) {
    idleTime = 0;
    let fx = 0, fz = 0;
    let run = false;
    if (locked) {
      run = !!(keys['ShiftLeft'] || keys['ShiftRight']);
      if (keys['KeyW']) fz += 1;
      if (keys['KeyS']) fz -= 1;
      if (keys['KeyA']) fx -= 1;
      if (keys['KeyD']) fx += 1;
    }
    if (joyMag > 0.05) {
      fx += joy.x;
      fz += -joy.y;
      if (joyMag > 0.85) run = true;
    }
    const speed = run ? 22 : 9;
    const len = Math.max(Math.hypot(fx, fz), 1);
    const sin = Math.sin(view.yaw), cos = Math.cos(view.yaw);
    walker.x += ((fx * cos - fz * sin) / len) * speed * dt;
    walker.z += ((-fx * sin - fz * cos) / len) * speed * dt;
  } else {
    idleTime += dt;
    const drift = Math.min(idleTime / 3, 1);
    view.yaw += dt * 0.03 * drift;
    walker.x += Math.sin(view.yaw + Math.PI / 2) * dt * 1.2 * drift;
    walker.z += Math.cos(view.yaw + Math.PI / 2) * dt * 1.2 * drift;
  }
}

