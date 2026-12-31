'use strict';
// ============================================================================
// تدقيق الترجمة على ملفات الخادم (meta.js · server.js)
//   node test/i18n-server-files-coverage.test.js
//
// المستخرِج هنا مش تعبير نمطي على النص الخام: بيقرا الملف حرف حرف ويفرّق بين
// نص ( ' " ` ) وتعليق ( // /* */ ) — فالتعليقات العربية مش بتتحسب نص واجهة.
// كل نص عربي متبقي في الملف بيتقارن بالكتالوج الحقيقي public/i18n-en.js (بيتنفّذ في vm).
// الاستثناء الوحيد: النصوص الديناميكية اللي فيها ${...} — دي مش مفتاح كتالوج أصلاً.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const AR = /[\u0600-\u06FF]/;
let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const w = {}; w.window = w;
vm.createContext(w);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8'), w, { filename: 'i18n-en.js' });
const C = w.I18N_EN || {};
// نفس تطبيع المفتاح اللي app.js بيستخدمه وقت التشغيل (dzNorm): ضمّ المسافات + trim.
// من غيره كل نص طرفه مسافة كان بيتحسب «من غير ترجمة» وهو مترجم فعلاً.
const NORM = (x) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
const NKEYS = new Set(Object.keys(C).map(NORM));
// مستثنيات مكتوبة بسبب: جمل SQL · مجموعات أرقام · حروف مفردة · رسايل console.
// كل واحد مسجّل في i18n/non-ui-strings.json بنوعه وسببه وملفه وسطره — مش تغطية مخفية.
const NON_UI = (() => {
  try { return new Set((JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'non-ui-strings.json'), 'utf8')).items || []).map((x) => x.ar)); }
  catch (e) { return new Set(); }
})();

// استخراج نصوص حقيقي: بيتخطى التعليقات وبيحافظ على رقم السطر
function literals(file) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const out = []; let i = 0, line = 1;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i + 1 < n && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') line++; i++; }
      i += 2; continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const q = c; const start = line; i++; const buf = [];
      while (i < n && src[i] !== q) {
        if (src[i] === '\\') { buf.push(src[i] + src[i + 1]); i += 2; continue; }
        if (src[i] === '\n') { if (q === '`') { line++; buf.push('\n'); i++; continue; } break; }
        buf.push(src[i]); i++;
      }
      i++;
      const s = buf.join('');
      if (AR.test(s)) out.push({ line: start, ar: s });
      continue;
    }
    i++;
  }
  return out;
}

function report(file) {
  const all = literals(file);
  const uniq = new Map();
  for (const it of all) if (!uniq.has(it.ar)) uniq.set(it.ar, it.line);
  const dynamic = [];
  const missing = [];
  let excluded = 0;
  for (const [ar, line] of uniq) {
    if (ar.includes('${')) { dynamic.push({ ar, line }); continue; }   // نص متحرك — مش مفتاح
    if (ar in C || NKEYS.has(NORM(ar))) continue;
    if (NON_UI.has(ar)) { excluded++; continue; }
    missing.push({ ar, line });
  }
  return { file, total: uniq.size, dynamic: dynamic.length, excluded, missing };
}

const meta = report('meta.js');
const server = report('server.js');

console.log('── meta.js: نصوص عربية ' + meta.total + ' · متحركة ' + meta.dynamic + ' · مستثنى بسبب مكتوب ' + meta.excluded + ' · من غير ترجمة ' + meta.missing.length);
console.log('── server.js: نصوص عربية ' + server.total + ' · متحركة ' + server.dynamic + ' · مستثنى بسبب مكتوب ' + server.excluded + ' · من غير ترجمة ' + server.missing.length);
for (const m of meta.missing.slice(0, 10)) console.log('   meta.js:' + m.line + ' ' + m.ar.slice(0, 70));
for (const m of server.missing.slice(0, 10)) console.log('   server.js:' + m.line + ' ' + m.ar.slice(0, 70));

t('meta.js — كل نص عربي ظاهر للمستخدم ليه ترجمة إنجليزية', () => {
  ok(meta.total > 500, 'عدد النصوص قليل — المستخرِج مش شغال: ' + meta.total);
  ok(meta.missing.length === 0, 'نصوص من غير ترجمة: ' + meta.missing.length + ' مثال: ' + (meta.missing[0] || {}).ar);
});

t('server.js — كل نص عربي ظاهر للمستخدم ليه ترجمة إنجليزية', () => {
  ok(server.total > 500, 'عدد النصوص قليل: ' + server.total);
  ok(server.missing.length === 0, 'نصوص من غير ترجمة: ' + server.missing.length + ' مثال: ' + (server.missing[0] || {}).ar);
});

t('الكتالوج ما زال سليم: مفاتيح كتير وقيم مش فاضية', () => {
  const k = Object.keys(C);
  ok(k.length > 20000, 'عدد المفاتيح: ' + k.length);
  ok(k.every((x) => String(C[x] || '').trim()), 'فيه قيم فاضية');
});

console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
