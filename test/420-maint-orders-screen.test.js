'use strict';
// ============================================================================
// بند ٤٢٠ (UJ-MT-03) — شاشة أوامر الصيانة
//
// الباك-إند كان موجود ومتوصل (maintorders.js) والناقص الشاشة. الاختبار بيتأكد من:
//   ١) الشاشة موصولة في الواجهة وبتحكي نفس مسارات الـAPI (قايمة · أمر · تقرير · تحريك).
//   ٢) الصلاحيات هي نفس صلاحيات السيرفر بالحرف: الفتح والتحريك لدور، والاعتماد المالي لدور تاني.
//   ٣) الريندر الفعلي (DOM مزيّف): الفلتر، قايمة الأوامر، تفاصيل الأمر وسجله،
//      والأزرار اللي بتظهر على كل حالة وكل دور — والضغط بيبعت نفس حقول maintorders.js.
//   node test/420-maint-orders-screen.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const BE = fs.readFileSync(path.join(ROOT, 'maintorders.js'), 'utf8');

// ---------- ١) الشاشة موصولة ----------
ok(/async function pageMaintOrders\(main\)/.test(APP), 'دالة الشاشة pageMaintOrders موجودة');
ok(/k === 'maintorders'\) await pageMaintOrders\(main\)/.test(APP), 'المسار #/maintorders موصول في route()');
ok(/\['maintorders', 'أوامر الصيانة'\]/.test(APP), 'الشاشة في قايمة التطبيق (NAV)');
ok(/NAV_GROUPS[\s\S]{0,4000}'maintorders'/.test(APP), 'الشاشة في مجموعة «الملاك والأسطول»');

// ---------- ٢) نفس مسارات الـAPI ----------
ok(/p\[0\] !== 'maint-orders'/.test(BE), 'السيرفر بيخدم /api/maint-orders');
ok(/api\('maint-orders' \+ q\)/.test(APP), 'الشاشة بتقرا GET /api/maint-orders بالفلتر');
ok(/api\('maint-orders\/' \+ encodeURIComponent\(code\)\)/.test(APP), 'الشاشة بتقرا GET /api/maint-orders/<كود>');
ok(/api\('maint-orders\/report'\)/.test(APP), 'الشاشة بتقرا GET /api/maint-orders/report');
ok(/api\('maint-orders\/' \+ encodeURIComponent\(code\) \+ '\/' \+ action/.test(APP), 'الشاشة بتحرك الأمر بـPOST /api/maint-orders/<كود>/<حركة>');
ok(/api\('maint-orders', \{ method: 'POST'/.test(APP), 'الشاشة بتفتح أمر جديد بـPOST /api/maint-orders');
for (const a of ["action === 'start'", "action === 'submit'", "action === 'approve'", "action === 'cancel'"]) ok(BE.includes(a), 'السيرفر بيفهم الحركة ' + a);
for (const f of ['b.parts_cost', 'b.labor_cost', 'b.other_cost', 'b.reason']) ok(BE.includes(f), 'السيرفر بيقرا الحقل ' + f);
// ٣١ ديسمبر ٢٠٢٦: الشاشة بقت تبني الحقول بمكوّن costIn (input جوّاه)، فالنمط القديم pP.value مابقاش موجود.
// الفحص بقى على مفتاح الحقل نفسه — والقيمة بتتأكد من الـPOST الفعلي في آخر الملف.
for (const f of ['parts_cost: pP', 'labor_cost: pL', 'other_cost: pO', 'reason: why']) ok(APP.includes(f), 'الشاشة بتبعت الحقل ' + f.split(':')[0]);

// ---------- ٣) الصلاحيات: نفس السيرفر بالحرف ----------
const grab = (name) => {
  const m = BE.match(new RegExp('const ' + name + ' = \\[([^\\]]+)\\]'));
  return m ? m[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean) : [];
};
const beWrite = grab('WRITE_ROLES'), beMoney = grab('MONEY_ROLES');
const uiWrite = (APP.match(/const MAINT_ORDER_WRITE = \[([^\]]+)\];/) || [])[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
const uiMoney = (APP.match(/const MAINT_ORDER_MONEY = \[([^\]]+)\];/) || [])[1].split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
ok(beWrite.length > 0 && JSON.stringify(beWrite.slice().sort()) === JSON.stringify(uiWrite.slice().sort()), 'أدوار الفتح/التحريك = أدوار السيرفر بالحرف', beWrite + ' ≠ ' + uiWrite);
ok(beMoney.length > 0 && JSON.stringify(beMoney.slice().sort()) === JSON.stringify(uiMoney.slice().sort()), 'أدوار الاعتماد المالي = أدوار السيرفر بالحرف', beMoney + ' ≠ ' + uiMoney);
ok(/const MAINT_ORDER_OPEN = \['مفتوح', 'قيد التنفيذ', 'بانتظار الاعتماد'\]/.test(APP), 'الحالات المفتوحة في الشاشة = حالات السيرفر');

// ---------- ٤) الريندر الفعلي ----------
const src = (() => {
  const i = APP.indexOf('const MAINT_ORDER_WRITE');
  const j = APP.indexOf('\n}', APP.indexOf('async function pageMaintOrders(main)'));
  return APP.slice(i, j + 2);
})();

function el(tag, attrs, ...kids) {
  const e = { tag, attrs: attrs || {}, children: [], _text: '', value: (attrs && 'value' in attrs) ? String(attrs.value) : '', style: {} };
  Object.defineProperty(e, 'childNodes', { get() { return this.children; } });
  Object.defineProperty(e, 'textContent', {
    get() { return this._text + this.children.map(c => (c && c.textContent) || '').join(''); },
    set(v) { this._text = String(v == null ? '' : v); this.children = []; }
  });
  e.append = function (...k) {
    k.flat(Infinity).forEach(x => {
      if (x == null || x === false) return;
      this.children.push(typeof x === 'string' ? { tag: '#text', attrs: {}, children: [], childNodes: [], textContent: x, _text: x } : x);
    });
    if (this.tag === 'select' && !this.value) { const o = this.children.find(c => c.tag === 'option'); if (o) this.value = o.value; }
    return this;
  };
  // ٣١ ديسمبر ٢٠٢٦: الشاشة بقت تقرا قيمة الخانة من جوّه الغلاف (costIn → querySelector('input')).
  // الـDOM المزيّف مكانش فيه querySelector فكان بيرمي TypeError. بقى بيدوّر في الأبناء بنفس التاج،
  // فالقيمة اللي التيست بيكتبها في الـinput هي اللي الشاشة بتقراها.
  e.querySelector = function (sel) {
    const t = String(sel || '').replace(/[^a-zA-Z#.\-]/g, '').toLowerCase();
    if (!t) return null;
    const found = walk(this).find((n) => n !== this && String(n.tag || '').toLowerCase() === t);
    return found || null;
  };
  e.querySelectorAll = function (sel) { const one = this.querySelector(sel); return one ? [one] : []; };
  if (kids.length) e.append(...kids);
  return e;
}
const textOf = (n) => String((n && n.textContent) || '');
const walk = (n, out) => { out = out || []; if (!n) return out; out.push(n); (n.children || []).forEach(c => walk(c, out)); return out; };
const hasText = (root, t) => walk(root).some(n => textOf(n).includes(t));
const findBtn = (root, t) => walk(root).find(n => n.tag === 'button' && textOf(n).includes(t));
const findInput = (root, ph) => walk(root).find(n => n.tag === 'input' && String((n.attrs || {}).placeholder || '').includes(ph));

const ROW = { code: 'MO-0001', truck: 'TR-101', kind: 'فرامل', status: 'مفتوح', total_cost: 0, opened_at: '2026-12-20' };
const ORDER = (st, extra) => Object.assign({ order: Object.assign({ code: 'MO-0001', truck: 'TR-101', kind: 'فرامل', status: st, parts_cost: 1200, labor_cost: 300, other_cost: 0, total_cost: 1500, opened_at: '2026-12-20', odometer_km: 120000, vendor_name: 'ورشة النور' }, extra || {}),
  events: [{ at: '2026-12-20T10:00:00Z', kind: 'open', from_status: null, to_status: 'مفتوح', note: 'فرامل', by_name: 'محمد' }] });

async function run(role, apiMap) {
  const calls = [];
  const toasts = [];
  const ctx = {
    S: { meta: { user: { role } }, data: {} },
    h: el, tr: (x) => x, trf: (t, v) => { let o = String(t == null ? '' : t); if (v) o = o.replace(/\{(\w+)\}/g, (m, k) => (v[k] == null ? m : String(v[k]))); return o; }, dzCodePicker: (id) => ({ id, value: '', addEventListener() {} }), toast: (m) => toasts.push(String(m)),
    fmtNum: (n) => String(Math.round(Number(n) * 100) / 100), dzDmy: (v) => (v ? String(v).slice(0, 10) : '—'),
    // ٣١ ديسمبر ٢٠٢٦: الشاشة بتنادي askConfirm قبل الإلغاء — كان ناقص في السياق فكان بيرمي ReferenceError.
    askConfirm: async () => true, askPrompt: async () => 'العربية عطلت', askText: async () => 'العربية عطلت', confirm: () => true,
    // 2026-12-25 (أمر main): الشاشة بتستخدم dzCodePicker (UI-080) — وهمية بتكفي للريندر
    dzCodePicker: async (ent) => ({ id: 'dzdl-' + String(ent), dl: null, rows: [] }),
    encodeURIComponent, JSON, Math, Number, String, Object, Array, Promise, Error, console, prompt: () => 'العربية عطلت',
    api: async (p, o) => {
      calls.push({ path: p, method: (o && o.method) || 'GET', body: o && o.body });
      const v = apiMap[p];
      if (v instanceof Error) throw v;
      return typeof v === 'function' ? v(p, o) : v;
    }
  };
  vm.createContext(ctx);
  vm.runInContext('(async () => {' + src + '\n; globalThis.__page = pageMaintOrders; })()', ctx);
  await new Promise(r => setImmediate(r));
  const main = el('div');
  await ctx.__page(main);
  return { main, calls, toasts };
}

(async () => {
  // القايمة + الفلتر الافتراضي (المفتوح)
  const r1 = await run('operations', { 'maint-orders?open=1': { rows: [ROW] }, 'maint-orders/MO-0001': ORDER('مفتوح'), 'maint-orders/report': { orders: 3, open: 1, closed: 2, cost_total: 4500, avg_hours_to_approve: 6.5, by_truck: [{ truck: 'TR-101', orders: 2, cost: 3000 }] } });
  ok(r1.calls.some(c => c.path === 'maint-orders?open=1'), 'أول ما الشاشة تفتح بتقرا الأوامر المفتوحة (open=1)');
  ok(hasText(r1.main, 'MO-0001'), 'كود الأمر ظاهر في القايمة');
  ok(hasText(r1.main, 'فرامل') && hasText(r1.main, 'مفتوح'), 'نوع الأمر وحالته ظاهرين');
  ok(r1.calls.every(c => c.method === 'GET'), 'الشاشة ما بتبعتش أي كتابة من غير ضغطة');

  // فتح أمر: التفاصيل + الحركات + سجل
  const row = walk(r1.main).find(n => n.tag === 'tr' && textOf(n).includes('MO-0001'));
  ok(!!row, 'صف الأمر موجود وقابل للضغط');
  await row.attrs.onclick();
  ok(r1.calls.some(c => c.path === 'maint-orders/MO-0001'), 'الضغط على الأمر بيجيب تفاصيله من الـAPI');
  ok(hasText(r1.main, 'سجل الأمر'), 'سجل الأمر ظاهر');
  ok(hasText(r1.main, 'اتفتح'), 'حركة الفتح في السجل');

  // الحالة «مفتوح» + دور مسموح: ابدأ التنفيذ
  const startBtn = findBtn(r1.main, 'ابدأ التنفيذ');
  ok(!!startBtn, 'زرار «ابدأ التنفيذ» ظاهر على أمر مفتوح لدور مسموح');
  if (startBtn) {
    await startBtn.attrs.onclick();
    const post = r1.calls.find(c => c.path === 'maint-orders/MO-0001/start' && c.method === 'POST');
    ok(!!post, 'الضغط بيسجل POST /api/maint-orders/MO-0001/start');
  }
  ok(!!findBtn(r1.main, 'قدّم للاعتماد بالتكلفة'), 'زرار التقديم للاعتماد بالتكلفة ظاهر قبل ما يتقدم');

  // قيد التنفيذ: التقديم بالتكلفة
  const r2 = await run('operations', { 'maint-orders?open=1': { rows: [ROW] }, 'maint-orders/MO-0001': ORDER('قيد التنفيذ') });
  await walk(r2.main).find(n => n.tag === 'tr' && textOf(n).includes('MO-0001')).attrs.onclick();
  const sub = findBtn(r2.main, 'قدّم للاعتماد بالتكلفة');
  ok(!!sub, 'أمر «قيد التنفيذ» فيه زرار تقديم للاعتماد');
  const pP = findInput(r2.main, 'قطع الغيار'), pL = findInput(r2.main, 'المصنعية'), pO = findInput(r2.main, 'مصاريف أخرى');
  ok(!!pP && !!pL && !!pO, 'خانات التكلفة التلاتة موجودة');
  if (pP && sub) {
    pP.value = '1800'; pL.value = '400'; pO.value = '50';
    await sub.attrs.onclick();
    const post = r2.calls.find(c => c.path === 'maint-orders/MO-0001/submit' && c.method === 'POST');
    ok(!!post, 'التقديم بيسجل POST .../submit');
    ok(post && post.body.parts_cost === '1800' && post.body.labor_cost === '400' && post.body.other_cost === '50', 'التكلفة بتتبعت بالحقول اللي السيرفر بيقراها', JSON.stringify(post && post.body));
  }
  ok(!findBtn(r2.main, 'اعتماد التكلفة'), 'الاعتماد مايظهرش قبل التقديم للاعتماد');

  // بانتظار الاعتماد: الاعتماد لدور مالي بس، ومش لنفس اللي فتح
  const r3 = await run('accountant', { 'maint-orders?open=1': { rows: [ROW] }, 'maint-orders/MO-0001': ORDER('بانتظار الاعتماد') });
  await walk(r3.main).find(n => n.tag === 'tr' && textOf(n).includes('MO-0001')).attrs.onclick();
  const appr = findBtn(r3.main, 'اعتماد التكلفة');
  ok(!!appr, 'المحاسب بيشوف زرار «اعتماد التكلفة» على أمر بانتظار الاعتماد');
  if (appr) { await appr.attrs.onclick(); ok(r3.calls.some(c => c.path === 'maint-orders/MO-0001/approve' && c.method === 'POST'), 'الاعتماد بيسجل POST .../approve'); }

  const r4 = await run('operations', { 'maint-orders?open=1': { rows: [ROW] }, 'maint-orders/MO-0001': ORDER('بانتظار الاعتماد') });
  await walk(r4.main).find(n => n.tag === 'tr' && textOf(n).includes('MO-0001')).attrs.onclick();
  ok(!findBtn(r4.main, 'اعتماد التكلفة'), 'دور مش مالي مايشوفش زرار الاعتماد (زي السيرفر)');

  // منتهي: مفيش أزرار تحريك
  const r5 = await run('admin', { 'maint-orders?open=1': { rows: [ROW] }, 'maint-orders/MO-0001': ORDER('منتهي') });
  await walk(r5.main).find(n => n.tag === 'tr' && textOf(n).includes('MO-0001')).attrs.onclick();
  ok(!findBtn(r5.main, 'ابدأ التنفيذ') && !findBtn(r5.main, 'إلغاء الأمر'), 'الأمر المقفول مفيش عليه أزرار تحريك');

  // الإلغاء بسبب إجباري
  const r6 = await run('operations', { 'maint-orders?open=1': { rows: [ROW] }, 'maint-orders/MO-0001': ORDER('مفتوح') });
  await walk(r6.main).find(n => n.tag === 'tr' && textOf(n).includes('MO-0001')).attrs.onclick();
  const cancel = findBtn(r6.main, 'إلغاء الأمر');
  ok(!!cancel, 'زرار الإلغاء ظاهر على الأمر المفتوح');
  if (cancel) { await cancel.attrs.onclick(); const post = r6.calls.find(c => c.path === 'maint-orders/MO-0001/cancel'); ok(!!post && post.body.reason === 'العربية عطلت', 'الإلغاء بيبعت السبب'); }

  // أمر جديد: نفس حقول السيرفر
  const nT = findInput(r1.main, 'رقم العربية'), nK = findInput(r1.main, 'نوع الصيانة'), nV = findInput(r1.main, 'الورشة'), nO = findInput(r1.main, 'العداد');
  ok(!!nT && !!nK && !!nV && !!nO, 'خانات أمر الصيانة الجديد موجودة');
  const open = findBtn(r1.main, 'افتح الأمر');
  ok(!!open, 'زرار فتح الأمر ظاهر لدور مسموح');
  if (open) {
    nT.value = 'TR-202'; nK.value = 'إطارات'; nV.value = 'ورشة النور'; nO.value = '90000';
    await open.attrs.onclick();
    const post = r1.calls.find(c => c.path === 'maint-orders' && c.method === 'POST');
    ok(!!post, 'الفتح بيسجل POST /api/maint-orders');
    ok(post && post.body.truck === 'TR-202' && post.body.kind === 'إطارات' && post.body.vendor_name === 'ورشة النور' && String(post.body.odometer_km) === '90000', 'حقوق الأمر الجديد هي اللي السيرفر بيقراها', JSON.stringify(post && post.body));
  }

  // تقرير التكاليف
  const rep = findBtn(r1.main, 'تقرير التكاليف');
  ok(!!rep, 'زرار تقرير التكاليف موجود');
  if (rep) { await rep.attrs.onclick(); await new Promise(r => setImmediate(r)); ok(r1.calls.some(c => c.path === 'maint-orders/report'), 'التقرير بيتجاب من GET /api/maint-orders/report'); ok(hasText(r1.main, '4500'), 'إجمالي التكلفة ظاهر في التقرير'); }

  // دور قراءة بس: مفيش فتح ولا تحريك
  const r7 = await run('reviewer', { 'maint-orders?open=1': { rows: [ROW] }, 'maint-orders/MO-0001': ORDER('مفتوح') });
  ok(hasText(r7.main, 'MO-0001'), 'دور القراءة بيشوف الأوامر');
  ok(!findBtn(r7.main, 'افتح الأمر'), 'دور القراءة مايشوفش زرار فتح أمر');
  await walk(r7.main).find(n => n.tag === 'tr' && textOf(n).includes('MO-0001')).attrs.onclick();
  ok(!findBtn(r7.main, 'ابدأ التنفيذ'), 'دور القراءة مايشوفش أزرار تحريك');

  // خطأ السيرفر بيظهر
  const r8 = await run('operations', { 'maint-orders?open=1': new Error('أوامر الصيانة للتشغيل والأسطول والحسابات والإدارة') });
  ok(hasText(r8.main, 'أوامر الصيانة للتشغيل'), 'رسالة خطأ السيرفر بتظهر على الشاشة');

  console.log(fails ? '\nFAILED 420 — ' + fails + ' فحص فشل' : '\nOK 420 — كل الفحوصات نجحت');
  process.exit(fails ? 1 : 0);
})();
