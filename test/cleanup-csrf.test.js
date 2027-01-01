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
// viewlog.js اتشال من القايمة: 044bf35 (UJ-SC-06 «من شاف إيه») رجّعه كود حي مطلوب.
const GONE = ['csrf.js', 'docflag.js', 'maintenance.js', 'cargosafety.js', 'safetyevidence.js', 'retentionrules.js', 'maillang.js', 'breakglass.js'];
for (const f of GONE) ok(!exists(f), f + ' مش في الشجرة');

// ---- ١-ب) الملفات دي «ميتة» مش «ماكانتش موجودة»: مش في الشجرة + موجودة في التاريخ + اتشالت في كوميت ----
// (تصحيح ٢٢ ديسمبر: التيست كان بيدّعي إنها ماكانتش في تاريخ الريبو أصلًا، وده غلط — caa3b8a هو اللي حذفها)
try {
  const { execSync } = require('node:child_process');
  // 2026-12-24: نسخة الفحص (predeploy) بتتنسخ من غير .git، فـgit log كان بيفشل.
  // بنقيس على .git بتاع الشجرة الأصلية من GATE_REPO — نفس القياس بالحرف.
  // لو GATE_REPO مش موجود أو .git مش مقروء: الفحص **يفشل**، مفيش مسار «عدّى» من غير قياس.
  const _gitDir = (() => { try { const g = path.join(ROOT, '.git'); if (fs.existsSync(g)) return g; } catch (e) {} const gr = String(process.env.GATE_REPO || '').trim(); if (!gr) return ''; try { const g = path.join(gr, '.git'); return fs.existsSync(g) ? g : ''; } catch (e) { return ''; } })();
  if (!_gitDir) throw new Error('مفيش .git مقروء (لا في نسخة الفحص ولا GATE_REPO) — الفحص مش قادر يقيس');
  const git = (args) => execSync('git --git-dir="' + _gitDir + '" ' + args, { cwd: ROOT, encoding: 'utf8' }).trim();
  const inHistory = GONE.filter((f) => git('log --all --oneline -- "' + f + '"') !== '');
  ok(inHistory.length === GONE.length, 'كلهم موجودين في تاريخ الريبو (اتشالوا، ماكانوش مفقودين)', inHistory.length + '/' + GONE.length);
  const removed = GONE.filter((f) => git('log --all --oneline --diff-filter=D -- "' + f + '"') !== '');
  ok(removed.length === GONE.length, 'كلهم ليهم كوميت حذف معروف في التاريخ', removed.length + '/' + GONE.length);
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
