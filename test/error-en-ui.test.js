'use strict';
// ============================================================================
// test/error-en-ui.test.js — الداشبورد بيقرا error_en (بند تدقيق النصوص — ١٨ ديسمبر ٢٠٢٦)
//   السيرفر بيبعت error_en جنب كل رسالة خطأ من ١٥ ديسمبر، والواجهة كانت بتعرض العربي دايمًا.
//   node test/error-en-ui.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..'), PUB = path.join(ROOT, 'public');
let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

// ---------- ١) الدالة بتشتغل صح ----------
function loadHelper(lang, htmlLang) {
  const src = fs.readFileSync(path.join(ROOT, 'templates', 'twofa.js'), 'utf8');
  const start = src.indexOf("if (typeof window !== 'undefined' && !window.dzErrOf)");
  const m = src.slice(start).match(/^};$/m);
  const code = src.slice(start, start + m.index + 2);
  const store = lang ? JSON.stringify({ lang }) : '{}';
  const sandbox = {
    window: {},
    localStorage: { getItem: (k) => (k === 'dz-prefs' ? store : null) },
    document: { documentElement: { getAttribute: () => (htmlLang || '') } },
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.window.dzErrOf;
}
const E = { error: 'السعر أقل من القاع', error_en: 'Price is below the floor' };

let f = loadHelper('en', 'en');
ok(f(E) === 'Price is below the floor', 'واجهة إنجليزي + error_en: بتعرض الإنجليزي', f(E));
ok(f({ error: 'خطأ عربي' }) === 'خطأ عربي', 'واجهة إنجليزي من غير error_en: بترجع للعربي (مش فاضي)', f({ error: 'خطأ عربي' }));
ok(f({}) === '', 'مفيش ولا نسخة: نص فاضي مش undefined', f({}));
ok(f(null) === '', 'رد فاضي: نص فاضي من غير كسر', f(null));

f = loadHelper('ar', 'ar');
ok(f(E) === 'السعر أقل من القاع', 'واجهة عربي + error_en موجودة: بتعرض العربي', f(E));

// الواجهة بتعرف اللغة من dz-prefs الأول، ولو مفيش من <html lang>
f = loadHelper(null, 'en');
ok(f(E) === 'Price is below the floor', 'من غير تفضيل محفوظ: <html lang=en> بيكفي', f(E));
f = loadHelper('ar', 'en');
ok(f(E) === 'السعر أقل من القاع', 'التفضيل المحفوظ (عربي) بيغلب <html lang>', f(E));

// ---------- ٢) نقطة واحدة في الداشبورد ----------
const app = fs.readFileSync(path.join(PUB, 'app.js'), 'utf8');
ok(/function errMsgOf\(j\)/.test(app), 'app.js فيه errMsgOf — الدالة اللي بتختار النسخة');
ok(/const _m0 = errMsgOf\(j\)/.test(app), 'مسار الأخطاء الموحّد (apiRawCore) بيستخدمها للتوست');
ok(/new Error\(errMsgOf\(j\) \|\|/.test(app), 'الخطأ اللي بيطلع للشاشة بيستخدمها كمان');
ok(/no\(new Error\(errMsgOf\(j\) \|\| 'فشل'\)\)/.test(app), 'الرفع (dzUpload) بيستخدمها');
const rawInApp = (app.match(/(?<!dzErrOf\()(?<!errMsgOf\()\bj\.error\b(?!\s*:)/g) || []).length;
// release/20261218 ضاف سطر dzLogFault(j.error) في نفس المسار — مسموح، وباقي الاستخدامات لسه ٣ أو أقل
ok(rawInApp <= 4, 'مفيش استخدام خام لـj.error في app.js غير الدالة والتعليق وسطر اللوج', 'العدد: ' + rawInApp);

// ---------- ٣) باقي صفحات public ----------
const files = fs.readdirSync(PUB).filter(x => x.endsWith('.js'));
// 2026-12-21: تعريف الدالة المشتركة نفسه فيه j.error (ده الطبيعي) — بنشيله قبل الفحص.
// قبل كده كان الاستثناء نص واحد بالحرف، فأي صفحة بتعرّف dzErrOf بشكل تاني كانت بتتحسب مخالفة (chat.js).
const stripHelper = (s) => s.replace(/window\.dzErrOf = function \(j\) \{[\s\S]*?\n\};/g, '');
const withError = files.filter(x => { const s = stripHelper(fs.readFileSync(path.join(PUB, x), 'utf8')); return /\bj\.error\b|\bx\.j\.error\b/.test(s) && !/return \(j && j\.error\) \? String\(j\.error\) : '';/.test(s) && x !== 'app.js'; });
ok(withError.length === 0, 'مفيش صفحة بتعرض j.error من غير dzErrOf', withError.join(' · '));
const usingHelper = files.filter(x => /dzErrOf/.test(fs.readFileSync(path.join(PUB, x), 'utf8')));
ok(usingHelper.length >= 20, 'الصفحات بقت بتستخدم الدالة المشتركة', 'العدد: ' + usingHelper.length + ' — ' + usingHelper.slice(0, 6).join(' · '));

// ---------- ٤) السيرفر بيبعت النسختين ----------
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/error_en/.test(srv), 'السيرفر لسه بيبعت error_en');
ok(/body\.error_en = _t \|\|/.test(srv), 'وفيه fallback إنجليزي لأي رسالة من غير نسخة');

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
