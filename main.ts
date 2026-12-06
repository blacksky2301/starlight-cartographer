// Starlight Cartographer — the hand-in program (Node 22, stdlib only).
// Copies this repository's game/ and the screenshots named in shots.json
// to /output and writes /output/dossier.json with buildDossier from
// vendor/makefun-game.ts, the summary the judge reads. Outside the
// grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// The program writes the same bytes on every run: it copies files and
// builds the dossier from them, nothing here reads the clock or the network.
//
// Only the manifest's screenshots are handed in. A repository can hold
// stale images the manifest no longer names (a web upload adds and
// overwrites but never deletes); copying the whole folder would hand
// the scorer more than the 4 screenshots it allows and refuse the
// entry. The manifest is the entry's own list, so it decides.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });

// The screenshots to hand in: shots.json names them; anything else in
// screenshots/ is left behind. No readable manifest, fall back to the
// first four image files by name — never more than the cap allows.
function manifestShots() {
  try {
    const list = JSON.parse(readFileSync(join(here, 'shots.json'), 'utf8'));
    const names = (Array.isArray(list) ? list : list.shots ?? [])
      .map((s) => basename(String(s.name ?? s)))
      .filter((n) => /\.(jpe?g|png)$/i.test(n));
    if (names.length) return names.slice(0, 4);
  } catch { /* fall through to the folder listing */ }
  if (!existsSync(join(here, 'screenshots'))) return [];
  return readdirSync(join(here, 'screenshots'))
    .filter((n) => /\.(jpe?g|png)$/i.test(n))
    .sort()
    .slice(0, 4);
}

for (const name of manifestShots()) {
  const src = join(here, 'screenshots', name);
  if (existsSync(src)) cpSync(src, join(out, 'screenshots', name));
}

// The scorer's own caps: only text_max_bytes shapes the dossier's bytes;
// the others refuse an entry the scorer would refuse (more than 4
// screenshots or one over 256 KiB; game/ over 993 files, 48 MiB in all,
// or a path over 1000 bytes).
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
