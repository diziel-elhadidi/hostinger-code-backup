'use strict';
// test/docmark-watermark.test.js — DOCMARK-WATERMARK-BROKEN-PROD (2026-12-25)
//
// العيب: docmark.py كان بيختار الفونت من قايمة مسارات فيها مسارات السيرفر، ولما مفيش واحد
// منها موجود كان بيرجع لـ`ImageFont.load_default()` — فونت لاتيني من غير حرف عربي واحد.
// النتيجة: كل حرف عربي يتحوّل tofu، وsanitize() بيحوّله فاصلة عربية (chr 0x60C)، فالصورة
// تطلع «مختومة» بنقط فاضية والبرنامج يطبع `ok WxH` ويرجع 0. فشل صامت على برود.
//
// الإصلاح: الفونت اللي في الشجرة (fonts/NotoNaskhArabic-Regular.ttf) بقى أول مرشح،
// ولو مفيش فونت عربي خالص البرنامج بيفشل بصوت عالي بدل ما يختم صورة فاضية.
//
//   node test/docmark-watermark.test.js

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const SRC = fs.readFileSync(path.join(ROOT, 'docmark.py'), 'utf8');
const FONT = path.join(ROOT, 'fonts', 'NotoNaskhArabic-Regular.ttf');

// ١) الفونت في الشجرة وفي قايمة المرشحين، ومفيش رجوع صامت لفونت لاتيني
ok(fs.existsSync(FONT), 'DOCMARK-WATERMARK-BROKEN-PROD: فونت NotoNaskhArabic موجود في الشجرة', FONT);
ok(/fonts',\s*'NotoNaskhArabic-Regular\.ttf'/.test(SRC), 'DOCMARK-WATERMARK-BROKEN-PROD: الفونت اللي في الشجرة مذكور في قايمة المرشحين');
ok(!/ImageFont\.load_default\(\)/.test(SRC), 'DOCMARK-WATERMARK-BROKEN-PROD: مفيش رجوع صامت لـload_default');
ok(/مفيش فونت عربي/.test(SRC), 'DOCMARK-WATERMARK-BROKEN-PROD: فيه رسالة فشل واضحة لما الفونت يغيب');

// ٢) العربي بيتكتب فعلاً بالفونت اللي في الشجرة (sanitize مش بيحوّل حروفه لفاصلات)
const py = (code, env) => cp.execFileSync('python3', ['-c', code], { cwd: ROOT, encoding: 'utf8', env: Object.assign({}, process.env, env || {}), timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] });
let san = '';
try {
  san = py("import docmark;t='ديزل نسخة غير صالحة';print(repr(docmark.sanitize(t, __import__('PIL.ImageFont',fromlist=['x']).truetype(docmark.FONT, 40))))");
} catch (e) { san = 'THROW: ' + String(e.stderr || e.message).slice(0, 120); }
ok(san.indexOf('\\u060c') < 0 && san.indexOf('ديزل') >= 0, 'DOCMARK-WATERMARK-BROKEN-PROD: sanitize بيحتفظ بالحروف العربية (مفيش tofu)', san.trim());

// ٣) تشغيل كامل: صورة داخلة → صورة مختومة، والمخرج مختلف عن الداخل
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-docmark-'));
fs.writeFileSync(path.join(tmp, '.drill'), '');
const IN = path.join(tmp, 'in.jpg'), OUT = path.join(tmp, 'out.jpg');
try {
  py("from PIL import Image;Image.new('RGB',(600,400),(255,255,255)).save(r'" + IN + "')");
  let rc = 0, out = '';
  try { out = cp.execFileSync('python3', [path.join(ROOT, 'docmark.py'), IN, OUT, 'ديزل — نسخة غير صالحة', '0.25'], { cwd: ROOT, encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }); }
  catch (e) { rc = e.status || 1; out = String(e.stderr || ''); }
  ok(rc === 0 && /ok \d+x\d+/.test(out), 'DOCMARK-WATERMARK-BROKEN-PROD: docmark.py بيشتغل على صورة حقيقية', out.trim().slice(0, 80));
  ok(fs.existsSync(OUT) && fs.statSync(OUT).size > 0, 'DOCMARK-WATERMARK-BROKEN-PROD: المخرج مكتوب');
  const same = fs.existsSync(OUT) && Buffer.compare(fs.readFileSync(IN), fs.readFileSync(OUT)) === 0;
  ok(!same, 'DOCMARK-WATERMARK-BROKEN-PROD: الصورة اتغيّرت (العلامة اتختمت فعلاً)');

  // ٤) من غير فونت عربي: يفشل بصوت عالي بدل ما يختم صورة فاضية
  const NOFONT = path.join(tmp, 'nofont.py');
  fs.writeFileSync(NOFONT, fs.readFileSync(path.join(ROOT, 'docmark.py')));
  let rc2 = 0, err2 = '';
  try {
    cp.execFileSync('python3', [NOFONT, IN, path.join(tmp, 'out2.jpg'), 'ديزل', '0.25'], {
      cwd: tmp, encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'],
      env: Object.assign({}, process.env, { DIZIEL_WM_FONT: '' }),
    });
  } catch (e) { rc2 = e.status || 1; err2 = String(e.stderr || '') + String(e.stdout || ''); }
  ok(rc2 !== 0, 'DOCMARK-WATERMARK-BROKEN-PROD: من غير فونت عربي بيرجع بكود فشل (مش 0)', rc2);
  ok(/مفيش فونت عربي/.test(err2), 'DOCMARK-WATERMARK-BROKEN-PROD: رسالة الفشل واضحة', err2.trim().slice(0, 100));
} finally {
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) {}
}

console.log('\nDOCMARK-WATERMARK-BROKEN-PROD: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exitCode = fail ? 1 : 0;
