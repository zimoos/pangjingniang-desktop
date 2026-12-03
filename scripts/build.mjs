import{build}from'esbuild';import{mkdir}from'node:fs/promises';
await mkdir('dist',{recursive:true});
await build({entryPoints:['vendor/superagent/core/index.ts'],outfile:'dist/superagent.mjs',bundle:true,platform:'node',format:'esm',target:'node24'});
