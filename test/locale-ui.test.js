'use strict';
// ============================================================================
// test/locale-ui.test.js — بند تدقيق النصوص ٤: تنسيق التواريخ والأرقام يتبع لغة الواجهة
//   ar-EG للعربي · en-GB للإنجليزي (مش en-US) · أرقام لاتينية في الحالتين · العملة EGP
//   node test/locale-ui.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const ROOT = path.join(__dirname, '..'), PUB = path.join(ROOT, 'public');
let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

// ---------- ١) الدالة في الصفحات ----------
function loadLoc(prefLang, htmlLang) {
  const src = fs.readFileSync(path.join(PUB, 'agentroom.js'), 'utf8');
  const start = src.indexOf("if (typeof window !== 'undefined' && !window.dzLoc)");
  const m = src.slice(start).match(/^};$/m);
  const code = src.slice(start, start + m.index + 2);
  const store = prefLang ? JSON.stringify({ lang: prefLang }) : '{}';
  const sandbox = { window: {}, localStorage: { getItem: () => store }, document: { documentElement: { getAttribute: () => (htmlLang || '') } } };
  vm.createContext(sandbox); vm.runInContext(code, sandbox);
  return sandbox.window.dzLoc;
}
ok(loadLoc('en')() === 'en-GB', 'واجهة إنجليزي: en-GB', loadLoc('en')());
ok(loadLoc('ar')() === 'ar-EG-u-nu-latn', 'واجهة عربي: ar-EG بأرقام لاتينية', loadLoc('ar')());
ok(loadLoc(null, 'en')() === 'en-GB', 'من غير تفضيل: <html lang=en> بيكفي');
ok(loadLoc('ar', 'en')() === 'ar-EG-u-nu-latn', 'التفضيل المحفوظ بيغلب <html lang>');

// ---------- ٢) التنسيق الفعلي ----------
const d = new Date('2026-12-18T00:00:00Z');
const enTxt = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const arTxt = d.toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric' });
const AR_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/;
ok(!AR_DIGITS.test(enTxt), 'إنجليزي: أرقام لاتينية', enTxt);
ok(!AR_DIGITS.test(arTxt), 'عربي: أرقام لاتينية كمان', arTxt);
ok(/18/.test(enTxt) && /18/.test(arTxt), 'اليوم ظاهر صح في الحالتين', enTxt + ' · ' + arTxt);
const n = (1234567.5).toLocaleString('ar-EG-u-nu-latn');
ok(!AR_DIGITS.test(n), 'الأرقام الكبيرة في العربي لاتينية', n);
const money = (1234.5).toLocaleString('en-GB', { style: 'currency', currency: 'EGP' });
ok(/EGP/.test(money), 'العملة EGP في الإنجليزي', money);
const moneyAr = (1234.5).toLocaleString('ar-EG-u-nu-latn', { style: 'currency', currency: 'EGP' });
ok(/EGP|ج\.م/.test(moneyAr), 'العملة EGP في العربي', moneyAr);

// ---------- ٣) مفيش تنسيق ثابت بالعربي ولا en-US للتواريخ ----------
const files = fs.readdirSync(PUB).filter(f => f.endsWith('.js'));
const hardAr = files.filter(f => /'ar-EG'/.test(fs.readFileSync(path.join(PUB, f), 'utf8')));
ok(hardAr.length === 0, 'مفيش موضع واحد لسه بيستخدم ar-EG ثابت', hardAr.join(' · '));
const arabNum = files.filter(f => /numberingSystem\s*:\s*'arab'/.test(fs.readFileSync(path.join(PUB, f), 'utf8')));
ok(arabNum.length === 0, 'مفيش numberingSystem: arab', arabNum.join(' · '));

const app = fs.readFileSync(path.join(PUB, 'app.js'), 'utf8');
ok(/function dzLoc\(\) \{ return dzLang\(\) === 'en' \? 'en-GB' : 'ar-EG-u-nu-latn'; \}/.test(app), 'app.js: الدالة بتستخدم en-GB وnu-latn');
const uses = (app.match(/dzLoc\(\)/g) || []).length;
ok(uses >= 15, 'app.js بيستخدم الدالة في كل مواضع التنسيق', 'العدد: ' + uses);
const users = files.filter(f => /dzLoc\(\)/.test(fs.readFileSync(path.join(PUB, f), 'utf8')));
ok(users.length >= 18, 'باقي الصفحات بقت بتستخدم الدالة', 'العدد: ' + users.length);
// en-US الباقي أرقام بس (مش تواريخ)
const enUSdates = [];
for (const f of files) {
  const lines = fs.readFileSync(path.join(PUB, f), 'utf8').split('\n');
  lines.forEach((ln, i) => { if (/'en-US'/.test(ln) && /toLocaleDate|toLocaleTime/.test(ln)) enUSdates.push(f + ':' + (i + 1)); });
}
ok(enUSdates.length === 0, 'مفيش تواريخ بـen-US', enUSdates.slice(0, 4).join(' · '));

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
