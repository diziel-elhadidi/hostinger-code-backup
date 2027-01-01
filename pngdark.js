// تغميق بلاطات OSM جوه Node — من غير أي مكتبة خارجية أو عملية بايثون لكل بلاطة
const zlib = require('zlib');

const CRC = (() => { const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; }
  return t; })();
function crc32(buf) { let c = -1; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
const BLACK = [0x0a, 0x0d, 0x12], WHITE = [0xcf, 0xd8, 0xe3];

function parsePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not png');
  let off = 8, w = 0, h = 0, depth = 0, color = 0, interlace = 0;
  const idat = []; let plte = null;
  while (off < buf.length) {
    const len = buf.readUInt32BE(off); const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; color = data[9]; interlace = data[12]; }
    else if (type === 'PLTE') plte = Buffer.from(data);
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (depth !== 8 || interlace !== 0 || (color !== 2 && color !== 6 && color !== 3)) throw new Error('unsupported png ' + depth + '/' + color);
  const bpp = color === 6 ? 4 : (color === 3 ? 1 : 3);
  return { w, h, bpp, color, plte, raw: zlib.inflateSync(Buffer.concat(idat)) };
}
function unfilter(raw, w, h, bpp) {
  const stride = w * bpp, out = Buffer.alloc(stride * h);
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const ft = raw[pos++]; const line = raw.subarray(pos, pos + stride); pos += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0, b = prev ? prev[x] : 0, c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (ft === 1) v += a; else if (ft === 2) v += b; else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
      cur[x] = v & 0xff;
    }
  }
  return out;
}
// خريطة قيمة واحدة 0..255 → لون بين الأسود والأزرق الداكن، بست مستويات لكل قناة (ضغط أصغر)
const LUT = new Uint8Array(256 * 3);
for (let i = 0; i < 256; i++) {
  for (let c = 0; c < 3; c++) {
    const v = BLACK[c] + (WHITE[c] - BLACK[c]) * (i / 255);
    LUT[i * 3 + c] = Math.round(v / 6) * 6 > 255 ? 255 : Math.round(v / 6) * 6;
  }
}

function darkenPng(buf) {
  const { w, h, bpp, raw, color, plte } = parsePng(buf);
  const px = unfilter(raw, w, h, bpp);
  const stride = w * bpp;
  const outRaw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (w * 3 + 1);
    outRaw[o] = 0; // filter None
    for (let x = 0; x < w; x++) {
      const i = y * stride + x * bpp;
      let r, gg, b;
      if (color === 3) { const k = px[i] * 3; r = plte[k]; gg = plte[k + 1]; b = plte[k + 2]; } else { r = px[i]; gg = px[i + 1]; b = px[i + 2]; }
      const g = (r * 0.299 + gg * 0.587 + b * 0.114) | 0;
      const l = 255 - g; // عكس: الأرض الفاتحة تبقى غامقة، والكتابة الغامقة تبقى فاتحة
      const li = l * 3;
      outRaw[o + 1 + x * 3] = LUT[li]; outRaw[o + 2 + x * 3] = LUT[li + 1]; outRaw[o + 3 + x * 3] = LUT[li + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(outRaw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
module.exports = { darkenPng };

if (require.main === module) {
  const fs = require('fs');
  const src = fs.readFileSync(process.argv[2]);
  const t0 = Date.now();
  const out = darkenPng(src);
  fs.writeFileSync(process.argv[3], out);
  console.log('in', src.length, 'out', out.length, 'ms', Date.now() - t0);
}
