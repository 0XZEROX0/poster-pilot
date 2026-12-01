// Bundles the app's automatic-penalty code (src/data/autopen.ts) for the workflow's code nodes:
//   node n8n/penalties/bundle.mjs   ->  n8n/penalties/planner.bundle.js  (then node n8n/penalties/build.cjs)
// Firebase is left out: only plain functions are used. tests/autopen-n8n.test.ts checks the file is current.
import fs from 'fs'
import { build } from 'rolldown'

export async function bundle() {
  const out = await build({
    input: new URL('./entry.ts', import.meta.url).pathname,
    treeshake: { moduleSideEffects: false },
    external: [/^firebase/],
    platform: 'neutral',
    logLevel: 'silent',
    output: { format: 'iife', name: 'AP', minify: { mangle: false, compress: true } },
    write: false,
  })
  return out.output[0].code
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  fs.writeFileSync(new URL('./planner.bundle.js', import.meta.url), await bundle())
}
