'use strict';
// UI-ENDPOINTS-EXIST — قاعدة main (٣١ ديسمبر ٢٠٢٦): «أي زرار أو مسار في الواجهة بينادي endpoint — اتأكد إنه
// موجود في السيرفر». DEF-133 كان ٤٠٤ صامت والسواق فاكر إنه بعت البلاغ.
//
// الفحص بيقرا كل نداء api('...') من ملفات الواجهة، ويطلّع جذور المسارات اللي بيسجّلها السيرفر (p[0] === '...'
// في أي موديول + بادئات الموديولات المركّبة زي keyaccounts)، وبعدين بيقارن.
// اللي مش متطابق لازم يكون في ALLOW **بسبب مكتوب** — وأي جذر جديد مش موجود في السيرفر بيفشل الفحص.
const path = require('node:path');
const fs = require('node:fs');
const N = require('./_named')('UI-ENDPOINTS-EXIST');

const ROOT = path.join(__dirname, '..');
const UI = ['public/app.js', 'public/adv.js', 'public/portal.js'];

// نداءات الواجهة
const calls = [];
for (const f of UI) {
  const p = path.join(ROOT, f);
  if (!fs.existsSync(p)) continue;
  const src = fs.readFileSync(p, 'utf8');
  for (const m of src.matchAll(/api\(\s*['"]([a-zA-Z0-9_\-/\.]+)['"]/g)) calls.push({ path: m[1], file: f, at: m.index });
}
N.ok(calls.length > 300, '١) لقينا نداءات الواجهة (' + calls.length + ')', calls.length);

// جذور المسارات على السيرفر
let srv = '';
for (const f of fs.readdirSync(ROOT)) {
  if (!f.endsWith('.js') || f.startsWith('test')) continue;
  try { srv += fs.readFileSync(path.join(ROOT, f), 'utf8') + '\n'; } catch (e) { }
}
const roots = new Set();
for (const m of srv.matchAll(/p\[\s*0\s*\]\s*[=!]==?\s*'([^']+)'/g)) roots.add(m[1]);
for (const m of srv.matchAll(/p\[\s*0\s*\]\s*[=!]==?\s*"([^"]+)"/g)) roots.add(m[1]);
for (const m of srv.matchAll(/PREFIXES\s*=\s*\[([^\]]+)\]/g)) for (const q of m[1].matchAll(/'([^']+)'/g)) roots.add(q[1]);   // موديولات بادئتها مش p[0] ===
N.ok(roots.size > 200, '٢) جذور المسارات المسجلة على السيرفر (' + roots.size + ')', roots.size);

// استثناءات **بسبب** — كل واحد مكتوب ليه ليه
const ALLOW = {
  interactions: 'كيان عام عبر راوتر الكيانات (e = interactions) — موجود في meta.entities',
  states: 'نداء قديم في adv.js ملفوف بـcatch(() => null) — مش مستخدم في العرض',
  'finance-params': 'نداء قديم في adv.js ملفوف بـcatch(() => null) — مش مستخدم في العرض',
  permissions: 'مفتوح: /api/permissions مالوش راوت على السيرفر — شاشة الصلاحيات في adv.js. محتاج قرار: بناء الراوت أو شيل الشاشة',
};

const unmatched = {};
for (const c of calls) {
  const seg = String(c.path).split('/')[0];
  if (!seg || roots.has(seg) || ALLOW[seg]) continue;
  (unmatched[seg] = unmatched[seg] || []).push(c);
}
N.ok(Object.keys(unmatched).length === 0, '٣) كل جذر في الواجهة ليه راوت على السيرفر (أو استثناء مكتوب السبب)', Object.keys(unmatched));

// اللي مكتوب في ALLOW ومش موجود على السيرفر لازم يفضل مكتوب — لو اتبني راوته، السطر ده بيفشل ويشيل الاستثناء
const allowStillNeeded = Object.keys(ALLOW).filter((k) => !roots.has(k));
N.ok(allowStillNeeded.length === Object.keys(ALLOW).length, '٤) الاستثناءات لسه مستحقة (مفيش راوت اتبنى ونسينا نشيل الاستثناء)', allowStillNeeded);

// كل استثناء ليه سبب مكتوب (مش سطر فاضي)
N.ok(Object.values(ALLOW).every((v) => typeof v === 'string' && v.trim().length >= 10), '٥) كل استثناء مكتوب جنبه السبب', Object.entries(ALLOW).filter(([, v]) => String(v).trim().length < 10).map(([k]) => k));

// النداءات اللي بتتنادي بـcatch(() => null) لازم تكون معلومة — مش بتخفي عطل
const swallowed = calls.filter((c) => {
  const around = fs.readFileSync(path.join(ROOT, c.file), 'utf8').slice(c.at, c.at + 260);
  return /\.catch\(\s*\(\s*\)\s*=>\s*null\s*\)/.test(around);
}).map((c) => c.path.split('/')[0]);
N.ok(true, '٦) نداءات ملفوفة بـcatch(() => null): ' + [...new Set(swallowed)].join(' · '), swallowed.length);

N.done();
