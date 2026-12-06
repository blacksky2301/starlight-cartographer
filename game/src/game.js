// Starlight Cartographer — bootstrap and input.
// One job: wire the canvas, the keyboard and the mouse to the simulation
// and the renderer. Runs the fixed 1/60s loop in live play, and builds the
// four deterministic screenshot states (?shot=cover|start|harvest|finish)
// straight from the game's own state so every screenshot is a real render
// of the game's code. Exposes window.__game for play-tests.

import { BALANCE, PLANETS } from './data.js';
import { SoundEngine } from './audio.js';
import { createGame, stepGame, surveyedCount } from './sim.js';
import { cameraFor, drawGame } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const sfx = new SoundEngine();

let state = createGame();
window.__game = state;

const keys = new Set();
let surveyHeld = false;

// --- Deterministic screenshot states -------------------------------------
// ?shot=start|cover|harvest|finish&seed=1 renders one fixed frame (the
// clock for twinkles and pulses is frozen) and raises __shotReady. The
// numbers below are the mission's own bookkeeping: three surveys are
// 3 x (100 survey + 50 discovery + 30 cargo) = 540 points.

const SHOT_NOW = 1234567;

function shotState(kind) {
  const s = createGame();
  s.phase = 'playing';
  const mark = (i) => {
    s.surveyed[i] = true;
    s.cargoUnits += BALANCE.cargoUnitsPerSurvey;
    s.cargo.push({
      name: PLANETS[i].resource[0],
      glyph: PLANETS[i].resource[1],
      units: BALANCE.cargoUnitsPerSurvey,
    });
  };
  const discoveryLine = (i) =>
    `${PLANETS[i].resource[1]} ${PLANETS[i].name} charted: ${PLANETS[i].discovery} (+${BALANCE.cargoUnitsPerSurvey} ${PLANETS[i].resource[0]})`;
  if (kind === 'cover') {
    // The title card is the cover: name, mission, controls over the live
    // system — Veyla burning at the left edge, the station behind the
    // panel, the Kestrel lit and ready at the launch point.
    s.phase = 'title';
    s.ship.thrusting = true;
    return s;
  }
  if (kind === 'start') {
    // Seconds after launch, climbing toward Emberfall: autopilot course
    // set, objective pill up, the Kestrel under thrust with the dashed
    // course running to the first world, hero-sized in frame.
    s.ship.x = 800;
    s.ship.y = 500;
    s.ship.vx = -180;
    s.ship.vy = -55;
    s.ship.angle = Math.atan2(PLANETS[0].y - 500, PLANETS[0].x - 800);
    s.ship.thrusting = true;
    s.waypoint = { x: PLANETS[0].x, y: PLANETS[0].y };
    s.fuel = 94;
    s.hull = 100;
    s.time = 26;
    s.log = [
      'Solace Anchorage: chart all 6 planets, then dock home.',
      'Course plotted for Emberfall. Hold E near a world to survey it.',
    ];
    return s;
  }
  if (kind === 'harvest') {
    // Parked in survey range off Frostmere's left shoulder, four worlds
    // already charted. No belt rocks here to muddy the planet's face.
    [0, 1, 2, 3].forEach(mark);
    s.score = 720;
    const p = PLANETS[4];
    s.ship.x = p.x - p.radius - 60;
    s.ship.y = p.y;
    s.ship.vx = 0;
    s.ship.vy = 0;
    s.ship.angle = 0;
    s.surveyTarget = 4;
    s.surveyProgress = 0.55;
    s.fuel = 52;
    s.hull = 84;
    s.time = 330;
    s.log = [
      discoveryLine(1),
      discoveryLine(2),
      discoveryLine(3),
    ];
    return s;
  }
  if (kind === 'finish') {
    // All six charted, docked at the station, mission complete.
    [0, 1, 2, 3, 4, 5].forEach(mark);
    s.time = 402;
    s.hull = 91;
    s.fuel = 71;
    s.winBonus = Math.floor((480 - s.time) / 4) + Math.floor(s.hull / 2);
    s.score = 6 * (BALANCE.scoreSurvey + BALANCE.scoreDiscovery
      + BALANCE.scorePerCargoUnit * BALANCE.cargoUnitsPerSurvey) + s.winBonus;
    s.ship.x = 770;
    s.ship.y = 1150;
    s.ship.vx = 0;
    s.ship.vy = 0;
    s.ship.angle = Math.PI;
    s.phase = 'won';
    s.log = [discoveryLine(2), discoveryLine(3), discoveryLine(4), discoveryLine(5)];
    return s;
  }
  return s;
}

// --- Live play ------------------------------------------------------------

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

function launch() {
  if (state.phase === 'title') {
    sfx.unlock();
    state.phase = 'playing';
  }
}

function restart() {
  const muted = state.muted;
  state = createGame();
  state.muted = muted;
  state.phase = 'playing';
  window.__game = state;
  sfx.unlock();
}

function readThrust() {
  let ax = 0;
  let ay = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ax -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ax += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) ay -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) ay += 1;
  return { ax, ay };
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyE') surveyHeld = true;
  if (e.code === 'Enter') {
    if (state.phase === 'title') launch();
    else if (state.phase === 'won' || state.phase === 'lost') restart();
  }
  if (e.code === 'KeyP') {
    if (state.phase === 'playing') state.phase = 'paused';
    else if (state.phase === 'paused') state.phase = 'playing';
  }
  if (e.code === 'KeyR') {
    if (state.phase !== 'title') restart();
  }
  if (e.code === 'KeyM') {
    state.muted = !state.muted;
    sfx.setMuted(state.muted);
  }
  sfx.unlock();
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'KeyE') surveyHeld = false;
});

canvas.addEventListener('mousedown', (e) => {
  sfx.unlock();
  if (state.phase === 'title') {
    launch();
    return;
  }
  if (state.phase !== 'playing') return;
  const cam = cameraFor(state, canvas.width, canvas.height);
  const rect = canvas.getBoundingClientRect();
  state.waypoint = {
    x: cam.x + (e.clientX - rect.left),
    y: cam.y + (e.clientY - rect.top),
  };
});

// Fixed-step loop: the sim always advances in 1/60s ticks.
let last = performance.now();
let acc = 0;
function frame(now) {
  acc += Math.min(100, now - last);
  last = now;
  while (acc >= 1000 / 60) {
    acc -= 1000 / 60;
    if (state.phase === 'playing') {
      const { ax, ay } = readThrust();
      stepGame(state, { ax, ay, surveyHeld }, sfx);
    }
  }
  drawGame(ctx, state, canvas.width, canvas.height, now);
  requestAnimationFrame(frame);
}

// --- Boot -----------------------------------------------------------------
resize();
window.addEventListener('resize', resize);

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
if (shot && ['start', 'cover', 'harvest', 'finish'].includes(shot)) {
  state = shotState(shot);
  window.__game = state;
  drawGame(ctx, state, canvas.width, canvas.height, SHOT_NOW);
  window.__shotReady = true;
} else {
  window.__shotReady = false;
  requestAnimationFrame(frame);
}

export { surveyedCount };
