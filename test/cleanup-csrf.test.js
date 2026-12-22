'use strict';
// test/cleanup-csrf.test.js — 2026-12-22 · CLEANUP-CSRF
//
// العيب في الشيت: «csrf.js لسه في الشجرة وصفر نداء» + قايمة ملفات ميتة (docflag · maintenance ·
// cargosafety · safetyevidence · retentionrules · viewlog · maillang · breakglass).
// الواقع على release: كل الملفات دي **اتشالت فعلًا** — اللي ناقص هو الفحص اللي يثبت إن كل ملف
// ليه «بيتطلب من» ويمنع رجوع الميت. ops/deadfiles.js هو الفحص ده.
//
// بيفشل على الكود القديم (مفيش ops/deadfiles.js) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const exists = (p) => { try { return fs.existsSync(path.join(ROOT, p)); } catch (e) { return false; } };

// ---- ١) الملفات الميتة المسمّاة في الشيت اتشالت ----
const GONE = ['csrf.js', 'docflag.js', 'maintenance.js', 'cargosafety.js', 'safetyevidence.js', 'retentionrules.js', 'viewlog.js', 'maillang.js', 'breakglass.js'];
for (const f of GONE) ok(!exists(f), f + ' مش في الشجرة');

// ---- ١-ب) البند «مش منطبق» بالدليل: التسعة ما كانوش في تاريخ الريبو أصلًا ----
// (main ٢٢ ديسمبر: لو البند نفسه مش قائم يتسجل «مش منطبق» بدليل git log الفاضي)
try {
  const { execSync } = require('node:child_process');
  const never = GONE.filter((f) => {
    try { return execSync('git log --all --oneline -- "' + f + '"', { cwd: ROOT, encoding: 'utf8' }).trim() === ''; } catch (e) { return false; }
  });
  ok(never.length === GONE.length, 'التسعة كلهم مش في تاريخ الريبو = «مش منطبق» مش «اتمسحوا»', never.length + '/' + GONE.length);
} catch (e) { ok(false, 'مقدرتش أقرا git log', String((e && e.message) || e)); }

// ---- ٢) الفحص قراءة بس — مفيش حذف (قرار main ٢٢ ديسمبر: ملف «ميت» عندنا طلع بند مطلوب) ----
const dfsrc = fs.readFileSync(path.join(ROOT, 'ops', 'deadfiles.js'), 'utf8');
ok(!/unlinkSync|rmSync|\brm\s+-|fs\.rm\b/.test(dfsrc), 'ops/deadfiles.js مفيش فيه أي حذف — بيقرأ ويطبع بس');

// ---- ٣) الفحص موجود وشغال ----
let DF = null;
try { DF = require(path.join(ROOT, 'ops', 'deadfiles')); } catch (e) { DF = null; }
ok(!!DF && typeof DF.scan === 'function', 'فيه فحص ملفات ميتة: ops/deadfiles.js');
if (DF) {
  const r = DF.scan();
  ok(r.scanned > 300, 'بيفحص الشجرة كلها', String(r.scanned));
  ok(Array.isArray(r.dead) && Array.isArray(r.alive), 'بيرجّع الميت والحيّ');
  ok(r.alive.length > r.dead.length, 'الأغلبية ليهم بيت يطلبهم', r.alive.length + ' حيّ / ' + r.dead.length + ' ميت');
  const deadNames = r.dead.map((d) => path.basename(d.file));
  ok(deadNames.indexOf('csrf.js') < 0, 'csrf.js مش في قايمة الميت (اتشال)');
  ok(deadNames.indexOf('server.js') < 0 && deadNames.indexOf('meta.js') < 0, 'نقاط الدخول مستثناة');
  // الأغلبية الساحقة من «الميت» سكربتات ترحيل لمرة واحدة — الفحص بيقولها صريح مش بيحذفها
  console.log('  ملاحظة: ' + r.dead.length + ' مرشح — محتاجين قرار قبل الحذف (أغلبهم سكربتات ترحيل)');
}

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
