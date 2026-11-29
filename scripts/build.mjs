// Construit www/ : application regroupée (esbuild), styles et police embarquée.
import { build } from 'esbuild';
import { readFileSync, rmSync, mkdirSync, copyFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
rmSync('www', { recursive: true, force: true });
mkdirSync('www', { recursive: true });
await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome90'],
  outfile: 'www/app.js',
  loader: { '.woff2': 'file' },
  assetNames: 'fonts/[name]',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  logLevel: 'info',
});
copyFileSync('src/index.html', 'www/index.html');
