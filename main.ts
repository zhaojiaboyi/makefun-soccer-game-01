// Entrypoint for the Backstreet Strikers soccer game. The grader runs
// this twice and requires byte-identical output, so everything here is
// a plain copy plus the dossier builder: no timestamps, no random
// file order, no network.
import { chmod, cp, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildDossier } from './vendor/makefun-game.ts';

const entryDir = new URL('.', import.meta.url).pathname;
const outDir = process.env.MAKEFUN_OUTPUT_DIR || join(entryDir, 'out');

// Normalize the modes of everything handed in: the grader copies from a
// read-only snapshot, so copied files would otherwise keep mode 0444 and
// copied directories 0555. The output must be plain 0644 files / 0755 dirs.
async function normalizeModes(dir: string): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      await normalizeModes(path);
      await chmod(path, 0o755);
    } else if (entry.isFile()) {
      await chmod(path, 0o644);
    }
  }
}

async function main() {
  // The grader's /output is a mount point owned by root: the program may
  // write inside it but must never remove, rename or recreate the
  // directory itself (rm -rf /output fails EACCES). So only clear the
  // entries inside it; the directory starts empty anyway.
  await mkdir(outDir, { recursive: true });
  for (const entry of await readdir(outDir)) {
    await rm(join(outDir, entry), { recursive: true, force: true });
  }

  // The game itself, and the four screenshots rendered for it.
  await cp(join(entryDir, 'game'), join(outDir, 'game'), { recursive: true });
  await cp(join(entryDir, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
  await normalizeModes(outDir);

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
  await chmod(join(outDir, 'dossier.json'), 0o644);

  // One line in the build log saying what was produced, so a failed
  // or empty run is visible without opening the dossier.
  const dossier = await stat(join(outDir, 'dossier.json'));
  console.log(`dossier.json: ${dossier.size} bytes, game + 4 screenshots copied to ${outDir}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
