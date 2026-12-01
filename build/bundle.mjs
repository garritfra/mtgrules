// Bundles the app's ES modules (app/src) into what the browser loads: app/app.js and app/cards-worker.js.
// The source stays plain modules without a framework; the bundle exists so a first visit costs one request
// instead of ~40 (measured: unbundled modules added about a second on a throttled phone).
// Usage: node build/bundle.mjs   (also run by Cloudflare's build, CI and the test server)
import * as esbuild from 'esbuild';
import { fileURLToPath } from 'node:url';

const app = p => fileURLToPath(new URL('../app/' + p, import.meta.url));
export const options = {
  entryPoints: [{ in: app('src/main.js'), out: 'app' }, { in: app('src/workers/cards.js'), out: 'cards-worker' }],
  outdir: app(''), bundle: true, format: 'esm', target: ['es2020', 'safari14'], minify: true, sourcemap: true,
  legalComments: 'none', logLevel: 'warning',
};
export const build = () => esbuild.build(options);
export const context = () => esbuild.context(options);

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = await esbuild.build({ ...options, metafile: true });
  for (const [f, o] of Object.entries(r.metafile.outputs)) if (f.endsWith('.js')) console.log(`${f.replace(/^.*app\//, 'app/')}  ${(o.bytes / 1024).toFixed(1)} KB`);
}
