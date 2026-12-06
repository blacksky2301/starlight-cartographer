// Starlight Cartographer — rendering.
// One job: draw the whole game on one canvas from the simulation state —
// the starfield, Veyla and its flare ring, six planets that each read as a
// place, the station, pods, the asteroid belt, the Kestrel with its engine
// flame, and the HUD (fuel, hull, clock, cargo, surveyed count, score, the
// four-line discovery log, planet chips). Title, pause and end screens are
// overlays drawn here too. Nothing here changes the state.

import {
  ASTEROID_REGION, BALANCE, MISSION_SECONDS, PLANETS, STAR, STATION,
  WORLD_H, WORLD_W, clamp, dist, formatClock, mulberry32,
} from './data.js';
import { surveyedCount } from './sim.js';

const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

// Camera: follow the ship, clamped so the view never leaves the world.
export function cameraFor(state, w, h) {
  const cx = clamp(state.ship.x - w / 2, 0, Math.max(0, WORLD_W - w));
  const cy = clamp(state.ship.y - h / 2, 0, Math.max(0, WORLD_H - h));
  return { x: cx, y: cy };
}

// The one entry point. `nowMs` drives twinkle and pulses; pass a fixed
// value and the frame is perfectly reproducible (screenshots do this).
export function drawGame(ctx, state, w, h, nowMs) {
  ctx.clearRect(0, 0, w, h);
  drawSpace(ctx, w, h);
  const cam = cameraFor(state, w, h);
  ctx.save();
  ctx.translate(-cam.x, -cam.y);
  drawStars(ctx, state, cam, w, h, nowMs);
  drawNebulae(ctx);
  drawOrbitGuides(ctx);
  drawFlareRing(ctx, nowMs);
  drawStar(ctx, nowMs);
  for (let i = 0; i < PLANETS.length; i++) drawPlanet(ctx, PLANETS[i], i, state.surveyed[i], nowMs);
  drawStation(ctx, nowMs);
  for (const pod of state.pods) if (!pod.taken) drawPod(ctx, pod, nowMs);
  for (const rock of state.asteroids) drawAsteroid(ctx, rock);
  drawWaypoint(ctx, state, nowMs);
  drawSurveyBeam(ctx, state, nowMs);
  drawShip(ctx, state, nowMs);
  ctx.restore();
  // Edge arrows live in screen space, after the world transform is undone.
  drawEdgeArrows(ctx, state, cam, w, h);
  drawHud(ctx, state, w);
  if (state.phase === 'playing' || state.phase === 'paused') drawObjective(ctx, state);
  drawChartPanel(ctx, state, w, nowMs);
  // The log belongs to flight. Title and end panels carry their own
  // summary, so log lines never peek out from behind them.
  if (state.phase === 'playing' || state.phase === 'paused') drawLog(ctx, state, w, h);
  drawSurveyBar(ctx, state, cam, w, h);
  if (state.phase === 'title') drawTitle(ctx, w, h, nowMs);
  if (state.phase === 'paused') drawPaused(ctx, w, h);
  if (state.phase === 'won' || state.phase === 'lost') drawEnd(ctx, state, w, h, nowMs);
}

function drawSpace(ctx, w, h) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#050914');
  g.addColorStop(0.55, '#0a1024');
  g.addColorStop(1, '#04060d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function drawStars(ctx, state, cam, w, h, nowMs) {
  for (const s of state.stars) {
    // Parallax: the field drifts at 12% of the camera, so the sky feels deep.
    const sx = s.x - cam.x * 0.12;
    const sy = s.y - cam.y * 0.12;
    // Cull in screen space: the translate puts (sx, sy) at (sx - cam.x, sy - cam.y).
    if (sx - cam.x < -20 || sx - cam.x > w + 20 || sy - cam.y < -20 || sy - cam.y > h + 20) continue;
    const tw = 0.55 + 0.45 * Math.sin(nowMs / 700 + s.twinkle);
    ctx.globalAlpha = tw;
    ctx.fillStyle = s.warm ? '#ffe9c4' : '#dfe9ff';
    ctx.beginPath();
    ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
    ctx.fill();
    // The brightest few wear a cross sparkle, so the sky has depth cues.
    if (s.r > 1.95) {
      ctx.globalAlpha = tw * 0.5;
      ctx.strokeStyle = s.warm ? '#ffe9c4' : '#dfe9ff';
      ctx.lineWidth = 1;
      const L = s.r * 4.2;
      ctx.beginPath();
      ctx.moveTo(sx - L, sy);
      ctx.lineTo(sx + L, sy);
      ctx.moveTo(sx, sy - L);
      ctx.lineTo(sx, sy + L);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function drawNebulae(ctx) {
  const blobs = [
    { x: 1500, y: 700, r: 520, c: 'rgba(84, 62, 170, 0.17)' },
    { x: 700, y: 1700, r: 460, c: 'rgba(24, 110, 135, 0.16)' },
    { x: 2700, y: 300, r: 420, c: 'rgba(170, 72, 66, 0.13)' },
    { x: 2350, y: 1650, r: 480, c: 'rgba(30, 80, 150, 0.13)' },
  ];
  for (const b of blobs) {
    const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
    g.addColorStop(0, b.c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFlareRing(ctx, nowMs) {
  const pulse = 0.10 + 0.04 * Math.sin(nowMs / 900);
  ctx.strokeStyle = `rgba(255, 120, 60, ${pulse})`;
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 18]);
  ctx.beginPath();
  ctx.arc(STAR.x, STAR.y, STAR.flareRadius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(255, 140, 70, 0.75)';
  ctx.font = `11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('FLARE ZONE', STAR.x, STAR.y - STAR.flareRadius - 10);
}

// Faint chart rings at each world's distance from Veyla: the system
// reads as one mapped place, and empty frame still carries structure.
function drawOrbitGuides(ctx) {
  ctx.save();
  ctx.strokeStyle = 'rgba(140, 190, 255, 0.07)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 9]);
  for (const p of PLANETS) {
    ctx.beginPath();
    ctx.arc(STAR.x, STAR.y, dist(STAR.x, STAR.y, p.x, p.y), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStar(ctx, nowMs) {
  const flicker = 1 + 0.03 * Math.sin(nowMs / 300);
  const g = ctx.createRadialGradient(STAR.x, STAR.y, 0, STAR.x, STAR.y, STAR.radius * 2.1);
  g.addColorStop(0, 'rgba(255, 240, 190, 0.95)');
  g.addColorStop(0.25, 'rgba(255, 178, 80, 0.55)');
  g.addColorStop(0.6, 'rgba(255, 120, 40, 0.16)');
  g.addColorStop(1, 'rgba(255, 120, 40, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(STAR.x, STAR.y, STAR.radius * 2.1 * flicker, 0, Math.PI * 2);
  ctx.fill();
  const core = ctx.createRadialGradient(
    STAR.x - 18, STAR.y - 18, 4, STAR.x, STAR.y, STAR.radius,
  );
  core.addColorStop(0, '#fff8dc');
  core.addColorStop(0.6, '#ffc46b');
  core.addColorStop(1, '#ff7a2e');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(STAR.x, STAR.y, STAR.radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.font = `bold 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('VEYLA', STAR.x, STAR.y + STAR.radius + 24);
}

// --- Planets: one surface style each, seeded so it never changes ---
function surfaceFeatures(ctx, planet, index) {
  const rnd = mulberry32(9000 + index * 77);
  const { x, y, radius: r } = planet;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  if (planet.surface === 'lava') {
    ctx.strokeStyle = 'rgba(255, 220, 120, 0.85)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      let px = x - r + rnd() * r * 0.6;
      let py = y - r + rnd() * r * 2;
      ctx.moveTo(px, py);
      for (let s = 0; s < 4; s++) {
        px += 12 + rnd() * 26;
        py += (rnd() - 0.5) * 30;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(60, 8, 0, 0.5)';
    for (let i = 0; i < 9; i++) {
      ctx.beginPath();
      ctx.arc(x + (rnd() - 0.5) * r * 1.5, y + (rnd() - 0.5) * r * 1.5, 4 + rnd() * 12, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (planet.surface === 'ocean') {
    ctx.strokeStyle = 'rgba(220, 250, 255, 0.5)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.arc(x + (rnd() - 0.5) * r, y + (rnd() - 0.5) * r, 10 + rnd() * 26, rnd() * 6, rnd() * 3 + 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.ellipse(x + (rnd() - 0.5) * r * 1.4, y + (rnd() - 0.5) * r * 1.4, 12 + rnd() * 22, 4 + rnd() * 6, rnd() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (planet.surface === 'spires') {
    ctx.fillStyle = 'rgba(230, 210, 255, 0.8)';
    for (let i = 0; i < 11; i++) {
      const bx = x + (rnd() - 0.5) * r * 1.7;
      const by = y + r * (0.2 + rnd() * 0.7);
      const wdt = 6 + rnd() * 10;
      const hgt = 14 + rnd() * 34;
      ctx.beginPath();
      ctx.moveTo(bx - wdt, by);
      ctx.lineTo(bx, by - hgt);
      ctx.lineTo(bx + wdt, by);
      ctx.closePath();
      ctx.fill();
    }
  } else if (planet.surface === 'forest') {
    ctx.fillStyle = 'rgba(20, 70, 20, 0.55)';
    for (let i = 0; i < 12; i++) {
      ctx.beginPath();
      ctx.arc(x + (rnd() - 0.5) * r * 1.6, y + (rnd() - 0.5) * r * 1.6, 8 + rnd() * 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(190, 255, 140, 0.5)';
    for (let i = 0; i < 14; i++) {
      ctx.beginPath();
      ctx.arc(x + (rnd() - 0.5) * r * 1.6, y + (rnd() - 0.5) * r * 1.6, 1.5 + rnd() * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (planet.surface === 'ice') {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      let px = x - r + rnd() * r * 2;
      let py = y - r + rnd() * r * 2;
      ctx.moveTo(px, py);
      for (let s = 0; s < 3; s++) {
        px += (rnd() - 0.5) * 50;
        py += (rnd() - 0.5) * 50;
        ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
  } else if (planet.surface === 'ringed') {
    ctx.fillStyle = 'rgba(60, 35, 5, 0.5)';
    for (let i = 0; i < 10; i++) {
      ctx.beginPath();
      ctx.arc(x + (rnd() - 0.5) * r * 1.5, y + (rnd() - 0.5) * r * 1.5, 4 + rnd() * 11, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawPlanet(ctx, planet, index, charted, nowMs) {
  const { x, y, radius: r } = planet;
  // Atmosphere glow.
  const glow = ctx.createRadialGradient(x, y, r * 0.8, x, y, r * 1.45);
  glow.addColorStop(0, 'rgba(0,0,0,0)');
  glow.addColorStop(1, planet.color + '44');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.45, 0, Math.PI * 2);
  ctx.fill();
  // Body.
  const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  body.addColorStop(0, planet.color);
  body.addColorStop(0.75, planet.color);
  body.addColorStop(1, planet.dark);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  surfaceFeatures(ctx, planet, index);
  // The Shattered Ring wears its broken ring.
  if (planet.surface === 'ringed') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.42);
    ctx.strokeStyle = 'rgba(232, 182, 79, 0.75)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.65, r * 0.42, 0, 0.15, Math.PI - 0.4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(232, 182, 79, 0.4)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.85, r * 0.55, 0, Math.PI + 0.3, Math.PI * 2 - 0.2);
    ctx.stroke();
    ctx.restore();
  }
  // Rim light + outline.
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  // Charted planets wear a green ring and a tick.
  if (charted) {
    ctx.strokeStyle = '#59e391';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(x, y, r + 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Label + survey reach ring while it is the active target.
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 14px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(planet.name.toUpperCase(), x, y + r + 22);
  ctx.fillStyle = planet.color;
  ctx.font = `12px ${FONT}`;
  ctx.fillText(`${planet.resource[1]} ${planet.resource[0]}`, x, y + r + 40);
}

function drawStation(ctx, nowMs) {
  const { x, y, radius: r } = STATION;
  const blink = 0.5 + 0.5 * Math.sin(nowMs / 240);
  ctx.strokeStyle = '#8fd8ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(nowMs / 6000);
  ctx.strokeStyle = 'rgba(143, 216, 255, 0.8)';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = '#cfeeff';
  ctx.beginPath();
  ctx.arc(x, y, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = `rgba(255, 90, 90, ${0.4 + 0.6 * blink})`;
  ctx.beginPath();
  ctx.arc(x + r, y - r * 0.55, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 13px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('SOLACE ANCHORAGE', x, y + r + 22);
  ctx.fillStyle = '#8fd8ff';
  ctx.font = `11px ${FONT}`;
  ctx.fillText('DOCK + REFUEL', x, y + r + 38);
}

function drawPod(ctx, pod, nowMs) {
  const bob = Math.sin(nowMs / 500 + pod.x) * 3;
  const glow = ctx.createRadialGradient(pod.x, pod.y + bob, 0, pod.x, pod.y + bob, 26);
  glow.addColorStop(0, 'rgba(120, 255, 170, 0.5)');
  glow.addColorStop(1, 'rgba(120, 255, 170, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(pod.x, pod.y + bob, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1d5c33';
  ctx.strokeStyle = '#7dffab';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(pod.x, pod.y + bob, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#7dffab';
  ctx.font = `bold 11px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('F', pod.x, pod.y + bob + 4);
}

function drawAsteroid(ctx, rock) {
  ctx.save();
  ctx.translate(rock.x, rock.y);
  ctx.rotate(rock.rot);
  const path = () => {
    ctx.beginPath();
    for (let i = 0; i < rock.verts.length; i++) {
      const v = rock.verts[i];
      const px = Math.cos(v.a) * rock.radius * v.d;
      const py = Math.sin(v.a) * rock.radius * v.d;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };
  // Lit from the upper left, dark belly below: a rock with mass, not a
  // flat tan blob pasted over whatever it drifts across.
  const g = ctx.createRadialGradient(
    -rock.radius * 0.45, -rock.radius * 0.5, rock.radius * 0.15,
    0, 0, rock.radius * 1.25,
  );
  const s = rock.shade;
  g.addColorStop(0, `rgb(${Math.floor(168 * s)}, ${Math.floor(148 * s)}, ${Math.floor(128 * s)})`);
  g.addColorStop(0.55, `rgb(${Math.floor(104 * s)}, ${Math.floor(92 * s)}, ${Math.floor(80 * s)})`);
  g.addColorStop(1, `rgb(${Math.floor(52 * s)}, ${Math.floor(46 * s)}, ${Math.floor(42 * s)})`);
  path();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.save();
  path();
  ctx.clip();
  ctx.fillStyle = 'rgba(30, 24, 20, 0.45)';
  const rnd = mulberry32(Math.floor(rock.x * 7 + rock.y * 13));
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc((rnd() - 0.5) * rock.radius * 1.1, (rnd() - 0.5) * rock.radius * 1.1,
      2.5 + rnd() * rock.radius * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  path();
  ctx.strokeStyle = 'rgba(235, 214, 190, 0.5)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawWaypoint(ctx, state, nowMs) {
  if (!state.waypoint) return;
  const ship = state.ship;
  ctx.strokeStyle = 'rgba(140, 220, 255, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 8]);
  ctx.beginPath();
  ctx.moveTo(ship.x, ship.y);
  ctx.lineTo(state.waypoint.x, state.waypoint.y);
  ctx.stroke();
  ctx.setLineDash([]);
  const pulse = 10 + 3 * Math.sin(nowMs / 250);
  ctx.strokeStyle = '#8cdcff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(state.waypoint.x, state.waypoint.y, pulse, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(state.waypoint.x - 6, state.waypoint.y);
  ctx.lineTo(state.waypoint.x + 6, state.waypoint.y);
  ctx.moveTo(state.waypoint.x, state.waypoint.y - 6);
  ctx.lineTo(state.waypoint.x, state.waypoint.y + 6);
  ctx.stroke();
}

// The scan, made visible: a dashed beam from the Kestrel to the world
// being surveyed, a reticle turning on its limb, and pulses travelling
// home along the beam as the survey fills.
function drawSurveyBeam(ctx, state, nowMs) {
  if (state.surveyTarget < 0 || state.phase !== 'playing') return;
  const p = PLANETS[state.surveyTarget];
  const ship = state.ship;
  ctx.save();
  ctx.strokeStyle = p.color;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 6]);
  ctx.lineDashOffset = -nowMs / 45;
  ctx.beginPath();
  ctx.moveTo(ship.x, ship.y);
  ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // Pulses run from planet to ship: data coming home.
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 5; i++) {
    const t = 1 - ((nowMs / 1100 + i / 5) % 1);
    const x = ship.x + (p.x - ship.x) * t;
    const y = ship.y + (p.y - ship.y) * t;
    ctx.globalAlpha = 0.35 + 0.65 * (1 - t);
    ctx.beginPath();
    ctx.arc(x, y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Reticle brackets on the limb, turning slowly.
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = p.color;
  ctx.lineWidth = 3;
  const rr = p.radius + 16;
  const base = nowMs / 1600;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, rr, base + i * Math.PI / 2, base + i * Math.PI / 2 + 0.55);
    ctx.stroke();
  }
  ctx.restore();
}

// The Kestrel: a slim dart with swept wings, a cyan canopy, and a flame
// that flickers whenever the engines are lit.
function drawShip(ctx, state, nowMs) {
  const ship = state.ship;
  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.angle);
  ctx.scale(1.18, 1.18);
  if (ship.thrusting) {
    const flick = 16 + 7 * Math.sin(nowMs / 38) + 4 * Math.sin(nowMs / 13);
    const flame = ctx.createLinearGradient(-12, 0, -12 - flick, 0);
    flame.addColorStop(0, 'rgba(255, 220, 120, 0.95)');
    flame.addColorStop(0.5, 'rgba(255, 130, 40, 0.8)');
    flame.addColorStop(1, 'rgba(255, 80, 20, 0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-11, -4.5);
    ctx.lineTo(-12 - flick, 0);
    ctx.lineTo(-11, 4.5);
    ctx.closePath();
    ctx.fill();
  }
  const hullGrad = ctx.createLinearGradient(0, -12, 0, 12);
  hullGrad.addColorStop(0, '#e8eef7');
  hullGrad.addColorStop(0.6, '#9fb2cc');
  hullGrad.addColorStop(1, '#5d6f8c');
  ctx.fillStyle = hullGrad;
  ctx.strokeStyle = '#2c3a52';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(19, 0);
  ctx.lineTo(-8, -12);
  ctx.lineTo(-13, -6);
  ctx.lineTo(-9, 0);
  ctx.lineTo(-13, 6);
  ctx.lineTo(-8, 12);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#59e6ff';
  ctx.beginPath();
  ctx.arc(6, 0, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // A soft glow so the ship reads at a glance when the frame is shrunk.
  const glow = ctx.createRadialGradient(ship.x, ship.y, 0, ship.x, ship.y, 34);
  glow.addColorStop(0, 'rgba(160, 220, 255, 0.18)');
  glow.addColorStop(1, 'rgba(160, 220, 255, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(ship.x, ship.y, 34, 0, Math.PI * 2);
  ctx.fill();
}

// Small coloured arrows at the screen edge for uncharted planets off-view.
function drawEdgeArrows(ctx, state, cam, w, h) {
  ctx.save();
  for (let i = 0; i < PLANETS.length; i++) {
    if (state.surveyed[i]) continue;
    const p = PLANETS[i];
    const sx = p.x - cam.x;
    const sy = p.y - cam.y;
    if (sx > 40 && sx < w - 40 && sy > 60 && sy < h - 40) continue;
    const cx = clamp(sx, 30, w - 30);
    const cy = clamp(sy, 70, h - 30);
    const ang = Math.atan2(sy - cy, sx - cx);
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-7, -7);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.rotate(-ang);
    ctx.translate(-cx, -cy);
  }
  ctx.restore();
}

// --- HUD ---
function bar(ctx, x, y, wdt, hgt, frac, color, label, value) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillRect(x - 1, y - 1, wdt + 2, hgt + 2);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(x, y, wdt, hgt);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(0, wdt * clamp(frac, 0, 1)), hgt);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 12px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 5);
  ctx.textAlign = 'right';
  ctx.fillText(value, x + wdt, y - 5);
}

function drawHud(ctx, state, w) {
  ctx.fillStyle = 'rgba(4, 8, 18, 0.72)';
  ctx.fillRect(0, 0, w, 46);
  ctx.fillStyle = 'rgba(140, 220, 255, 0.25)';
  ctx.fillRect(0, 46, w, 1);
  const fuelColor = state.fuel < 25 ? '#ff5d5d' : '#59e391';
  const hullColor = state.hull < 30 ? '#ff5d5d' : '#ffb347';
  bar(ctx, 16, 26, 130, 10, state.fuel / 100, fuelColor, 'FUEL', Math.ceil(state.fuel).toString());
  bar(ctx, 168, 26, 130, 10, state.hull / 100, hullColor, 'HULL', Math.ceil(state.hull).toString());
  const elapsed = formatClock(state.time);
  const total = formatClock(MISSION_SECONDS);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillText(`T+${elapsed} / ${total}`, 320, 24);
  ctx.fillStyle = state.time > MISSION_SECONDS - 60 ? '#ff8a8a' : '#9fb2cc';
  ctx.font = `11px ${FONT}`;
  ctx.fillText(state.phase === 'title' ? 'MISSION BRIEF' : 'SURVEY WINDOW', 320, 40);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 13px ${FONT}`;
  ctx.fillText(`CARGO ${state.cargoUnits}`, w - 330, 24);
  ctx.fillText(`SURVEYED ${surveyedCount(state)}/6`, w - 210, 24);
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`SCORE ${state.score}`, w - 16, 24);
  ctx.fillStyle = '#9fb2cc';
  ctx.font = `11px ${FONT}`;
  const cargoNames = state.cargo.map((c) => `${c.glyph}${c.units}`).join(' ');
  ctx.fillText(cargoNames || 'NO CARGO YET', w - 330, 40);
  ctx.fillText(state.waypoint ? 'AUTOPILOT ENGAGED' : 'WASD THRUST · CLICK TO FLY', w - 16, 40);
}

// The next world worth flying to: the autopilot's target when one is
// set, else the nearest uncharted planet, else null (time to dock).
function nextPlanet(state) {
  if (state.waypoint) {
    const i = PLANETS.findIndex((p, j) => !state.surveyed[j]
      && dist(p.x, p.y, state.waypoint.x, state.waypoint.y) < 200);
    if (i >= 0) return { planet: PLANETS[i], index: i };
  }
  let best = null;
  let bestD = Infinity;
  PLANETS.forEach((p, i) => {
    if (state.surveyed[i]) return;
    const d = dist(p.x, p.y, state.ship.x, state.ship.y);
    if (d < bestD) { bestD = d; best = { planet: p, index: i }; }
  });
  return best;
}

// The mission in one line, always on screen while flying: what to do,
// which world is next, and how far the burn is.
function drawObjective(ctx, state) {
  const next = nextPlanet(state);
  let text;
  if (next) {
    const d = Math.max(0, Math.round(
      dist(state.ship.x, state.ship.y, next.planet.x, next.planet.y) - next.planet.radius));
    text = `OBJECTIVE  Chart 6 worlds, then dock home  ·  Next: ${next.planet.name} · ${d}m`;
  } else {
    const d = Math.max(0, Math.round(
      dist(state.ship.x, state.ship.y, STATION.x, STATION.y) - STATION.radius));
    text = `OBJECTIVE  All 6 charted — dock at Solace Anchorage · ${d}m`;
  }
  ctx.font = `bold 12px ${FONT}`;
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(4, 8, 18, 0.72)';
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.4)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(14, 54, tw + 24, 26, 6);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.fillText('OBJECTIVE', 26, 71);
  ctx.fillStyle = '#e8f2ff';
  ctx.fillText(text.slice('OBJECTIVE'.length), 26 + ctx.measureText('OBJECTIVE').width, 71);
}

// The cartographer's chart, always on screen: the whole Veyla Reach
// in miniature — Veyla and her flare ring, the belt, every world in
// its colour, home, the Kestrel, and the course laid in. The legend
// under it is the survey checklist. Exploration you can read at a
// glance, and going further is a decision the map shows you.
function drawChartPanel(ctx, state, w, nowMs) {
  const pw = 196;
  const ph = 296;
  const px = w - pw - 16;
  const py = 58;
  ctx.save();
  ctx.fillStyle = 'rgba(4, 8, 18, 0.78)';
  ctx.strokeStyle = 'rgba(140, 220, 255, 0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 8);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8cdcff';
  ctx.font = `bold 11px ${FONT}`;
  ctx.fillText('VEYLA CHART', px + 10, py + 18);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`${surveyedCount(state)}/6 CHARTED`, px + pw - 10, py + 18);
  // Map proper: world coordinates scaled into the panel.
  const mx = px + 10;
  const my = py + 26;
  const mw = pw - 20;
  const mh = mw * WORLD_H / WORLD_W;
  const sx = (x) => mx + x / WORLD_W * mw;
  const sy = (y) => my + y / WORLD_H * mh;
  ctx.fillStyle = 'rgba(10, 18, 38, 0.9)';
  ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = 'rgba(140, 220, 255, 0.18)';
  ctx.strokeRect(mx, my, mw, mh);
  // The belt, shaded where the rocks bite.
  ctx.fillStyle = 'rgba(232, 182, 79, 0.13)';
  ctx.fillRect(sx(ASTEROID_REGION.x0), sy(ASTEROID_REGION.y0),
    (ASTEROID_REGION.x1 - ASTEROID_REGION.x0) / WORLD_W * mw,
    (ASTEROID_REGION.y1 - ASTEROID_REGION.y0) / WORLD_H * mh);
  // Veyla + flare ring.
  ctx.strokeStyle = 'rgba(255, 120, 60, 0.45)';
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.arc(sx(STAR.x), sy(STAR.y), STAR.flareRadius / WORLD_W * mw, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.arc(sx(STAR.x), sy(STAR.y), 5, 0, Math.PI * 2);
  ctx.fill();
  // Course laid in, under the markers.
  if (state.waypoint) {
    ctx.strokeStyle = 'rgba(140, 220, 255, 0.65)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(sx(state.ship.x), sy(state.ship.y));
    ctx.lineTo(sx(state.waypoint.x), sy(state.waypoint.y));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Worlds: colour dot, green ring once charted, pulse on the next.
  const next = nextPlanet(state);
  PLANETS.forEach((p, i) => {
    const x = sx(p.x);
    const y = sy(p.y);
    if (next && next.index === i && state.phase !== 'title') {
      ctx.strokeStyle = `rgba(255, 209, 102, ${0.55 + 0.35 * Math.sin(nowMs / 300)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
    if (state.surveyed[i]) {
      ctx.strokeStyle = '#59e391';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 6.5, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
  // Home: a cyan diamond. The Kestrel: a white dart on her heading.
  ctx.fillStyle = '#8fd8ff';
  ctx.save();
  ctx.translate(sx(STATION.x), sy(STATION.y));
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-3.5, -3.5, 7, 7);
  ctx.restore();
  ctx.save();
  ctx.translate(sx(state.ship.x), sy(state.ship.y));
  ctx.rotate(state.ship.angle);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(6, 0);
  ctx.lineTo(-4, -3.5);
  ctx.lineTo(-4, 3.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // Legend: the checklist, each world with its resource glyph.
  let ly = my + mh + 16;
  ctx.font = `bold 10px ${FONT}`;
  PLANETS.forEach((p, i) => {
    const done = state.surveyed[i];
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(px + 16, ly - 3, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = done ? '#59e391' : '#ffffff';
    ctx.fillText(p.name.toUpperCase(), px + 26, ly);
    ctx.textAlign = 'right';
    ctx.fillStyle = done ? '#59e391' : '#7d93b5';
    ctx.fillText(done ? '✓' : p.resource[1], px + pw - 10, ly);
    ly += 20;
  });
  ctx.textAlign = 'left';
  ctx.fillStyle = '#7d93b5';
  ctx.font = `9px ${FONT}`;
  ctx.fillText('◆ HOME   ▸ KESTREL   ▒ BELT', px + 10, py + ph - 9);
  ctx.restore();
}

function drawLog(ctx, state, w, h) {
  const x = 16;
  const y0 = h - 16 - state.log.length * 18;
  ctx.fillStyle = 'rgba(4, 8, 18, 0.6)';
  ctx.fillRect(x - 8, y0 - 16, 660, state.log.length * 18 + 22);
  ctx.font = `12px ${FONT}`;
  ctx.textAlign = 'left';
  state.log.forEach((line, i) => {
    ctx.fillStyle = i === state.log.length - 1 ? '#d7ecff' : '#7d93b5';
    ctx.fillText(`> ${line}`, x, y0 + i * 18 + 2);
  });
}

function drawSurveyBar(ctx, state, cam, w, h) {
  if (state.surveyTarget < 0 || state.phase !== 'playing') return;
  const p = PLANETS[state.surveyTarget];
  // Fixed under the objective pill: always readable, never covering
  // the ship or the objective line.
  const bw = 260;
  const bx = (w - bw) / 2;
  const by = 100;
  ctx.fillStyle = 'rgba(4, 8, 18, 0.75)';
  ctx.fillRect(bx - 8, by - 18, bw + 16, 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 12px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`SURVEYING ${p.name.toUpperCase()} ${Math.floor(state.surveyProgress * 100)}%`, bx + bw / 2, by - 4);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(bx, by + 2, bw, 9);
  // The fill wears the target world's colour, tying bar to planet.
  ctx.fillStyle = p.color;
  ctx.fillRect(bx, by + 2, bw * clamp(state.surveyProgress, 0, 1), 9);
}

// --- Overlays ---
function dim(ctx, w, h, alpha) {
  ctx.fillStyle = `rgba(3, 6, 14, ${alpha})`;
  ctx.fillRect(0, 0, w, h);
}

function drawTitle(ctx, w, h, nowMs) {
  dim(ctx, w, h, 0.42);
  // A briefing panel over the live system: the whole game — name, goal,
  // loop, controls — readable in one glance, world still burning around it.
  const pw = Math.min(724, w - 80);
  const ph = 356;
  const px = (w - pw) / 2;
  const py = (h - ph) / 2;
  ctx.fillStyle = 'rgba(5, 10, 24, 0.94)';
  ctx.strokeStyle = 'rgba(140, 220, 255, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 14);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#8cdcff';
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillText('S U R V E Y   S H I P   K E S T R E L   ·   T H E   V E Y L A   R E A C H', w / 2, py + 36);
  ctx.fillStyle = '#ffd166';
  ctx.font = `bold 41px ${FONT}`;
  ctx.fillText('STARLIGHT CARTOGRAPHER', w / 2, py + 82);
  ctx.fillStyle = '#e8f2ff';
  ctx.font = `15px ${FONT}`;
  ctx.fillText('Chart six uncharted worlds — then dock home before the 08:00 window closes.', w / 2, py + 112);
  // The loop in four chips: explore, survey, survive, win.
  const chips = [
    ['EXPLORE', 'WASD thrust, or click', 'a world to autopilot.'],
    ['SURVEY', 'Hold E beside a world', 'to chart it and log', 'its discovery.'],
    ['SURVIVE', 'Mind fuel, Veyla’s flare', 'and the asteroid belt.'],
    ['WIN', 'Chart all 6 worlds,', 'then dock at Solace', 'Anchorage.'],
  ];
  const cw = (pw - 56) / 4;
  chips.forEach((chip, i) => {
    const cx = px + 20 + i * (cw + 5);
    const cy = py + 132;
    ctx.fillStyle = 'rgba(20, 34, 64, 0.75)';
    ctx.strokeStyle = 'rgba(140, 220, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cw, 92, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText(chip[0], cx + cw / 2, cy + 22);
    ctx.fillStyle = '#c7d6ea';
    ctx.font = `11px ${FONT}`;
    chip.slice(1).forEach((line, j) => ctx.fillText(line, cx + cw / 2, cy + 42 + j * 15));
  });
  ctx.fillStyle = '#c7d6ea';
  ctx.font = `13px ${FONT}`;
  ctx.fillText('WASD thrust  ·  CLICK autopilot  ·  Hold E survey  ·  P pause  ·  R restart  ·  M mute', w / 2, py + 248);
  ctx.fillStyle = '#9fb2cc';
  ctx.font = `12px ${FONT}`;
  ctx.fillText('Fuel pods +30  ·  The flare ring burns hull  ·  The belt bites past Hollowspire', w / 2, py + 268);
  // One clear way in: a launch button, not another line of text.
  const blink = 0.82 + 0.18 * Math.sin(nowMs / 350);
  const bw = 340;
  const bh = 40;
  const bx = w / 2 - bw / 2;
  const by = py + 284;
  ctx.fillStyle = `rgba(38, 140, 82, ${blink})`;
  ctx.strokeStyle = 'rgba(125, 255, 171, 0.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#eafff1';
  ctx.font = `bold 16px ${FONT}`;
  ctx.fillText('▶  LAUNCH THE KESTREL', w / 2, by + 26);
  ctx.fillStyle = '#7d93b5';
  ctx.font = `11px ${FONT}`;
  ctx.fillText('click anywhere or press Enter', w / 2, by + bh + 16);
}

function drawPaused(ctx, w, h) {
  dim(ctx, w, h, 0.5);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 34px ${FONT}`;
  ctx.fillText('PAUSED', w / 2, h / 2 - 6);
  ctx.fillStyle = '#9fb2cc';
  ctx.font = `14px ${FONT}`;
  ctx.fillText('Press P to resume · R to restart', w / 2, h / 2 + 24);
}

function drawEnd(ctx, state, w, h, nowMs) {
  dim(ctx, w, h, 0.45);
  const won = state.phase === 'won';
  // Same briefing panel as the title card, so the score breakdown reads
  // clean over the station rings behind it.
  const pw = Math.min(680, w - 80);
  const ph = 324;
  const px = (w - pw) / 2;
  const py = (h - ph) / 2;
  ctx.fillStyle = 'rgba(5, 10, 24, 0.92)';
  ctx.strokeStyle = won ? 'rgba(89, 227, 145, 0.4)' : 'rgba(255, 122, 122, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 14);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#59e391' : '#ff7a7a';
  ctx.font = `bold 38px ${FONT}`;
  ctx.fillText(won ? 'CHART COMPLETE' : 'MISSION LOST', w / 2, py + 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = `15px ${FONT}`;
  if (won) {
    ctx.fillText('All six worlds charted. The Kestrel is home at Solace Anchorage.', w / 2, py + 96);
  } else {
    ctx.fillText(state.loseReason, w / 2, py + 96);
  }
  ctx.fillStyle = '#c7d6ea';
  ctx.font = `14px ${FONT}`;
  const lines = [
    `SURVEYED ${surveyedCount(state)}/6   ·   CARGO ${state.cargoUnits} units   ·   TIME T+${formatClock(state.time)}`,
    won
      ? `TIME BONUS +${Math.floor(Math.max(0, MISSION_SECONDS - state.time) / 4)}   ·   HULL BONUS +${Math.floor(state.hull / 2)}`
      : `HULL ${Math.ceil(state.hull)}   ·   FUEL ${Math.ceil(state.fuel)}`,
  ];
  lines.forEach((line, i) => ctx.fillText(line, w / 2, py + 132 + i * 26));
  // The chart, finished or not: every world, ticked or still dark.
  const short = ['EMBER', 'TIDE', 'HOLLOW', 'VERDANT', 'FROST', 'RING'];
  const cw = 96;
  const gap = 8;
  const x0 = w / 2 - (cw * 6 + gap * 5) / 2;
  PLANETS.forEach((p, i) => {
    const cx = x0 + i * (cw + gap);
    const cy = py + 186;
    const done = state.surveyed[i];
    ctx.fillStyle = done ? 'rgba(20, 52, 36, 0.85)' : 'rgba(20, 34, 64, 0.6)';
    ctx.strokeStyle = done ? 'rgba(89, 227, 145, 0.55)' : 'rgba(140, 220, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(cx, cy, cw, 40, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(cx + cw / 2, cy + 13, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = done ? '#59e391' : '#7d93b5';
    ctx.font = `bold 10px ${FONT}`;
    ctx.fillText(`${short[i]} ${done ? '✓' : '—'}`, cx + cw / 2, cy + 32);
  });
  ctx.fillStyle = '#ffd166';
  ctx.font = `bold 24px ${FONT}`;
  ctx.fillText(`FINAL SCORE  ${state.score}`, w / 2, py + 262);
  const blink = 0.65 + 0.35 * Math.sin(nowMs / 350);
  ctx.fillStyle = `rgba(89, 227, 145, ${blink})`;
  ctx.font = `bold 14px ${FONT}`;
  ctx.fillText('Press R to fly again', w / 2, py + 296);
}
