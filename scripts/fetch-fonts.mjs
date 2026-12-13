import fs from 'node:fs';
import path from 'node:path';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const url =
  'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300..600;1,9..144,300..600&family=Manrope:wght@400..700&display=swap';

const css = await (await fetch(url, { headers: { 'User-Agent': UA } })).text();
const blocks = css.split('@font-face').slice(1);
const keep = [];
for (const block of blocks) {
  if (!block.includes('U+0000-00FF')) continue;
  const family = block.match(/font-family: '([^']+)'/)?.[1];
  const style = block.match(/font-style: (\w+)/)?.[1] ?? 'normal';
  const weight = block.match(/font-weight: ([^;]+);/)?.[1] ?? '400';
  const src = block.match(/url\((https:[^)]+\.woff2)\)/)?.[1];
  if (!family || !src) continue;
  const ext = family.toLowerCase().replace(/\s+/g, '-');
  const filename = `${ext}-${style}-latin.woff2`;
  keep.push({ family, style, weight, src, filename });
}

fs.mkdirSync('public/fonts', { recursive: true });
let out = '/* Self-hosted from Google Fonts. Fraunces and Manrope are licensed under the SIL Open Font License 1.1. */\n\n';
for (const font of keep) {
  const res = await fetch(font.src, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`font fetch failed: ${font.src}`);
  fs.writeFileSync(path.join('public/fonts', font.filename), Buffer.from(await res.arrayBuffer()));
  out += `@font-face {\n  font-family: '${font.family}';\n  font-style: ${font.style};\n  font-weight: ${font.weight};\n  font-display: swap;\n  src: url('/fonts/${font.filename}') format('woff2');\n  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;\n}\n\n`;
  console.log(font.filename, Math.round(fs.statSync(path.join('public/fonts', font.filename)).size / 1024) + 'KB');
}
fs.writeFileSync('src/styles/fonts.css', out);
console.log(`\n${keep.length} font files written`);
