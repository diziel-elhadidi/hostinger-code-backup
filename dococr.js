'use strict';
// قراءة الصور (OCR) — طبقة رقيقة فوق Tesseract، من غير أي اعتمادية إجبارية.
// بتشتغل بواحد من اتنين، بالترتيب:
//   1) أمر tesseract المثبّت على السيرفر — بنلف على مسارات معروفة (OCR_BIN، ~/bin، ~/tess/env/bin، /usr/local/bin، /usr/bin، وبعدين PATH).
//   2) حزمة tesseract.js (WASM) لو متسطّبة في node_modules — لو الأمر مش موجود.
// مفيش الاتنين؟ بترجّع { ok:false, reason } برسالة عربية واضحة، والمسار بيرجّع needs_ocr.
// كل حاجة هنا للقراءة بس: مفيش أي كتابة في قاعدة البيانات.
const { spawnSync, execFile } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const R = require('./docrender');   // PDF → صور + تدوير (من غير مكتبات صور)

const LANGS = String(process.env.OCR_LANGS || 'ara+eng').trim();
const TIMEOUT_MS = Math.max(5000, +process.env.OCR_TIMEOUT_MS || 120000);
const TESSDATA_DIR = String(process.env.OCR_TESSDATA_DIR || '').trim();
const MAX_CONCURRENT = Math.max(1, +process.env.OCR_CONCURRENCY || 2);
const PDF_DPI = Math.max(120, Math.min(400, +process.env.OCR_PDF_DPI || 250));
const PDF_MAX_PAGES = Math.max(1, Math.min(20, +process.env.OCR_PDF_MAX_PAGES || 3));
const PROBE_SIDE = Math.max(600, Math.min(2000, +process.env.OCR_PROBE_SIDE || 1100));

let engineCache;   // undefined = لسه ما اتفحصش، null = مفيش محرك

// مسارات بنجرّبها بالترتيب. على سيرفر التيست tesseract متثبّت في بيئة micromamba
// والـwrapper في ~/bin/tesseract — مش على PATH الافتراضي، فبنلاقيه بالمسار المطلق.
function binCandidates() {
  const out = [];
  const push = (p) => { if (p && !out.includes(p)) out.push(p); };
  push(String(process.env.OCR_BIN || '').trim());
  let home = '';
  try { home = os.homedir(); } catch {}
  if (home) {
    push(path.join(home, 'bin', 'tesseract'));
    push(path.join(home, 'tess', 'env', 'bin', 'tesseract'));
  }
  push('/usr/local/bin/tesseract');
  push('/usr/bin/tesseract');
  push('/opt/homebrew/bin/tesseract');
  push('tesseract');                     // PATH العادي
  return out;
}

function probeCli() {
  for (const bin of binCandidates()) {
    try {
      if (bin.includes('/') && !fs.existsSync(bin)) continue;
      const v = spawnSync(bin, ['--version'], { timeout: 5000, encoding: 'utf8' });
      if (!v || v.status !== 0) continue;
      const l = spawnSync(bin, ['--list-langs'], { timeout: 5000, encoding: 'utf8' });
      const langs = String((l && l.stdout) || '').split('\n').map((s) => s.trim()).filter((s) => s && !/^List of available/i.test(s));
      return { kind: 'cli', bin, version: String(v.stdout || v.stderr || '').split('\n')[0].trim() || 'tesseract', langs };
    } catch { /* جرّب اللي بعده */ }
  }
  return null;
}

function probeNode() {
  try {
    require.resolve('tesseract.js');
    return { kind: 'tesseract.js', version: 'tesseract.js', langs: null };
  } catch { return null; }
}

function engine() {
  if (engineCache !== undefined) return engineCache;
  engineCache = probeCli() || probeNode() || null;
  return engineCache;
}

function status() {
  const e = engine();
  if (!e) {
    return {
      ok: false, engine: null,
      reason: 'مفيش محرك قراءة صور على السيرفر. المطلوب: تثبيت tesseract مع اللغة العربية (ara) أو حزمة tesseract.js.',
    };
  }
  const haveAr = e.kind === 'cli' ? (e.langs || []).some((x) => /^ara/i.test(x)) : true;
  const rs = R.status();
  return { ok: true, engine: e.kind, bin: e.bin || null, version: e.version, langs: e.langs || [LANGS], arabic: haveAr, pdf: rs.pdf, pdf_engine: rs.pdf_engine || null, rotate_jpeg: rs.rotate_jpeg, render_tools: rs.tools };
}

// ---------- قراءة مخرجات TSV (كلمة + ثقة) ----------
// tesseract بيطلع TSV: level page_num block_num par_num line_num word_num left top width height conf text
function parseTsv(tsv) {
  const lines = String(tsv || '').split('\n');
  const words = [];
  const byLine = new Map();
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split('\t');
    if (c.length < 12) continue;
    const conf = parseFloat(c[10]);
    const text = c.slice(11).join('\t').trim();
    if (!text || !Number.isFinite(conf) || conf < 0) continue;
    words.push({ text, conf });
    const key = c.slice(1, 5).join(':');            // page:block:par:line
    if (!byLine.has(key)) byLine.set(key, []);
    byLine.get(key).push(text);
  }
  const text = [...byLine.values()].map((w) => w.join(' ')).join('\n');
  const meanConf = words.length ? words.reduce((a, w) => a + w.conf, 0) / words.length : 0;
  return { text, meanConf, words: words.length };
}

// ---------- طابور بسيط: ما نزودش عن MAX_CONCURRENT قراءة في نفس الوقت ----------
let running = 0;
const waiting = [];
function slot() {
  if (running < MAX_CONCURRENT) { running++; return Promise.resolve(() => { running--; const n = waiting.shift(); if (n) n(); }); }
  return new Promise((resolve) => waiting.push(() => { running++; resolve(() => { running--; const n = waiting.shift(); if (n) n(); }); }));
}

// mode: 'tsv' (كلمة + ثقة) أو 'text' (نص خام). بنستخدم -c tessedit_create_tsv=1 بدل ملف الإعداد "tsv"
// لأن الملف ده بيبقى ناقص لو الـtessdata فيه الـtraineddata بس من غير مجلد configs — وحصل فعلاً على السيرفر.
function runCli(bin, file, psm, mode) {
  return new Promise((resolve) => {
    const args = [file, 'stdout', '-l', LANGS, '--psm', String(psm)];
    if (mode === 'tsv') args.push('-c', 'tessedit_create_tsv=1');
    if (TESSDATA_DIR) args.push('--tessdata-dir', TESSDATA_DIR);
    const t0 = Date.now();
    execFile(bin, args, { timeout: TIMEOUT_MS, maxBuffer: 32 * 1024 * 1024, encoding: 'utf8' }, (err, stdout, stderr) => {
      if (err) return resolve({ ok: false, reason: 'فشل تشغيل tesseract: ' + String((err && err.message) || err).slice(0, 200) });
      const out = String(stdout || '');
      if (mode === 'tsv') {
        const r = parseTsv(out);
        return resolve({ ok: true, text: r.text, meanConf: Math.round(r.meanConf * 10) / 10, words: r.words, engine: 'tesseract-cli', langs: LANGS, psm, ms: Date.now() - t0 });
      }
      const text = out.split('\n').map((s) => s.replace(/\s+$/g, '')).filter((s, i, a) => s || (i && a[i - 1])).join('\n').trim();
      resolve({ ok: true, text, meanConf: null, words: null, engine: 'tesseract-cli', langs: LANGS, psm, ms: Date.now() - t0 });
    });
  });
}

// قراءة بمرحلتين: TSV، ولو مفيش كلمات (نسخة tesseract مش بتطلع TSV) نرجع للنص الخام. متنزلش نص فاضي بالساكت.
async function grab(bin, file, psm) {
  let r = await runCli(bin, file, psm, 'tsv');
  if (r.ok && !r.words) {
    const p = await runCli(bin, file, psm, 'text');
    if (p.ok && String(p.text || '').trim()) r = Object.assign(p, { tsv_fallback: true });
  }
  return r;
}

async function runNode(file) {
  let createWorker;
  try { ({ createWorker } = require('tesseract.js')); } catch { return { ok: false, reason: 'tesseract.js مش متسطّب' }; }
  const t0 = Date.now();
  let worker = null;
  try {
    worker = await createWorker(LANGS);
    const { data } = await worker.recognize(file);
    return { ok: true, text: String((data && data.text) || '').trim(), meanConf: Math.round(((data && data.confidence) || 0) * 10) / 10, words: null, engine: 'tesseract.js', langs: LANGS, psm: null, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, reason: 'فشل tesseract.js: ' + String((e && e.message) || e).slice(0, 200) };
  } finally { try { if (worker) await worker.terminate(); } catch {} }
}

// ---------- اختيار زاوية التدوير ----------
// بنجرّب الأربع زوايا على نسخة صغيرة، وبنختار اللي بيطلع منها أعلى ثقة وأكثر كلمات.
// ده أدق من OSD اللي بيتلخبط على المسح الضوئي (شوفنا ‪Rotate: 90‬ و‪270‬ لنفس الصفحة على دقتين مختلفتين).
async function pickRotation(bin, file) {
  const png = R.toPng(file);
  const cleanup = png.path !== file ? [png.path] : [];   // بننضّف اللي احنا عملناه بس — مش الملف الأصلي أبدًا
  if (!png.ok) return { path: file, deg: 0, cleanup, note: png.reason };
  let img;
  try { img = R.decodePng(fs.readFileSync(png.path)); } catch { return { path: png.path, deg: 0, cleanup, note: 'تعذر فك الصورة للفحص' }; }
  const small = R.resizeImage(img, PROBE_SIDE);
  let best = { deg: 0, score: -1, words: 0, conf: 0 };
  const probes = [];
  try {
    for (const deg of [0, 90, 180, 270]) {
      const p = path.join(R.TMP, 'probe-' + Date.now().toString(36) + '-' + process.pid + '-' + deg + '.png');
      fs.writeFileSync(p, R.encodePng(R.rotateImage(small, deg)));
      probes.push(p);
      const r = await runCli(bin, p, 6, 'tsv');
      const score = (r.ok ? (r.meanConf || 0) : 0) + Math.min(r.words || 0, 200) * 0.05;
      if (r.ok && score > best.score) best = { deg, score, words: r.words || 0, conf: r.meanConf || 0 };
    }
  } finally { R.cleanup(probes); }
  if (!best.deg) return { path: png.path, deg: 0, cleanup, conf: best.conf };
  const full = R.rotateFile(png.path, best.deg);
  if (full.path !== png.path) cleanup.push(full.path);
  return { path: full.path, deg: full.rotated || 0, cleanup, conf: best.conf, note: full.reason };
}

async function readOne(bin, file) {
  const pick = await pickRotation(bin, file);
  try {
    let r = await grab(bin, pick.path, 6);                     // صفحة واحدة، بلوك نص واحد
    if (r.ok && String(r.text || '').replace(/\s/g, '').length < 12) {
      const r2 = await grab(bin, pick.path, 3);                 // تخطيط تلقائي
      if (r2.ok && String(r2.text || '').length > String(r.text || '').length) r = Object.assign(r2, { retried: true });
    }
    r.rotated = pick.deg || 0;
    if (pick.note) r.rot_note = pick.note;
    return r;
  } finally { R.cleanup(pick.cleanup); }
}

// ---------- المدخل ----------
// بيرجّع { ok, text, meanConf, engine, langs, psm, ms, pages?, rotated? } أو { ok:false, reason }
// بيفهم PDF (بصفحاته) والصور، وبيدوّر الصفحة لو مايلة.
async function read(file, opts) {
  const st = status();
  if (!st.ok) return { ok: false, reason: st.reason };
  if (!file || !path.isAbsolute(String(file))) return { ok: false, reason: 'مسار الملف غير صحيح' };
  const o = opts || {};
  const release = await slot();
  const t0 = Date.now();
  try {
    if (st.engine === 'cli') {
      const bin = st.bin || 'tesseract';
      if (/\.pdf$/i.test(file)) {
        const rp = R.renderPdf(file, { dpi: o.dpi || PDF_DPI, maxPages: o.maxPages || PDF_MAX_PAGES });
        if (!rp.ok) return { ok: false, needs_ocr: true, reason: rp.reason };
        const parts = []; const detail = [];
        let words = 0, confSum = 0, confN = 0;
        try {
          for (const p of rp.pages) {
            const r = await readOne(bin, p.path);
            detail.push({ page: p.page, words: r.words || 0, conf: r.meanConf || 0, rotated: r.rotated || 0, ok: !!r.ok });
            if (r.ok && String(r.text || '').trim()) {
              parts.push('— صفحة ' + p.page + ' —\n' + r.text);
              words += r.words || 0;
              if (r.meanConf != null) { confSum += r.meanConf; confN++; }
            }
          }
        } finally { R.cleanup(rp.pages.map((p) => p.path)); }
        const text = parts.join('\n\n');
        return {
          ok: !!text.trim(), text, words,
          meanConf: confN ? Math.round((confSum / confN) * 10) / 10 : null,
          engine: 'tesseract-cli', langs: LANGS, psm: 6,
          pages: rp.pages.length, page_detail: detail, dpi: rp.dpi,
          ms: Date.now() - t0,
        };
      }
      return await readOne(bin, file);
    }
    return await runNode(file);
  } finally { release(); }
}

module.exports = { read, status, engine, binCandidates, parseTsv, pickRotation, LANGS, PDF_DPI, PDF_MAX_PAGES };
