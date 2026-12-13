import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const SRC = path.resolve('assets-src/selected');
const OUT = path.resolve('public/assets/img');
fs.mkdirSync(OUT, { recursive: true });

/**
 * Sources are licensed Pexels photographs (Pexels License, free for commercial use).
 * Each entry produces responsive WebP + JPEG fallbacks at the listed widths.
 */
const images = [
  { name: 'hero', src: 'hero.jpg', widths: [900, 1400, 1800], ratio: [4, 5], position: 'centre' },
  { name: 'vanilla', src: 'vanilla.jpg', widths: [480, 800], ratio: [4, 5] },
  { name: 'rouge', src: 'rouge.jpg', widths: [480, 800], ratio: [4, 5] },
  { name: 'amber', src: 'amber.jpg', widths: [480, 800], ratio: [4, 5] },
  { name: 'blush', src: 'blush.jpg', widths: [480, 800], ratio: [4, 5] },
  { name: 'fig', src: 'fig.jpg', widths: [480, 800], ratio: [4, 5] },
  { name: 'posy', src: 'posy.jpg', widths: [480, 800], ratio: [4, 5] },
  { name: 'duo', src: 'duo.jpg', widths: [480, 800], ratio: [4, 5] },
  { name: 'golden', src: 'golden.jpg', widths: [480, 800], ratio: [4, 5] },
  { name: 'story', src: 'story.jpg', widths: [800, 1400], ratio: [3, 2] },
  { name: 'about', src: 'about.jpg', widths: [800, 1400], ratio: [4, 5] },
  { name: 'gift', src: 'gift.jpg', widths: [600, 1000], ratio: [4, 5] },
  { name: 'candles-wide', src: 'golden.jpg', widths: [1000, 1800], ratio: [3, 2] },
];

const kb = (n) => Math.round(n / 1024) + 'KB';

for (const image of images) {
  const input = path.join(SRC, image.src);
  if (!fs.existsSync(input)) {
    console.log('missing source, skipping:', image.src);
    continue;
  }
  for (const width of image.widths) {
    const height = Math.round((width * image.ratio[1]) / image.ratio[0]);
    const pipeline = sharp(input)
      .rotate()
      .resize(width, height, { fit: 'cover', position: image.position ?? 'centre', withoutEnlargement: true });

    const webp = path.join(OUT, `${image.name}-${width}.webp`);
    const jpg = path.join(OUT, `${image.name}-${width}.jpg`);
    await pipeline.clone().webp({ quality: 76, effort: 5 }).toFile(webp);
    await pipeline.clone().jpeg({ quality: 80, mozjpeg: true, progressive: true }).toFile(jpg);
    console.log(`${image.name}-${width}`, kb(fs.statSync(webp).size), kb(fs.statSync(jpg).size));
  }
}

// Social preview: 1200 x 630. A dark ink wash on the left keeps the type legible.
const ogWidth = 1200;
const ogHeight = 630;
const ogBase = await sharp(path.join(SRC, 'hero.jpg'))
  .resize(ogWidth, ogHeight, { fit: 'cover', position: 'centre' })
  .modulate({ brightness: 0.82, saturation: 0.95 })
  .toBuffer();

const overlay = Buffer.from(`
<svg width="${ogWidth}" height="${ogHeight}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="wash" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#2a141b" stop-opacity="0.94"/>
      <stop offset="52%" stop-color="#2a141b" stop-opacity="0.72"/>
      <stop offset="100%" stop-color="#2a141b" stop-opacity="0.08"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#wash)"/>
  <g fill="#f8ece6" font-family="Georgia, 'Times New Roman', serif">
    <text x="72" y="150" font-family="Arial, Helvetica, sans-serif" font-size="17" letter-spacing="6" fill="#e7c9bf">MERCYAMOURE · COPENHAGEN</text>
    <text x="70" y="292" font-size="88">Love,</text>
    <text x="70" y="386" font-style="italic" font-size="88">in full bloom.</text>
    <text x="72" y="462" font-family="Arial, Helvetica, sans-serif" font-size="23" fill="#f3ded7">Hand-tied flowers and slow-poured candles,</text>
    <text x="72" y="496" font-family="Arial, Helvetica, sans-serif" font-size="23" fill="#f3ded7">made in our Copenhagen atelier.</text>
  </g>
  <line x1="72" y1="540" x2="500" y2="540" stroke="#c89b8c" stroke-width="1" opacity="0.7"/>
  <text x="72" y="578" font-family="Arial, Helvetica, sans-serif" font-size="18" letter-spacing="3" fill="#e7c9bf">FLOWERS · CANDLES · GIFTS</text>
</svg>`);

await sharp(ogBase)
  .composite([{ input: overlay }])
  .jpeg({ quality: 84, mozjpeg: true, progressive: true })
  .toFile(path.resolve('public/assets/og-image.jpg'));
console.log('og-image', kb(fs.statSync(path.resolve('public/assets/og-image.jpg')).size));

// Favicons rendered from the vector mark.
const markSvg = fs.readFileSync(path.resolve('public/favicon.svg'));
for (const [size, name] of [
  [32, 'favicon-32.png'],
  [180, 'apple-touch-icon.png'],
  [192, 'icon-192.png'],
  [512, 'icon-512.png'],
]) {
  await sharp(markSvg, { density: 384 }).resize(size, size).png().toFile(path.resolve('public', name));
  console.log(name, kb(fs.statSync(path.resolve('public', name)).size));
}
