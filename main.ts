// main.ts — the entry's hand-in program (Node 22, standard library only).
// It copies game/ and screenshots/ from this repository into the output
// directory and writes /output/dossier.json with buildDossier from the
// kit's library, exactly as the bounty requires. It runs twice in the
// grader and must write the same bytes both times, so it copies files in
// sorted order and writes nothing that depends on the time or the machine.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)));
const outDir = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');

// Never write the output over the repository itself: that would delete
// game/ and screenshots/ from the entry before copying them.
if (outDir === repoRoot || outDir.startsWith(repoRoot + '/')) {
  fail(`MAKEFUN_OUTPUT_DIR (${outDir}) must not be the repository or inside it`);
}

const gameDir = join(repoRoot, 'game');
const shotsDir = join(repoRoot, 'screenshots');

function fail(message: string): never {
  throw new Error(`main.ts: ${message}`);
}

function listFilesSorted(dir: string): string[] {
  return readdirSync(dir).sort();
}

function copyTreeSorted(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true });
  for (const name of listFilesSorted(src)) {
    const from = join(src, name);
    const to = join(dest, name);
    const st = statSync(from);
    if (st.isDirectory()) {
      copyTreeSorted(from, to);
    } else if (st.isFile()) {
      cpSync(from, to);
    }
    // Symlinks and anything else are skipped: the gate only takes files.
  }
}

// --- checks before writing anything --------------------------------------
if (!existsSync(join(gameDir, 'index.html'))) {
  fail('game/index.html is missing');
}
if (!existsSync(shotsDir)) {
  fail('screenshots/ is missing');
}
const shotNames = listFilesSorted(shotsDir).filter((n) => !n.startsWith('.'));
if (shotNames.length < 3 || shotNames.length > 4) {
  fail(`screenshots/ must hold 3 or 4 images, found ${shotNames.length}`);
}
for (const name of shotNames) {
  const bytes = readFileSync(join(shotsDir, name));
  if (bytes.length > 262144) {
    fail(`screenshot ${name} is over 256 KiB (${bytes.length} bytes)`);
  }
}

// --- write the output -----------------------------------------------------
mkdirSync(outDir, { recursive: true });
rmSync(join(outDir, 'game'), { recursive: true, force: true });
rmSync(join(outDir, 'screenshots'), { recursive: true, force: true });
copyTreeSorted(gameDir, join(outDir, 'game'));
copyTreeSorted(shotsDir, join(outDir, 'screenshots'));

const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
if (dossier.length === 0) fail('buildDossier wrote an empty dossier');

console.log(`wrote ${join(outDir, 'dossier.json')} (${dossier.length} bytes)`);
console.log(`game files + ${shotNames.length} screenshots copied to ${outDir}`);
