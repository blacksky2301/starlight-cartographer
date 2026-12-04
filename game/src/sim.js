// Starlight Cartographer — simulation.
// One job: the game state and one fixed 1/60s step of it. Physics with drift,
// the autopilot (which brakes as it closes in — a ship that overshoots its
// waypoint never docks), surveying, fuel and hull, pods, the asteroid belt,
// the star's flare, and the win/lose rules. No drawing and no DOM in here;
// the renderer reads this state, and game.js feeds it input.

import {
  ASTEROID_COUNT, BALANCE, LAUNCH, MISSION_SECONDS, PLANETS, POD_SPOTS,
  STAR, STATION, WORLD_H, WORLD_W, clamp, dist, makeAsteroids, makeStarfield,
} from './data.js';

const TICK = 1 / 60;

// A fresh run: ship parked just clear of the station, tanks full, nothing
// charted yet, the log already telling the pilot the job.
export function createGame() {
  return {
    phase: 'title',
    time: 0,
    ship: { x: LAUNCH.x, y: LAUNCH.y, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false },
    fuel: BALANCE.fuelStart,
    hull: BALANCE.hullStart,
    score: 0,
    cargoUnits: 0,
    cargo: [],
    surveyed: PLANETS.map(() => false),
    surveyTarget: -1,
    surveyProgress: 0,
    lastTickMark: 0,
    pods: POD_SPOTS.map((p) => ({ x: p.x, y: p.y, taken: false })),
    asteroids: makeAsteroids(1337),
    stars: makeStarfield(20261204, 240),
    waypoint: null,
    log: [
      'Solace Anchorage: chart all 6 planets, then dock home.',
      'Hold E near a planet to survey it. Mind the flare.',
    ],
    loseReason: '',
    winBonus: 0,
    muted: false,
    flareWarned: false,
  };
}

export function surveyedCount(state) {
  let n = 0;
  for (const s of state.surveyed) if (s) n++;
  return n;
}

export function pushLog(state, line) {
  state.log.push(line);
  while (state.log.length > 4) state.log.shift();
}

// --- The step ---

// input: { ax, ay } manual thrust direction (unit-ish, 0 when idle),
// surveyHeld: the E key, sfx: the SoundEngine (may be null in tests).
export function stepGame(state, input, sfx) {
  if (state.phase !== 'playing') return;
  const dt = TICK;
  const ship = state.ship;

  // Mission clock.
  state.time += dt;
  if (state.time >= MISSION_SECONDS) {
    endGame(state, false, 'Survey window closed — 8:00 is up.', sfx);
    return;
  }

  // --- Steering: manual thrust cancels the autopilot; the autopilot steers
  // toward a velocity that shrinks with the distance, so the ship brakes
  // itself into the waypoint instead of flying past it.
  const manual = input.ax !== 0 || input.ay !== 0;
  if (manual) state.waypoint = null;
  let accelX = 0;
  let accelY = 0;
  let thrusting = false;
  if (manual) {
    const len = Math.hypot(input.ax, input.ay) || 1;
    accelX = (input.ax / len) * BALANCE.shipThrust;
    accelY = (input.ay / len) * BALANCE.shipThrust;
    thrusting = true;
  } else if (state.waypoint) {
    const dx = state.waypoint.x - ship.x;
    const dy = state.waypoint.y - ship.y;
    const d = Math.hypot(dx, dy);
    if (d < 26) {
      // Arrived: the waypoint goes away only once the ship is actually here.
      state.waypoint = null;
    } else {
      const want = Math.min(BALANCE.shipMaxSpeed, d * 1.1);
      let wantVx = (dx / d) * want;
      let wantVy = (dy / d) * want;
      // Rock avoidance: nearby rocks push the desired velocity away and
      // swirl it sideways, always the same way round, so a head-on approach
      // slides aside instead of stalling against the rock — and the ship
      // slows while threading the belt, so the steering has time to work.
      // The push fades out completely inside 60 of the waypoint, where the
      // pilot accepts the risk to close the last few metres.
      const nearGate = clamp((d - 60) / 300, 0, 1);
      for (const rock of state.asteroids) {
        const rx = ship.x - rock.x;
        const ry = ship.y - rock.y;
        const rd = Math.hypot(rx, ry);
        const edge = rock.radius + 200;
        if (rd < edge && rd > 0.01) {
          const w = ((edge - rd) / edge) * nearGate;
          wantVx += (rx / rd) * 300 * w;
          wantVy += (ry / rd) * 300 * w;
          wantVx += (-ry / rd) * 220 * w;
          wantVy += (rx / rd) * 220 * w;
        }
      }
      let nearestRock = Infinity;
      for (const rock of state.asteroids) {
        const gap = dist(ship.x, ship.y, rock.x, rock.y) - rock.radius;
        if (gap < nearestRock) nearestRock = gap;
      }
      // Only while still far from the waypoint: close in, the braking
      // logic (desired speed shrinking with distance) already slows the ship.
      if (d > 250 && nearestRock < 220) {
        const cap = Math.max(80, nearestRock * 1.4);
        const wantSpeed = Math.hypot(wantVx, wantVy);
        if (wantSpeed > cap) {
          wantVx = (wantVx / wantSpeed) * cap;
          wantVy = (wantVy / wantSpeed) * cap;
        }
      }
      let steerX = wantVx - ship.vx;
      let steerY = wantVy - ship.vy;
      const steerLen = Math.hypot(steerX, steerY);
      const maxSteer = BALANCE.shipThrust * dt;
      if (steerLen > maxSteer) {
        steerX = (steerX / steerLen) * maxSteer;
        steerY = (steerY / steerLen) * maxSteer;
      }
      accelX = steerX / dt;
      accelY = steerY / dt;
      thrusting = steerLen > 1;
    }
  }

  ship.vx += accelX * dt;
  ship.vy += accelY * dt;
  // Drag, then the speed cap.
  const drag = Math.exp(-BALANCE.shipDrag * dt);
  ship.vx *= drag;
  ship.vy *= drag;
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > BALANCE.shipMaxSpeed) {
    ship.vx = (ship.vx / speed) * BALANCE.shipMaxSpeed;
    ship.vy = (ship.vy / speed) * BALANCE.shipMaxSpeed;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  // World edges are a soft wall.
  if (ship.x < 20) { ship.x = 20; ship.vx = Math.abs(ship.vx) * 0.4; }
  if (ship.x > WORLD_W - 20) { ship.x = WORLD_W - 20; ship.vx = -Math.abs(ship.vx) * 0.4; }
  if (ship.y < 20) { ship.y = 20; ship.vy = Math.abs(ship.vy) * 0.4; }
  if (ship.y > WORLD_H - 20) { ship.y = WORLD_H - 20; ship.vy = -Math.abs(ship.vy) * 0.4; }
  if (speed > 24) ship.angle = Math.atan2(ship.vy, ship.vx);
  ship.thrusting = thrusting;
  if (sfx) sfx.setThrust(thrusting ? 1 : 0);

  // --- Fuel: thrust drinks, idling sips.
  state.fuel -= (thrusting ? BALANCE.fuelThrustPerSec : BALANCE.fuelIdlePerSec) * dt;
  if (state.fuel <= 0) {
    state.fuel = 0;
    endGame(state, false, 'Out of fuel — the Kestrel drifts dark.', sfx);
    return;
  }

  // --- The star's flare burns hull inside its ring.
  const starDist = dist(ship.x, ship.y, STAR.x, STAR.y);
  if (starDist < STAR.flareRadius) {
    state.hull -= BALANCE.hullFlarePerSec * dt;
    if (!state.flareWarned) {
      pushLog(state, 'WARNING: solar flare — hull burning!');
      state.flareWarned = true;
    }
    if (sfx) sfx.alarm();
  } else {
    state.flareWarned = false;
  }
  if (state.hull <= 0) {
    state.hull = 0;
    endGame(state, false, 'Hull breached — the Kestrel is lost.', sfx);
    return;
  }

  // --- Asteroids: one hit each, then a short grace so a rock cannot
  // chew the hull in a single pass.
  for (const rock of state.asteroids) {
    rock.rot += rock.spin * dt;
    if (rock.cooldown > 0) rock.cooldown -= dt;
    const d = dist(ship.x, ship.y, rock.x, rock.y);
    if (rock.cooldown <= 0 && d < rock.radius + BALANCE.shipRadius) {
      rock.cooldown = 1;
      state.hull -= BALANCE.hullAsteroidHit;
      const nx = (ship.x - rock.x) / (d || 1);
      const ny = (ship.y - rock.y) / (d || 1);
      ship.x = rock.x + nx * (rock.radius + BALANCE.shipRadius + 2);
      ship.y = rock.y + ny * (rock.radius + BALANCE.shipRadius + 2);
      const into = ship.vx * nx + ship.vy * ny;
      if (into < 0) {
        ship.vx -= 1.6 * into * nx;
        ship.vy -= 1.6 * into * ny;
      }
      pushLog(state, `Asteroid strike — hull -${BALANCE.hullAsteroidHit}.`);
      if (sfx) sfx.alarm();
      if (state.hull <= 0) {
        state.hull = 0;
        endGame(state, false, 'Hull breached — the Kestrel is lost.', sfx);
        return;
      }
    }
  }

  // --- Fuel pods: drift close and the tank tops up.
  for (const pod of state.pods) {
    if (pod.taken) continue;
    if (dist(ship.x, ship.y, pod.x, pod.y) < BALANCE.shipRadius + 18) {
      pod.taken = true;
      state.fuel = Math.min(BALANCE.fuelStart, state.fuel + BALANCE.fuelPodBonus);
      pushLog(state, `Fuel pod collected +${BALANCE.fuelPodBonus}.`);
      if (sfx) sfx.pickup();
    }
  }

  // --- The station: refuel on approach, and the finish line once the map
  // is complete — but only at docking speed, never in a fly-by.
  const stationDist = dist(ship.x, ship.y, STATION.x, STATION.y);
  const docked = stationDist < STATION.radius + BALANCE.shipRadius;
  if (docked) {
    state.fuel = Math.min(BALANCE.fuelStart, state.fuel + BALANCE.fuelStationPerSec * dt);
    if (surveyedCount(state) === PLANETS.length && speed < BALANCE.dockSpeedMax) {
      const timeLeft = Math.max(0, MISSION_SECONDS - state.time);
      state.winBonus = Math.floor(timeLeft / 4) + Math.floor(state.hull / 2);
      state.score += state.winBonus;
      endGame(state, true, '', sfx);
      if (sfx) sfx.docked();
      return;
    }
  }

  // --- Surveying: hold E inside a planet's reach and the scan climbs.
  let target = -1;
  let targetDist = Infinity;
  for (let i = 0; i < PLANETS.length; i++) {
    if (state.surveyed[i]) continue;
    const p = PLANETS[i];
    const d = dist(ship.x, ship.y, p.x, p.y) - p.radius;
    if (d < BALANCE.surveyRangeBonus && d < targetDist) {
      target = i;
      targetDist = d;
    }
  }
  if (target >= 0 && input.surveyHeld) {
    if (state.surveyTarget !== target) {
      state.surveyTarget = target;
      state.surveyProgress = 0;
      state.lastTickMark = 0;
    }
    state.surveyProgress += dt / BALANCE.surveySeconds;
    const mark = Math.floor(state.surveyProgress * 4);
    if (mark > state.lastTickMark) {
      state.lastTickMark = mark;
      if (sfx) sfx.surveyTick(state.surveyProgress);
    }
    if (state.surveyProgress >= 1) {
      completeSurvey(state, target, sfx);
    }
  } else {
    if (state.surveyTarget !== target) {
      state.surveyTarget = target;
      state.surveyProgress = 0;
      state.lastTickMark = 0;
    }
    state.surveyProgress = Math.max(0, state.surveyProgress - dt / 8);
  }
}

function completeSurvey(state, index, sfx) {
  const planet = PLANETS[index];
  state.surveyed[index] = true;
  state.surveyTarget = -1;
  state.surveyProgress = 0;
  state.lastTickMark = 0;
  state.score += BALANCE.scoreSurvey + BALANCE.scoreDiscovery
    + BALANCE.scorePerCargoUnit * BALANCE.cargoUnitsPerSurvey;
  state.cargoUnits += BALANCE.cargoUnitsPerSurvey;
  state.cargo.push({ name: planet.resource[0], glyph: planet.resource[1], units: BALANCE.cargoUnitsPerSurvey });
  pushLog(
    state,
    `${planet.resource[1]} ${planet.name} charted: ${planet.discovery} (+${BALANCE.cargoUnitsPerSurvey} ${planet.resource[0]})`,
  );
  if (sfx) sfx.discovery();
}

function endGame(state, won, reason, sfx) {
  state.phase = won ? 'won' : 'lost';
  state.loseReason = reason;
  state.waypoint = null;
  state.ship.thrusting = false;
  if (sfx) {
    sfx.setThrust(0);
    sfx.gameOver(won);
  }
}

export { ASTEROID_COUNT, clamp };
