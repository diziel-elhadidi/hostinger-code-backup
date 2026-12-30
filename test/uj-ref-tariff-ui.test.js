'use strict';
// test/uj-ref-tariff-ui.test.js — UJ-REF-TARIFF-UI
//   مواصفات وكيل التسعير: النطاق الاسترشادي + شارة «تعريفة معتمدة» على نفس سطر السعر في كارت الخطة.
//   بنشغّل **سطر السعر نفسه** من public/plan.js (مش نسخة) بـDOM مزيّف.
//   node test/uj-ref-tariff-ui.test.js
const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'plan.js'), 'utf8');

const el = (tag, attrs, ...kids) => {
  const e = { tag, attrs: attrs || {}, children: [], _cls: new Set(), textContent: '', style: (attrs && attrs.style) || {} };
  if (attrs && attrs.class) String(attrs.class).split(/\s+/).filter(Boolean).forEach((c) => e._cls.add(c));
  e.append = (...xs) => { for (const x of xs) { const n = (x && typeof x === 'object') ? x : { tag: '#text', textContent: String(x), children: [], _cls: new Set() }; if (n.tag === '#text') e.textContent += n.textContent; e.children.push(n); } return e; };
  if (kids.length) e.append(...kids);
  return e;
};
const walk = (n, out) => { out = out || []; if (!n) return out; out.push(n); (n.children || []).forEach((c) => walk(c, out)); return out; };
const textOf = (n) => String((n && (n.textContent || (n.children || []).map(textOf).join(''))) || '');
const flat = (n) => walk(n).map(textOf).join('');

// ---- نستخرج سطر السعر من الكود ----
const start = SRC.indexOf("const price = h('div', { class: 'ship-m' }");
ok(start > -1, 'لقيت سطر السعر في public/plan.js');
let end = -1;
if (start > -1) {
  const i = SRC.indexOf('(', SRC.indexOf('h', start));
  let depth = 0;
  for (let k = i; k < SRC.length; k++) {
    if (SRC[k] === '(') depth++;
    else if (SRC[k] === ')') { depth--; if (depth === 0) { end = SRC.indexOf(';', k) + 1; break; } }
  }
}
ok(end > start, 'استخرجت السطر كامل');
// hasRange معرّفة قبل السطر — بناخدها معاه
const pre = SRC.lastIndexOf('const hasRange', start);
const stmt = (pre > -1 && pre < start ? SRC.slice(pre, start) : '') + SRC.slice(start, end);

const num = (v) => (v == null || v === '' || isNaN(Number(v))) ? '—' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 0 });
const money = (v, cur) => v == null ? '—' : num(v) + ' ' + (cur || 'EGP');
const build = (pl) => {
  const target = {}; const G = { h: el, pl, num, money, console, Number, String, Object, Array };
  G.globalThis = target;
  const h2 = { has: () => true, get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k in G ? G[k] : ((...a) => el('div')))), set: (t, k, v) => { t[k] = v; return true; } };
  const ctx = vm.createContext(new Proxy(target, h2));
  vm.runInContext(stmt + '\n; globalThis.__price = price;', ctx);
  return target.__price;
};

// ---- ١) سعر + نطاق ----
const p1 = { est_price: 12500, est_cur: 'EGP', indicative_min: 10625, indicative_max: 14375, est_km: 107, est_note: 'تعريفة مرادكو المعتمدة' };
const n1 = build(p1); const t1 = flat(n1);
ok(t1.includes('السعر التقديري') && t1.includes('12,500'), 'السعر بيظهر زي ما هو', t1);
ok(t1.includes('النطاق الاسترشادي: 10,625 EGP – 14,375 EGP'), 'النطاق بمبلغين وبشرطة – وبالعملة', t1);
ok(t1.includes('تعريفة معتمدة'), 'شارة «تعريفة معتمدة» ظاهرة');
ok(t1.includes('107 كم') && t1.includes('تعريفة مرادكو المعتمدة'), 'المسافة والـnote لسه موجودين');
const order = ['السعر التقديري', 'النطاق الاسترشادي', 'تعريفة معتمدة', '107 كم', 'مرادكو'];
const pos = order.map((x) => t1.indexOf(x));
ok(pos.every((v, i) => v > -1 && (i === 0 || v > pos[i - 1])), 'الترتيب: السعر → النطاق → الشارة → المسافة → note', pos);
ok(!!walk(n1).find((n) => n._cls && n._cls.has('muted') && textOf(n).includes('النطاق الاسترشادي')), 'سطر النطاق بـclass muted زي باقي السطر');

// ---- ٢) سعر بدون نطاق: زي دلوقتي بالظبط ----
const n2 = build({ est_price: 9000, est_cur: 'EGP', est_km: 50, est_note: 'من المحرك' }); const t2 = flat(n2);
ok(!t2.includes('النطاق الاسترشادي'), 'مفيش سطر نطاق');
ok(!t2.includes('تعريفة معتمدة'), 'مفيش شارة معتمدة (الخطة على المحرك ليها سعر ومالهاش نطاق)');
ok(t2.includes('9,000') && t2.includes('50 كم') && t2.includes('من المحرك'), 'السعر والمسافة والـnote زي دلوقتي');

// ---- ٣) تعريفة بلا نطاق → تتعامل زي ٢ ----
const t3 = flat(build({ est_price: 5000, est_cur: 'EGP', est_note: 'x' }));
ok(!t3.includes('النطاق الاسترشادي') && !t3.includes('تعريفة معتمدة'), 'تعريفة بلا نطاق = نفس حالة ٢');

// ---- ٤) مفيش سعر ----
const t4 = flat(build({ est_price: null, est_cur: 'EGP', est_note: 'محتاج حمولة' }));
ok(t4.includes('السعر التقديري') && t4.includes('—'), 'مفيش سعر → «—»');
ok(t4.includes('محتاج حمولة') && !t4.includes('النطاق الاسترشادي') && !t4.includes('تعريفة معتمدة'), 'والـnote بس، من غير نطاق ولا شارة');

// ---- ٥) اللي ما يتلمسش ----
ok(/اطلب بضغطة/.test(SRC) && /عقد سعر ثابت/.test(SRC), 'زرار «اطلب بضغطة» و«عقد سعر ثابت» لسه مكانهم');
ok(!/askConfirm\([^)]*indicative/.test(SRC), 'مفيش نص تأكيد بيستخدم النطاق — الطلب والعقد على السعر بس');
ok(!/indicative_(min|max)/.test((SRC.match(/askConfirm\([^;]{0,400}/g) || []).join(' ')), 'ولا أي رسالة تأكيد فيها indicative');
ok(/pl\.est_price\b/.test(SRC.slice(SRC.indexOf("portal/plans/' + pl.id + '/order") - 300, SRC.indexOf("portal/plans/' + pl.id + '/order"))), 'زرار الطلب لسه مبني على est_price');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
