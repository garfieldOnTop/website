/**
 * Checks the text/background pairs used across the site against WCAG 2.2 AA
 * (4.5:1 for normal text). Colours are read from the design tokens so the check
 * keeps working when the palette changes.
 */
import fs from 'node:fs';

const css = fs.readFileSync('src/styles/main.css', 'utf8');
const rootBlock = css.slice(css.indexOf(':root'), css.indexOf('}', css.indexOf(':root')));
const vars = Object.fromEntries(
  [...rootBlock.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map((match) => [match[1], match[2]])
);

const get = (name) => {
  if (!vars[name]) throw new Error(`Missing colour token --${name}`);
  return vars[name];
};

const rgb = (hex) => {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16) / 255);
};

const composite = (foreground, alpha, background) => {
  const fg = rgb(foreground);
  const bg = rgb(background);
  return `#${fg
    .map((channel, index) =>
      Math.round((channel * alpha + bg[index] * (1 - alpha)) * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
};

const luminance = (hex) => {
  const [r, g, b] = rgb(hex).map((value) =>
    value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const ratio = (a, b) => {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
};

const paper = get('paper');
const footer = '#24181b';

const pairs = [
  ['Body text', get('ink'), paper],
  ['Soft body text', get('ink-soft'), paper],
  ['Muted text', get('muted'), paper],
  ['Rose links', get('rose'), paper],
  ['Muted text on blush', get('muted'), get('blush')],
  ['Soft text on blush', get('ink-soft'), get('blush')],
  ['Rose-deep on blush', get('rose-deep'), get('blush')],
  ['Muted text on paper-deep', get('muted'), get('paper-deep')],
  ['Rose on paper-deep', get('rose'), get('paper-deep')],
  ['Cream on rose-deep', get('cream'), get('rose-deep')],
  ['Blush on rose-deep', get('blush'), get('rose-deep')],
  ['Blush on rose-dark', get('blush'), get('rose-dark')],
  ['Cream on footer', get('cream'), footer],
  ['Footer body (72%)', composite(get('cream'), 0.72, footer), footer],
  ['Footer body (62%)', composite(get('cream'), 0.62, footer), footer],
  ['Footer headings (55%)', composite(get('cream'), 0.55, footer), footer],
  ['Footer bottom (55%)', composite(get('cream'), 0.55, footer), footer],
  ['Field errors', '#8e1f36', paper],
  ['Form summary errors', '#8e1f36', '#fff4f3'],
  ['Invalid field border', '#a3263f', '#fff7f7'],
  ['Success status', '#245437', paper],
];

let failures = 0;

for (const [label, foreground, background] of pairs) {
  const value = ratio(foreground, background);
  const pass = value >= 4.5;
  if (!pass) failures += 1;
  console.log(
    `${pass ? 'PASS' : 'FAIL'}  ${value.toFixed(2).padStart(5)}:1  ${label}  (${foreground} on ${background})`
  );
}

console.log(`\n${pairs.length - failures}/${pairs.length} pairs meet WCAG AA (4.5:1).`);
if (failures) {
  console.error(`\n${failures} pair(s) below 4.5:1.`);
  process.exit(1);
}
