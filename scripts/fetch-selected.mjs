import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const out = path.resolve('assets-src/selected');
fs.mkdirSync(out, { recursive: true });

const photos = {
  hero: '35532443',
  vanilla: '35505859',
  rouge: '35568784',
  amber: '30199169',
  blush: '30891127',
  fig: '35505878',
  posy: '36117537',
  duo: '10343245',
  golden: '35047380',
  story: '35001381',
  about: '5409708',
  gift: '36171905',
};

for (const [name, id] of Object.entries(photos)) {
  const dest = path.join(out, `${name}.jpg`);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 50000) {
    console.log('skip', name);
    continue;
  }
  const url = `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=2200`;
  const res = await fetch(url);
  if (!res.ok) {
    console.log('FAIL', name, res.status);
    continue;
  }
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  const meta = await sharp(dest).metadata();
  console.log('ok', name, `${meta.width}x${meta.height}`, Math.round(fs.statSync(dest).size / 1024) + 'KB');
}

// Contact sheet of the selected set at readable size
const files = fs.readdirSync(out).filter((f) => f.endsWith('.jpg')).sort();
const thumb = 380;
const cols = 4;
const rows = Math.ceil(files.length / cols);
const composites = [];
for (let i = 0; i < files.length; i++) {
  const file = files[i];
  const buf = await sharp(path.join(out, file)).resize(thumb, thumb, { fit: 'contain', background: '#f7efe9' }).toBuffer();
  const label = file.replace(/\.jpg$/, '');
  const overlay = Buffer.from(
    `<svg width="${thumb}" height="42"><rect width="100%" height="100%" fill="rgba(40,20,24,.82)"/><text x="10" y="28" font-family="Arial" font-size="20" fill="#fff">${label}</text></svg>`
  );
  const cell = await sharp({ create: { width: thumb, height: thumb + 42, channels: 3, background: '#f7efe9' } })
    .composite([{ input: buf, top: 0, left: 0 }, { input: overlay, top: thumb, left: 0 }])
    .png()
    .toBuffer();
  composites.push({ input: cell, left: (i % cols) * thumb, top: Math.floor(i / cols) * (thumb + 42) });
}
await sharp({ create: { width: cols * thumb, height: rows * (thumb + 42), channels: 3, background: '#f7efe9' } })
  .composite(composites)
  .png()
  .toFile(path.resolve('assets-src/selected-sheet.png'));
console.log('selected sheet written');
