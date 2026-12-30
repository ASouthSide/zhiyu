import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const distDir = resolve(root, 'dist');
const distIndex = resolve(distDir, 'index.html');
const swTemplate = resolve(root, 'src/sw.template.js');
const swDist = resolve(distDir, 'sw.js');
const rootIndex = resolve(root, 'index.html');
const rootSw = resolve(root, 'sw.js');
const nojekyllSrc = resolve(root, '.nojekyll');
const nojekyllDist = resolve(distDir, '.nojekyll');

if (!existsSync(distIndex)) {
  throw new Error(`未找到构建产物: ${distIndex}`);
}

// 统一使用 LF 换行符，确保本地 SHA-256 与 GitHub Pages 托管字节流逐字节一致
const htmlContent = readFileSync(distIndex, 'utf8').replace(/\r\n/g, '\n');
const htmlBuffer = Buffer.from(htmlContent, 'utf8');
writeFileSync(distIndex, htmlBuffer);
writeFileSync(rootIndex, htmlBuffer);

const hash = createHash('sha256').update(htmlBuffer).digest('hex').slice(0, 20);

const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
let swContent = readFileSync(swTemplate, 'utf8').replace(/\r\n/g, '\n');

swContent = swContent
  .replace(/(const prefix='zhiyu-shell:'\+base\.pathname\+':',name=prefix\+')[0-9a-f]+(';)/, `$1${hash}$2`)
  .replace(/(version:')[0-9.]+(')/, `$1${pkg.version}$2`);

writeFileSync(swDist, swContent, 'utf8');
writeFileSync(rootSw, swContent, 'utf8');

if (existsSync(nojekyllSrc)) {
  copyFileSync(nojekyllSrc, nojekyllDist);
}

console.log(`[build-sw] 已构建并同步至根目录 index.html & sw.js (LF): hash=${hash}, version=${pkg.version}`);
