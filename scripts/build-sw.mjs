import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const distDir = resolve(root, 'dist');
const distIndex = resolve(distDir, 'index.html');
const swSrc = resolve(root, 'sw.js');
const swDist = resolve(distDir, 'sw.js');
const nojekyllSrc = resolve(root, '.nojekyll');
const nojekyllDist = resolve(distDir, '.nojekyll');

if (!existsSync(distIndex)) {
  throw new Error(`未找到构建产物: ${distIndex}`);
}

const htmlBuffer = readFileSync(distIndex);
const hash = createHash('sha256').update(htmlBuffer).digest('hex').slice(0, 20);

const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
let swContent = readFileSync(swSrc, 'utf8');

swContent = swContent
  .replace(/(const prefix='zhiyu-shell:'\+base\.pathname\+':',name=prefix\+')[0-9a-f]+(';)/, `$1${hash}$2`)
  .replace(/(version:')[0-9.]+(')/, `$1${pkg.version}$2`);

writeFileSync(swDist, swContent, 'utf8');

if (existsSync(nojekyllSrc)) {
  copyFileSync(nojekyllSrc, nojekyllDist);
}

console.log(`[build-sw] 已更新 dist/sw.js: hash=${hash}, version=${pkg.version}`);
