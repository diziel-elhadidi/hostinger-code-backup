'use strict';
// test/uj-close-05-1-facts.test.js — UJ-CLOSE-05-1-FACTS
//   العميل بيوافق على الإقفال، فلازم يشوف: النقلة · المتفق عليه · المستحق النهائي · الفرق ·
//   إثبات التسليم · حق صاحب العربية. واللي مش موجود يبان «غير متاح» مش فاضي.
//   بنشغّل closeFacts نفسها من public/app.js (مش نسخة) بـDOM مزيّف.
//   node test/uj-close-05-1-facts.test.js
const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const COMPUTE = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');

const el = (tag, attrs, ...kids) => {
  const e = { tag, attrs: attrs || {}, children: [], _cls: new Set(), textContent: '', style: {} };
  if (attrs && attrs.class) String(attrs.class).split(/\s+/).filter(Boolean).forEach((c) => e._cls.add(c));
  e.append = (...xs) => { for (const x of xs) { const n = (x && typeof x === 'object') ? x : { tag: '#text', textContent: String(x), children: [], _cls: new Set() }; if (n.tag === '#text') e.textContent += n.textContent; e.children.push(n); } return e; };
  if (kids.length) e.append(...kids);
  return e;
};
const walk = (n, out) => { out = out || []; if (!n) return out; out.push(n); (n.children || []).forEach((c) => walk(c, out)); return out; };
const textOf = (n) => String((n && (n.textContent || (n.children || []).map(textOf).join(''))) || '');
const flat = (n) => walk(n).map(textOf).join(' | ');

// ---- استخراج closeFacts من الكود ----
const i0 = APP.indexOf('function closeFacts(c, s, mny) {');
ok(i0 > -1, 'لقيت closeFacts في public/app.js');
let depth = 0, i1 = -1;
for (let k = APP.indexOf('{', i0); k < APP.length && i0 > -1; k++) {
  if (APP[k] === '{') depth++;
  else if (APP[k] === '}') { depth--; if (depth === 0) { i1 = k + 1; break; } }
}
ok(i1 > i0, 'استخرجت جسم closeFacts');
const src = i0 > -1 ? APP.slice(i0, i1) : 'function closeFacts(){return null;}';
const money = (v) => (v == null ? 'غير متاح' : Number(v).toLocaleString('en-US') + ' EGP');
const build = (c, s) => {
  const target = {}; const G = { h: el, console, Number, String, Object, Array };
  G.globalThis = target;
  const h2 = { has: () => true, get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k in G ? G[k] : ((...a) => el('div')))), set: (t, k, v) => { t[k] = v; return true; } };
  vm.createContext(new Proxy(target, h2));
  vm.runInContext(src + '\n; globalThis.__f = closeFacts;', vm.createContext(new Proxy(target, h2)));
  return target.__f(c, s, money);
};

// ---- ١) الحالة الكاملة ----
const full = { code: 'OP-77', pod: { ok: true, via: 'pod' }, owner: { locked: true, amount: 42000 }, diff: { agreed: 50000, final: 52000, delta: 2000 } };
const t1 = flat(build(full, { code: 'OP-77' }));
ok(t1.includes('النقلة') && t1.includes('OP-77'), 'النقلة ظاهرة بكودها', t1);
ok(t1.includes('المتفق عليه') && t1.includes('50,000'), 'المتفق عليه ظاهر');
ok(t1.includes('المستحق النهائي') && t1.includes('52,000'), 'المستحق النهائي (اللي عليه) ظاهر');
ok(t1.includes('الفرق') && t1.includes('2,000'), 'الفرق ظاهر');
ok(t1.includes('إثبات التسليم') && t1.includes('موجود'), 'إثبات التسليم ظاهر كـ«موجود»');
ok(t1.includes('حق صاحب العربية') && t1.includes('محجوز') && t1.includes('42,000'), 'حق صاحب العربية محجوز بالمبلغ');
ok(!t1.includes('غير متاح'), 'مفيش «غير متاح» في الحالة الكاملة', t1);

// ---- ٢) الحالة الناقصة: كل حاجة «غير متاح» وليست فاضية ----
const bare = { code: 'OP-78', pod: { ok: false }, owner: { locked: false }, diff: {} };
const t2 = flat(build(bare, { code: 'OP-78' }));
ok(t2.includes('OP-78'), 'النقلة لسه ظاهرة');
ok((t2.match(/غير متاح/g) || []).length >= 3, 'المبلغ والفرق وإثبات التسليم = «غير متاح»', (t2.match(/غير متاح/g) || []).length);
ok(t2.includes('غير محجوز'), 'حق صاحب العربية = «غير محجوز» (مش فاضي)');
ok(!/\|\s*\|\s*\|/.test(t2), 'مفيش بند فاضي في الشجرة', t2);

// ---- ٣) بوليصة موقّعة بدل POD ----
const t3 = flat(build({ code: 'OP-79', pod: { ok: true, via: 'bol' }, owner: { locked: true, amount: null }, diff: { final: 1000 } }, {}));
ok(t3.includes('بوليصة موقّعة'), 'لو الإثبات بوليصة، الشاشة بتقولها');
ok(t3.includes('محجوز'), 'حق صاحب العربية محجوز حتى لو المبلغ مش متاح');

// ---- ٤) التوصيل في closeBox والسيرفر ----
ok(/closeFacts\(c, s, mny\)/.test(APP), 'closeBox بتستخدم closeFacts');
const iFacts = APP.indexOf('closeFacts(c, s, mny)');
const iItems = APP.indexOf('items, diffBox, docsBox');
ok(iFacts > -1 && iItems > iFacts, 'الحقائق بترسم قبل بنود الإقفال');
// ٣١ ديسمبر: الفحص كان بيلزم إرسال owner كامل للعميل. قرار ٣٠ ديسمبر (CLIENT-SEES-SUPPLIER-SHARE)
// شال owner.amount — لأنه كان بيسرّب حق صاحب العربية (= سعر المورد) للعميل. القاعدة الأمنية:
// الحقل الداخلي مايتبعتش أصلًا، مش يتخبى في الواجهة. الفحص بقى يلزم الاتنين: pod يتبعت، والـamount لأ.
ok(/pod: _pod,/.test(PORTAL), 'السيرفر بيبعت إثبات التسليم (pod) للعميل — ده حقه يشوفه');
ok(/owner: \{ locked: !!_own\.locked \}/.test(PORTAL), 'owner للعميل = locked بس');
ok(!/owner: _own/.test(PORTAL), 'مفيش إرسال owner كامل — كان بيسرّب سعر المورد');
ok(!/owner: \{[^}]{0,120}amount/.test(PORTAL), 'owner اللي بيتعتمد للعميل مفيهوش مبلغ خالص');
ok(/CLIENT-SEES-SUPPLIER-SHARE/.test(PORTAL), 'سبب الاستبعاد مكتوب في الكود (قرار ٣٠ ديسمبر)');
ok(/deliveryProofOk\(o\.code\)/.test(PORTAL), 'إثبات التسليم من stages.deliveryProofOk');
ok(/ownerlock'\)\.isLocked\(o\.code\)|_OL\.isLocked\(o\.code\)/.test(PORTAL), 'قفل حق صاحب العربية من ownerlock.isLocked');
ok(/code: o\.code,\n\s+pod: _pod,/.test(PORTAL), 'كود النقلة جوّه s.close');


// ---- ٥) is_due: «لسه مش مستحق» مش «صفر» (UJ-CLOSE-05-1-FACTS) ----
ok(/is_due: !!o\._due,/.test(PORTAL), 'is_due جوّه s.close من نفس _due اللي cinv بيتحسب منها');
ok(/o\.cinv = o\._due && hasC \?/.test(COMPUTE), 'cinv = 0 لما _due=false — يعني final=0 مع is_due=false مش صفر');
// ---- ٦) شكل بند s.breakdown الحقيقي: {l, v, k} وبس ----
ok(/\.map\(\(\[l, v, k\]\) => \(\{ l, l_en: labelEn\(l\), v, k: k \|\| '' \}\)\)/.test(PORTAL), 'بند الفاتورة بيتحوّل لـ{l, l_en, v, k}');
ok(/items: \(s\.breakdown \|\| \[\]\)/.test(PORTAL), 's.close.items = نفس بنود الفاتورة');
ok(!/items:.*\.map\(.*(name|label|title|desc)/.test(PORTAL), 'مفيش إعادة تسمية للمفاتيح (name/label/title/desc) في s.close');


// ---- ٧) state_code مع state (أمر main ٢٢ ديسمبر، وكيل التطبيقات) ----
ok(/state_code: _dec === STG\.CLIENT_APPROVED \? 'approved_by_client'/.test(PORTAL), 'state_code جوّه s.close جانب state (بكود STG.CLIENT_APPROVED)');
['approved_by_client', 'rejected_by_client', 'awaiting_client_approval', 'closed', 'settling'].forEach((c) => {
  ok(new RegExp("'" + c + "'").test(PORTAL), 'الكود ' + c + ' موجود');
});
ok(/state: _dec === STG\.CLIENT_APPROVED \?/.test(PORTAL), 'النص العربي state زي ما هو (توافق للخلف) — نفس شرط state_code');


// ---- ٨) l_en جانب l (أمر main ٢٢ ديسمبر) ----
const PL = require('../portal');
ok(typeof PL.labelEn === 'function', '٨) labelEn مصدّرة من portal.js');
ok(PL.labelEn('النولون') === 'Freight', '٨) النولون -> Freight', PL.labelEn('النولون'));
ok(PL.labelEn('الإجمالي') === 'Total', '٨) الإجمالي -> Total');
ok(PL.labelEn('عطلات (التحميل 3 ساعة، التعتيق 2 ساعة)') === 'Dwell (load 3 h, waiting 2 h)', '٨) العطلات بالساعات -> قالب إنجليزي بنفس الأرقام', PL.labelEn('عطلات (التحميل 3 ساعة، التعتيق 2 ساعة)'));
ok(PL.labelEn('حاجة غير معروفة') === '', '٨) بند مش معروف = l_en فاضي (التطبيق يرجع للعربي)', PL.labelEn('حاجة غير معروفة'));

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
