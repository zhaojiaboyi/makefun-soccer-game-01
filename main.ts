// Entrypoint for the Backstreet Strikers soccer game. The grader runs
// this twice and requires byte-identical output, so everything here is
// a plain copy plus the dossier builder: no timestamps, no random
// file order, no network.
import { cp, mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const entryDir = new URL('.', import.meta.url).pathname;
const outDir = process.env.MAKEFUN_OUTPUT_DIR || join(entryDir, 'out');

async function main() {
  // Start from a clean output directory so a stale file from an
  // earlier run can never leak into the graded bundle.
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });

  // The game itself, and the four screenshots rendered for it.
  await cp(join(entryDir, 'game'), join(outDir, 'game'), { recursive: true });
  await cp(join(entryDir, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });

  // The dossier is the graded artefact: it embeds the game source and
  // the screenshots, with the kit's size caps enforced. buildDossier
  // returns the dossier bytes; the entrypoint writes them out.
  const dossierBytes = await buildDossier(outDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
  });
  await writeFile(join(outDir, 'dossier.json'), dossierBytes);

  // One line in the build log saying what was produced, so a failed
  // or empty run is visible without opening the dossier.
  const dossier = await stat(join(outDir, 'dossier.json'));
  console.log(`dossier.json: ${dossier.size} bytes, game + 4 screenshots copied to ${outDir}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
