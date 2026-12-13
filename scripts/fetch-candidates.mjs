import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const out = path.resolve('assets-src/candidates');
fs.mkdirSync(out, { recursive: true });

const photos = {
  hero: '35532443',
  vanilla: '35505859',
  candle2: '8564615',
  candle3: '10873814',
  candle4: '15007560',
  candle5: '5760835',
  candle6: '11137699',
  candle7: '39872047',
  candle8: '39572247',
  candle9: '39799225',
  candle10: '35047380',
  candle11: '9518738',
  candle12: '10343245',
  candle13: '35505878',
  candle14: '30199169',
  candle15: '34433313',
  rouge: '20435048',
  rouge2: '35568784',
  rouge3: '22604232',
  blush: '30891127',
  blush2: '36117537',
  blush3: '34691226',
  blush4: '36171905',
  blush5: '30630601',
  story: '35001381',
  story2: '5409708',
};

for (const [name, id] of Object.entries(photos)) {
  const dest = path.join(out, `${name}.jpg`);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 10000) continue;
  const url = `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=640`;
  const res = await fetch(url);
  if (!res.ok) {
    console.log('FAIL', name, res.status);
    continue;
  }
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  console.log('ok', name);
}

const files = fs.readdirSync(out).filter((f) => f.endsWith('.jpg')).sort();
const thumb = 280;
const cols = 5;
const rows = Math.ceil(files.length / cols);
const composites = [];
for (let i = 0; i < files.length; i++) {
  const file = files[i];
  const buf = await sharp(path.join(out, file)).resize(thumb, thumb, { fit: 'cover' }).toBuffer();
  const label = file.replace(/\.jpg$/, '');
  const overlay = Buffer.from(
    `<svg width="${thumb}" height="42"><rect width="100%" height="100%" fill="rgba(40,20,24,.78)"/><text x="10" y="28" font-family="Arial" font-size="20" fill="#fff">${i} · ${label}</text></svg>`
  );
  const cell = await sharp({ create: { width: thumb, height: thumb + 42, channels: 3, background: '#f7efe9' } })
    .composite([{ input: buf, top: 0, left: 0 }, { input: overlay, top: thumb, left: 0 }])
    .png()
    .toBuffer();
  composites.push({ input: cell, left: (i % cols) * thumb, top: Math.floor(i / cols) * (thumb + 42) });
}
const sheet = path.resolve('assets-src/contact-sheet.png');
await sharp({ create: { width: cols * thumb, height: rows * (thumb + 42), channels: 3, background: '#f7efe9' } })
  .composite(composites)
  .png()
  .toFile(sheet);
console.log('sheet', sheet);
