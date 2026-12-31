'use strict';
// ============================================================================
// test/DEF-070-dzsilent-guard.test.cjs — DEF-070 (٣١ ديسمبر ٢٠٢٦)
//   العيب (تاب «ملاحظات»، شدة بسيط): dzSilent موجودة في app.js بس فيه مواضع
//   `err.textContent = tr(e.message)` غير محمية — يعني لما المستخدم يلغي نافذة كلمة المرور
//   (خطأ cancelled) بتتعرض له رسالة خطأ حمرا كأن العملية فشلت.
//   الفحص: (١) الحارس نفسه بيتنفذ زي ما هو في app.js على الأخطاء الحقيقية والإلغاء،
//          (٢) مفيش ولا موضع بيعرض رسالة خطأ خام من غير الحارس.
//   التشغيل: DZ_ENVGUARD_CI=1 node test/DEF-070-dzsilent-guard.test.cjs
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 180) : '')); } };

// ١) الحارس الحقيقي من الملف نفسه
const m = SRC.match(/const dzSilent = \(e\) => [^\n]+/);
ok(!!m, '١) dzSilent موجودة في app.js', m ? m[0].slice(0, 60) : 'مش موجودة');
let dzSilent = null;
if (m) { try { dzSilent = new Function(m[0] + '\nreturn dzSilent;')(); } catch (e) { dzSilent = null; } }
ok(typeof dzSilent === 'function', '٢) dzSilent بتتنفذ من الكود الحقيقي', typeof dzSilent);
if (typeof dzSilent === 'function') {
  const cancelled = Object.assign(new Error('اتلغى: لازم كلمة المرور'), { cancelled: true });
  ok(dzSilent(cancelled) === true, '٣) الإلغاء (cancelled) بيتقرا صامت', dzSilent(cancelled));
  ok(dzSilent(new Error('فشل حقيقي')) === false, '٤) الخطأ الحقيقي مش صامت', dzSilent(new Error('فشل حقيقي')));
  ok(dzSilent(null) === false && dzSilent(undefined) === false, '٥) القيمة الفاضية مش صامتة', JSON.stringify([dzSilent(null), dzSilent(undefined)]));
}

// ٦) كل عرض لرسالة خطأ خام لازم يكون محمي بالحارس
const raw = [...SRC.matchAll(/err\.textContent = tr\(([A-Za-z_$][\w$]*)\.message\)/g)].map((x) => x[0]);
ok(raw.length === 0, '٦) مفيش «err.textContent = tr(<err>.message)» غير محمي', raw.slice(0, 3));
const guarded = (SRC.match(/dzSilent\([A-Za-z_$][\w$]*\) \? '' : tr\(/g) || []).length;
ok(guarded >= 100, '٧) الحارس مستخدم على نطاق واسع (مش موضع واحد)', guarded);

console.log('\nDEF-070: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
