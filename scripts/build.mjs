import { build } from 'esbuild';
import { existsSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

await mkdir('dist', {recursive: true});
await build({
  entryPoints: ['vendor/superagent/core/index.ts'],
  outfile: 'dist/superagent.mjs',
  bundle: true, platform: 'node', format: 'esm', target: 'node24',
});

const character = 'public/character';
const rigFiles = ['core.js', 'renderer.js', 'model.js', 'avatar.moc3', 'texture-0.png'];
const hasRig = rigFiles.every(name => existsSync(join(character, name)));
await copyFile(join(character, hasRig ? 'live2d.html' : 'icon.html'), join(character, 'index.html'));
