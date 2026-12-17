'use strict';
// تحويل الورق لصور + تدوير — من غير أي اعتمادية إجبارية.
//   - PDF → صور صفحات: `pdftoppm` (poppler) لو موجود، وإلا `gs` (Ghostscript) صفحة صفحة.
//     السيرفر المستهدف مفيهوش root، فـpoppler مش مضمون؛ Ghostscript موجود افتراضيًا على أغلب التوزيعات.
//   - تدوير: PNG بنعملها في الكود نفسه (فك وتركيب PNG بالـzlib، من غير مكتبة صور).
//     JPEG: بنستخدم `magick`/`convert` أو `jpegtran` لو موجودين؛ لو مش موجودين بنقول للمستخدم دوّر الصورة.
//   - كشف الميل: `tesseract --psm 0` (OSD).
// كل حاجة هنا بتشتغل على ملفات مؤقتة وبتنضّف نفسها.
const { spawnSync, execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const TMP = path.join(os.tmpdir(), 'dz-render');
try { fs.mkdirSync(TMP, { recursive: true }); } catch {}

function has(cmd, args) {
  try {
    const r = spawnSync(cmd, args || ['--version'], { timeout: 5000, encoding: 'utf8' });
    return !!r && r.status === 0;
  } catch { return false; }
}

let toolCache;
function tools() {
  if (toolCache) return toolCache;
  toolCache = {
    pdftoppm: has('pdftoppm', ['-v']),
    gs: has('gs', ['--version']),
    convert: has('magick', ['-version']) ? 'magick' : (has('convert', ['-version']) ? 'convert' : null),
    jpegtran: has('jpegtran', ['-version']),
    py: has('python3', ['-c', 'import PIL']) ? 'python3' : null,   // بديل التدوير على السيرفرات اللي مفيهاش ImageMagick/jpegtran (Pillow متسطّب عند محمد)
  };
  return toolCache;
}

function status() {
  const t = tools();
  return {
    ok: !!(t.pdftoppm || t.gs || t.convert),
    pdf: !!(t.pdftoppm || t.gs),
    pdf_engine: t.pdftoppm ? 'pdftoppm' : (t.gs ? 'gs' : null),
    rotate_png: true,
    rotate_jpeg: t.convert ? t.convert : (t.jpegtran ? 'jpegtran' : (t.py ? 'python-pil' : null)),
    tools: t,
  };
}

// ---------- PNG: فك وتركيب ----------
const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC_T = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('ليس PNG');
  let i = 8, ihdr = null;
  const idat = [];
  while (i + 8 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString('ascii', i + 4, i + 8);
    const data = buf.subarray(i + 8, i + 8 + len);
    if (type === 'IHDR') ihdr = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), bitDepth: data[8], colorType: data[9], interlace: data[12] };
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    i += 12 + len;
  }
  if (!ihdr) throw new Error('PNG من غير IHDR');
  if (ihdr.bitDepth !== 8 || ihdr.interlace !== 0) throw new Error('PNG غير مدعوم (bitDepth/interlace)');
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[ihdr.colorType];
  if (!ch) throw new Error('نوع ألوان PNG غير مدعوم');
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const { width: w, height: h } = ihdr;
  const stride = w * ch;
  const out = Buffer.alloc(stride * h);
  let pos = 0;
  for (let y = 0; y < h; y++) {
    const ft = raw[pos++];
    const line = raw.subarray(pos, pos + stride); pos += stride;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? cur[x - ch] : 0;
      const b = prev ? prev[x] : 0;
      const c = (prev && x >= ch) ? prev[x - ch] : 0;
      let v = line[x];
      if (ft === 1) v = (v + a) & 255;
      else if (ft === 2) v = (v + b) & 255;
      else if (ft === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (ft === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + ((pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c))) & 255;
      } else if (ft !== 0) throw new Error('فلتر PNG غريب: ' + ft);
      cur[x] = v;
    }
  }
  return { width: w, height: h, channels: ch, data: out };
}

function encodePng(img) {
  const { width: w, height: h, channels: ch, data } = img;
  const colorType = ch === 1 ? 0 : ch === 3 ? 2 : ch === 4 ? 6 : 2;
  const stride = w * ch;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = colorType; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

// deg: 90 (مع عقارب الساعة) / 180 / 270
function rotateImage(img, deg) {
  const { width: w, height: h, channels: ch, data } = img;
  const d = ((deg % 360) + 360) % 360;
  if (d === 0) return img;
  const nw = d === 180 ? w : h;
  const nh = d === 180 ? h : w;
  const out = Buffer.alloc(nw * nh * ch);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let nx, ny;
      if (d === 90) { nx = h - 1 - y; ny = x; }
      else if (d === 180) { nx = w - 1 - x; ny = h - 1 - y; }
      else { nx = y; ny = w - 1 - x; }
      const si = (y * w + x) * ch, di = (ny * nw + nx) * ch;
      for (let k = 0; k < ch; k++) out[di + k] = data[si + k];
    }
  }
  return { width: nw, height: nh, channels: ch, data: out };
}

function rotatePngFile(file, deg) {
  const img = decodePng(fs.readFileSync(file));
  const rot = rotateImage(img, deg);
  const out = file.replace(/\.png$/i, '') + '.r' + deg + '.png';
  fs.writeFileSync(out, encodePng(rot));
  return out;
}

// تدوير أي ملف (PNG في الكود، غير كده بأدوات النظام لو موجودة)
function rotateFile(file, deg) {
  const d = ((deg % 360) + 360) % 360;
  if (!d) return { path: file, rotated: 0 };
  if (/\.png$/i.test(file)) return { path: rotatePngFile(file, d), rotated: d };
  const t = tools();
  const out = file.replace(/\.[a-z0-9]+$/i, '') + '.r' + d + '.png';
  if (t.convert) {
    const r = spawnSync(t.convert, [file, '-rotate', String(d), out], { timeout: 60000, encoding: 'utf8' });
    if (r.status === 0 && fs.existsSync(out)) return { path: out, rotated: d };
  }
  if (t.jpegtran && /\.jpe?g$/i.test(file)) {
    const jr = spawnSync('jpegtran', ['-rotate', String(d), '-outfile', out, file], { timeout: 60000, encoding: 'utf8' });
    if (jr.status === 0 && fs.existsSync(out)) return { path: out, rotated: d };
  }
  if (t.py) {   // Pillow: بيدوّر أي صورة (JPEG وغيره) ويحفظها PNG
    const py = 'import sys;from PIL import Image;im=Image.open(sys.argv[1]);im=im.rotate(-float(sys.argv[3]), expand=True);im.save(sys.argv[2])';
    const pr = spawnSync(t.py, ['-c', py, file, out, String(d)], { timeout: 60000, encoding: 'utf8' });
    if (pr.status === 0 && fs.existsSync(out)) return { path: out, rotated: d };
  }
  return { path: file, rotated: 0, failed: true, reason: 'لا توجد أداة تدوير للصور من نوع ' + path.extname(file) };
}

// تصغير الصورة (متوسط بلوك) — بنستخدمه للفحص السريع قبل القراءة الكاملة
function resizeImage(img, maxSide) {
  const { width: w, height: h, channels: ch, data } = img;
  const m = Math.max(w, h);
  if (m <= maxSide) return img;
  const k = Math.max(1, Math.round(m / maxSide));
  const nw = Math.max(1, Math.floor(w / k)), nh = Math.max(1, Math.floor(h / k));
  const out = Buffer.alloc(nw * nh * ch);
  for (let y = 0; y < nh; y++) {
    for (let x = 0; x < nw; x++) {
      for (let c = 0; c < ch; c++) {
        let sum = 0, n = 0;
        for (let dy = 0; dy < k; dy++) {
          const sy = y * k + dy; if (sy >= h) break;
          for (let dx = 0; dx < k; dx++) {
            const sx = x * k + dx; if (sx >= w) break;
            sum += data[(sy * w + sx) * ch + c]; n++;
          }
        }
        out[(y * nw + x) * ch + c] = n ? Math.round(sum / n) : 0;
      }
    }
  }
  return { width: nw, height: nh, channels: ch, data: out };
}

// تحويل أي صورة لـPNG (عشان نقدر ندورها في الكود) — محتاج magick/convert للـJPEG
function toPng(file) {
  if (/\.png$/i.test(file)) return { path: file, ok: true };
  const t = tools();
  if (t.py) {   // Pillow: تحويل أي صورة (JPEG…) لـPNG من غير ImageMagick
    const outp = path.join(TMP, 'conv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.png');
    const py = 'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2])';
    const pr = spawnSync(t.py, ['-c', py, file, outp], { timeout: 60000, encoding: 'utf8' });
    if (pr.status === 0 && fs.existsSync(outp)) return { path: outp, ok: true };
  }
  if (!t.convert) return { path: file, ok: false, reason: 'لا توجد أداة تحويل صور (magick/convert) للتعامل مع ' + path.extname(file) };
  const out = path.join(TMP, 'conv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8) + '.png');
  const r = spawnSync(t.convert, [file, out], { timeout: 60000, encoding: 'utf8' });
  if (r.status === 0 && fs.existsSync(out)) return { path: out, ok: true };
  return { path: file, ok: false, reason: 'فشل تحويل الصورة: ' + String((r.stderr || '').slice(0, 150)) };
}

// كشف الميل بـOSD
function osd(file, tesseractBin) {
  return new Promise((resolve) => {
    const bin = tesseractBin || 'tesseract';
    execFile(bin, [file, 'stdout', '--psm', '0'], { timeout: 60000, encoding: 'utf8' }, (err, stdout) => {
      const s = String(stdout || '');
      const m = /Rotate:\s*(\d+)/.exec(s);
      const c = /Orientation confidence:\s*([\d.]+)/.exec(s);
      if (!m) return resolve({ rotate: 0, conf: 0, ok: false });
      resolve({ rotate: (+m[1]) % 360, conf: c ? +c[1] : 0, ok: true });
    });
  });
}

// PDF → صور صفحات
function renderPdf(file, opts) {
  const o = opts || {};
  const dpi = Math.max(120, Math.min(400, +o.dpi || 250));
  const maxPages = Math.max(1, Math.min(20, +o.maxPages || 3));
  const t = tools();
  // اختيار المحرك: o.engine أو DZ_PDF_ENGINE (بيتحدد في الاختبارات وعلى السيرفر
  // عشان نجرب مسار gs حتى لو pdftoppm موجود)، وإلا pdftoppm الأول وبعده gs.
  // o.engine='none' بيجبر حالة «مفيش محرك» عشان تتختبر الرسالة.
  const envEngine = /^(gs|pdftoppm)$/.test(String(process.env.DZ_PDF_ENGINE || '')) ? process.env.DZ_PDF_ENGINE : null;
  const engine = o.engine === 'none' ? null
    : (o.engine === 'gs' || o.engine === 'pdftoppm') ? o.engine
    : (envEngine || (t.pdftoppm ? 'pdftoppm' : (t.gs ? 'gs' : null)));
  if (!engine) {
    return {
      ok: false,
      reason: 'لا توجد أداة تحويل PDF إلى صور على السيرفر: لا pdftoppm (poppler) ولا gs (ghostscript). ركّب واحدًا منهما.',
      pages: [], engine: null,
    };
  }
  const base = path.join(TMP, 'pdf-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8));

  if (engine === 'pdftoppm') {
    const r = spawnSync('pdftoppm', ['-png', '-r', String(dpi), '-f', '1', '-l', String(maxPages), file, base], { timeout: 180000, encoding: 'utf8' });
    if (r.status !== 0) return { ok: false, reason: 'فشل تحويل الـPDF لصور (pdftoppm): ' + String((r.stderr || r.error || '').slice(0, 200)), pages: [], engine };
    const dir = path.dirname(base);
    const pre = path.basename(base);
    const pages = fs.readdirSync(dir).filter((f) => f.startsWith(pre) && f.endsWith('.png')).sort()
      .map((f) => ({ page: +(/(\d+)\.png$/.exec(f) || [])[1] || 0, path: path.join(dir, f) }));
    return { ok: pages.length > 0, pages, dpi, maxPages, engine };
  }

  // gs: صفحة صفحة. مفيش طريقة نعرف بيها عدد الصفحات من غير ما نفتح الملف،
  // وطلب صفحة بعد آخر صفحة بيرجع من غير ملف — فده إشارة الوقوف.
  const pages = [];
  let note = null;
  for (let pg = 1; pg <= maxPages; pg++) {
    const out = base + '-p' + pg + '.png';
    const r = spawnSync('gs', [
      '-q', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-sDEVICE=png16m', '-r' + dpi,
      '-dFirstPage=' + pg, '-dLastPage=' + pg, '-sOutputFile=' + out, file,
    ], { timeout: 120000, encoding: 'utf8' });
    if (!fs.existsSync(out) || fs.statSync(out).size === 0) {
      if (pg === 1) {
        return {
          ok: false,
          reason: 'فشل تحويل الـPDF لصور (gs): ' + String(((r && (r.stderr || r.error)) || '').slice(0, 200) || 'مفيش مخرج'),
          pages: [], engine,
        };
      }
      note = 'gs وقف عند صفحة ' + pg + ' — نهاية المستند أو صفحة غير مقروءة.';
      break;
    }
    pages.push({ page: pg, path: out });
  }
  return { ok: pages.length > 0, pages, dpi, maxPages, engine, note };
}

function cleanup(list) {
  for (const f of list || []) { try { fs.unlinkSync(f); } catch {} }
}

module.exports = { status, tools, decodePng, encodePng, rotateImage, rotatePngFile, rotateFile, resizeImage, toPng, osd, renderPdf, cleanup, TMP };
