// Starlight Cartographer — world data.
// One job: every fixed fact about the Veyla Reach system (positions, sizes,
// colours, resources, discoveries) plus the balance numbers and the seeded
// random helpers that keep the starfield and the asteroid belt identical on
// every load. No rendering, no input, no audio in here.

export const WORLD_W = 3200;
export const WORLD_H = 2000;

// Mission clock: 8 minutes of survey window.
export const MISSION_SECONDS = 480;

// --- Balance (tuned so a clean full run scores a little over a thousand) ---
export const BALANCE = {
  fuelStart: 100,
  fuelThrustPerSec: 2,
  fuelIdlePerSec: 0.12,
  fuelPodBonus: 30,
  fuelStationPerSec: 30,
  hullStart: 100,
  hullAsteroidHit: 9,
  hullFlarePerSec: 3,
  shipThrust: 260,
  shipDrag: 0.25,
  shipMaxSpeed: 430,
  shipRadius: 13,
  surveySeconds: 4,
  surveyRangeBonus: 70,
  scoreSurvey: 100,
  scoreDiscovery: 50,
  scorePerCargoUnit: 10,
  cargoUnitsPerSurvey: 3,
  dockSpeedMax: 140,
};

// --- The star ---
export const STAR = {
  name: 'Veyla',
  x: 330,
  y: 1150,
  radius: 120,
  flareRadius: 430,
  color: '#ffb347',
  core: '#fff3c4',
};

// --- Home base ---
export const STATION = {
  name: 'Solace Anchorage',
  x: 770,
  y: 1150,
  radius: 46,
  color: '#8fd8ff',
};

// --- The six uncharted planets ---
// resource: [name, glyph] — the glyph is drawn in the HUD cargo line.
// discovery: the strange thing the log records when the survey lands.
export const PLANETS = [
  {
    name: 'Emberfall', x: 560, y: 420, radius: 78,
    color: '#ff7a3c', dark: '#8a2f0e', surface: 'lava',
    resource: ['Ignis Ore', '\u25C6'],
    discovery: 'glass rivers of cooling lava',
  },
  {
    name: 'Tideglass', x: 1330, y: 330, radius: 64,
    color: '#4fd8e8', dark: '#0e5a6b', surface: 'ocean',
    resource: ['Tideglass Pearls', '\u25C7'],
    discovery: 'tide-pools that sing at dusk',
  },
  {
    name: 'Hollowspire', x: 2080, y: 430, radius: 72,
    color: '#c9a7ff', dark: '#4a2f8a', surface: 'spires',
    resource: ['Spire Alloy', '\u25B2'],
    discovery: 'a spire humming at 41 Hz',
  },
  {
    name: 'Verdant Hollow', x: 2620, y: 1050, radius: 84,
    color: '#7ddc5a', dark: '#1f5c17', surface: 'forest',
    resource: ['Bloom Spores', '\u273F'],
    discovery: 'spores that glow when touched',
  },
  {
    name: 'Frostmere', x: 2050, y: 1620, radius: 70,
    color: '#bfe9ff', dark: '#3d6f8f', surface: 'ice',
    resource: ['Frostmere Ice', '\u2744'],
    discovery: 'a frozen ocean, warm at its heart',
  },
  {
    name: 'The Shattered Ring', x: 1150, y: 1650, radius: 88,
    color: '#e8b64f', dark: '#7a5a17', surface: 'ringed',
    resource: ['Ring Shards', '\u25CE'],
    discovery: 'a wrecked ring-world, still turning',
  },
];

// --- Drifting fuel pods: +30 fuel each, one pickup each ---
export const POD_SPOTS = [
  { x: 950, y: 700 },
  { x: 1700, y: 900 },
  { x: 2450, y: 900 },
  { x: 1500, y: 1400 },
];

// --- The asteroid belt between Hollowspire and Verdant Hollow ---
export const ASTEROID_REGION = { x0: 2250, y0: 620, x1: 2900, y1: 1450 };
export const ASTEROID_COUNT = 22;

// Ship launch point: just clear of the station ring.
export const LAUNCH = { x: 880, y: 1150 };

// --- Seeded random: the same seed always builds the same sky ---
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Background stars, spread over a field a little larger than the world so
// the camera never shows an empty edge.
export function makeStarfield(seed, count) {
  const rnd = mulberry32(seed);
  const stars = [];
  for (let i = 0; i < count; i++) {
    stars.push({
      x: rnd() * (WORLD_W + 400) - 200,
      y: rnd() * (WORLD_H + 400) - 200,
      r: 0.6 + rnd() * 1.7,
      twinkle: rnd() * Math.PI * 2,
      warm: rnd() < 0.22,
    });
  }
  return stars;
}

// Asteroids: irregular rocks scattered through the belt region.
export function makeAsteroids(seed) {
  const rnd = mulberry32(seed);
  const rocks = [];
  for (let i = 0; i < ASTEROID_COUNT; i++) {
    const verts = [];
    const n = 7 + Math.floor(rnd() * 4);
    for (let v = 0; v < n; v++) {
      const ang = (v / n) * Math.PI * 2;
      verts.push({ a: ang, d: 0.72 + rnd() * 0.5 });
    }
    rocks.push({
      x: ASTEROID_REGION.x0 + rnd() * (ASTEROID_REGION.x1 - ASTEROID_REGION.x0),
      y: ASTEROID_REGION.y0 + rnd() * (ASTEROID_REGION.y1 - ASTEROID_REGION.y0),
      radius: 16 + rnd() * 22,
      spin: (rnd() - 0.5) * 0.5,
      rot: rnd() * Math.PI * 2,
      verts,
      shade: 0.75 + rnd() * 0.4,
      cooldown: 0,
    });
  }
  return rocks;
}

// --- Small helpers shared by sim and render ---
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

// "T+03:24" style clock, and the "08:00" window label.
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
