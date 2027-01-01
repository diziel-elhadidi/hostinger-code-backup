'use strict';
// ============================================================================
// ARABIC-GATE-INVENTORY (١ يناير ٢٠٢٧) — الجرد الآلي اللي طلبه محمد.
// العيب اللي اتكرر: بوابة بتقارن **نص** بدل **كود**:
//   ١) `e.message === 'سجّل الدخول'` — الرسالة بتترجم (errtext → "Please sign in") فالمقارنة بتكذب.
//   ٢) `approval === 'معتمد'` — والسيرفر بيكتب «موافق»/«موافق عليه» في نفس المعنى فالسجل بيتستبعد بصمت.
// القاعدة: أي مقارنة على نص عربي **جوه معالج خطأ** لازم تكون مسجّلة في القايمة
//   test/known-arabic-error-gates.json — بأي حال (بند/سبب) — وأي واحدة جديدة بتفشّل التيست.
//   المقارنات على `.message` ممنوعة تمامًا (دي اللي كانت بتضرب اللغة).
// لتحديث القايمة بعد إصلاح/إضافة: node test/arabic-gate-scan.test.js --write
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const LIST = path.join(__dirname, 'known-arabic-error-gates.json');
const AR = /[\u0600-\u06FF]/;
const CMP = /(===|!==|==|!=)\s*(['"])([^'"]{1,80})\2/g;
const INC = /\.includes\(\s*(['"])([^'"]{1,80})\1/g;
const MSGCMP = /\.message\s*(===|!==|==|!=)/;
const CATCH = /\bcatch\s*\(([^)]*)\)/;
const SKIP_DIRS = new Set(['node_modules', '.git', 'test', 'downloads', '.testdata-ev-authgate']);

function stripComments(src) {
  // حافظ على عدد الأسطر: البلوك كومنت بيتشال ويسيب سطوره فاضية، وإلا أرقام السطور كلها تتزحزح
  const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ''));
  return noBlock.split('\n').map((ln) => {
    const i = ln.indexOf('//');
    if (i < 0) return ln;
    const h = ln.slice(0, i);
    const quotes = (h.match(/'/g) || []).length % 2 === 0 && (h.match(/"/g) || []).length % 2 === 0;
    return quotes ? h : ln;
  });
}
// الأسطر اللي جوه أي catch block — بحساب الأقواس من سطر catch لآخر قوس مقفول
function catchLines(lines) {
  const marks = new Set();
  let inside = false, depth = 0;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    if (!inside && CATCH.test(ln)) { inside = true; depth = 0; }
    if (inside) {
      marks.add(i + 1);
      depth += (ln.match(/\{/g) || []).length - (ln.match(/\}/g) || []).length;
      if (depth <= 0 && /[{}]/.test(ln)) inside = false;
    }
  }
  return marks;
}
function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name), out); continue; }
    if (e.name.endsWith('.js')) out.push(path.join(dir, e.name));
  }
  return out;
}
function scan() {
  const files = walk(ROOT, []).map((f) => path.relative(ROOT, f).split(path.sep).join('/'));
  const rows = [];
  for (const rel of files) {
    let lines;
    try { lines = stripComments(fs.readFileSync(path.join(ROOT, rel), 'utf8')); } catch (e) { continue; }
    const inCatch = catchLines(lines);
    lines.forEach((ln, idx) => {
      const n = idx + 1;
      const isMsg = MSGCMP.test(ln);
      if (!inCatch.has(n) && !isMsg) return;
      const hits = [];
      let m; CMP.lastIndex = 0;
      while ((m = CMP.exec(ln))) if (m[3] && AR.test(m[3])) hits.push(m[3]);
      INC.lastIndex = 0;
      while ((m = INC.exec(ln))) if (m[2] && AR.test(m[2])) hits.push(m[2]);
      for (const lit of hits) rows.push({ site: rel + ':' + n, literal: lit, msg: isMsg });
    });
  }
  return rows;
}
const rows = scan();
// المفتاح ملف|نص|تكرار رقم كام في الملف — مش رقم السطر، عشان أي إضافة فوق سطر
// ماتخليش القايمة كلها تبان «جديدة» (رقم السطر للقراءة بس، بيتحدّث بـ--write).
const seen = new Map();
for (const r of rows) {
  const f = r.site.split(':')[0];
  const k = f + '|' + r.literal;
  const n = (seen.get(k) || 0) + 1; seen.set(k, n);
  r.key = k + '#' + n;
  r.line = Number(r.site.split(':')[1]);
}
const key = (r) => r.key;

if (process.argv.includes('--write')) {
  const old = fs.existsSync(LIST) ? JSON.parse(fs.readFileSync(LIST, 'utf8')) : { entries: [] };
  const known = new Map(old.entries.map((e) => [e.key || (e.site.split(':')[0] + '|' + e.literal + '#' + (e.nth || 1)), e]));
  const entries = rows.map((r) => {
    const prev = known.get(r.key);
    const cls = r.msg ? 'message' : (/^(حذف|استرجاع|تأكيد)$/.test(r.literal) ? 'confirm-word' : 'status-free-text');
    const base = { key: r.key, site: r.site, line: r.line, literal: r.literal, class: cls };
    return prev ? Object.assign({}, prev, base) : Object.assign(base, { verdict: 'مسجّل — مش بوابة مصادقة', note: 'جرد ١ يناير ٢٠٢٧' });
  });
  fs.writeFileSync(LIST, JSON.stringify({
    note: 'قايمة مقارنات النص العربي جوه معالجات الأخطاء. أي سطر جديد مش هنا = التيست بيفشل. class=message ممنوع تمامًا.',
    generated_by: 'test/arabic-gate-scan.test.js --write',
    count: entries.length,
    entries,
  }, null, 1) + '\n', 'utf8');
  console.log('اتكتبت القايمة: ' + entries.length + ' سطر في ' + path.relative(ROOT, LIST));
  process.exit(0);
}

let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };
const known = JSON.parse(fs.readFileSync(LIST, 'utf8'));
const knownKeys = new Set(known.entries.map((e) => e.key || (e.site.split(':')[0] + '|' + e.literal + '#1')));
const foundKeys = new Set(rows.map(key));

const fresh = [...foundKeys].filter((k) => !knownKeys.has(k));
ok(fresh.length === 0, 'مفيش مقارنة نص عربي جديدة في معالج خطأ (' + rows.length + ' سطر معروف)', fresh.slice(0, 8));
const msgs = rows.filter((r) => r.msg).map(key);
ok(msgs.length === 0, 'مفيش مقارنة على .message بنص عربي', msgs);
ok(!known.entries.some((e) => e.class === 'message'), 'القايمة نفسها مفيهاش class=message');
ok(known.count === known.entries.length, 'عدد القايمة مطابق');
const stale = [...knownKeys].filter((k) => !foundKeys.has(k));
if (stale.length) console.log('ℹ ' + stale.length + ' سطر في القايمة اتشال من الكود (تنضيف، مش فشل)');
// البوابة الحرجة: أي مقارنة على نص رسالة جلسة/ترجمة في العميل ممنوعة
const appSrc = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
ok(!/message\s*[!=]==\s*'سجّل الدخول'/.test(appSrc), 'app.js: مفيش بوابة جلسة على نص');
console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail + ' · السطور المفحوصة: ' + rows.length);
if (fail) process.exitCode = 1;
