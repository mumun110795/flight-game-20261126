// Metro Air — Skyline Run — hand-in program for the make.fun flight game bounty.
//
// What it does, in order:
//   1. Works out where the entry goes: MAKEFUN_OUTPUT_DIR when set, else /output.
//   2. Creates that directory if needed and empties it WITHOUT removing the
//      directory itself (on the grading runner it is a mounted volume, and
//      deleting a mount point fails the whole hand-in).
//   3. Copies this repository's game/ and screenshots/ trees into it,
//      byte for byte, in sorted order so two runs agree exactly.
//   4. Writes dossier.json with the kit's buildDossier, using the bounty caps.
//
// The program is deterministic: it reads only this repository, writes only
// the output directory, and its output depends on nothing else — no clock,
// no randomness, no environment beyond the output path.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// The bounty caps, exactly as the sealed gate applies them.
const HAND_IN_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Remove every entry inside a directory while keeping the directory itself. */
function clearDirectoryContents(dir: string): void {
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

/** Copy one named tree (game/ or screenshots/) from the repo to the output. */
function copyTree(name: string): void {
  const from = join(repoRoot, name);
  const to = join(outputDir, name);
  if (!existsSync(from)) {
    throw new Error(`hand-in: this repository has no ${name}/ directory to copy`);
  }
  cpSync(from, to, { recursive: true });
}

mkdirSync(outputDir, { recursive: true });
clearDirectoryContents(outputDir);
copyTree('game');
copyTree('screenshots');

const dossierBytes = buildDossier(outputDir, HAND_IN_CAPS);
writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);

console.log(`Metro Air — Skyline Run handed in to ${outputDir} (dossier ${dossierBytes.length} bytes)`);
