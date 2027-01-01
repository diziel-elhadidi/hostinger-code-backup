'use strict';
// ============================================================================
// بند ٤١٩ (FM-33) — شاشة صيانة العربية بالكيلومترات
//
// الباك-إند كان موجود ومتوصل (truckmaint.js) والناقص الشاشة. الاختبار بيتأكد من تلاتة:
//   ١) الشاشة موصولة فعلًا في الواجهة (دالة + مسار + قايمة) وبتحكي نفس مسارات الـAPI.
//   ٢) صلاحيات الشاشة هي نفس صلاحيات السيرفر بالحرف — مفيش توسيع صلاحية.
//   ٣) الريندر الفعلي (DOM مزيّف): المستحق بيظهر، حالة العربية بتيجي من الـAPI،
//      والتسجيل بيبعت نفس الحقول اللي truckmaint.js بيقراها.
//   node test/419-truck-maint-screen.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const BE = fs.readFileSync(path.join(ROOT, 'truckmaint.js'), 'utf8');

// ---------- ١) الشاشة موصولة ----------
ok(/async function pageTruckMaint\(main\)/.test(APP), 'دالة الشاشة pageTruckMaint موجودة');
ok(/k === 'truckmaint'\) await pageTruckMaint\(main\)/.test(APP), 'المسار #/truckmaint موصول في route()');
ok(/\['truckmaint', 'صيانة العربية'\]/.test(APP), 'الشاشة في قايمة التطبيق (NAV)');
ok(/NAV_GROUPS[\s\S]{0,4000}'truckmaint'/.test(APP), 'الشاشة في مجموعة «الملاك والأسطول»');

// ---------- ٢) نفس مسارات الـAPI اللي في السيرفر ----------
ok(/p\[0\] !== 'truck-maint'/.test(BE), 'السيرفر بيخدم /api/truck-maint');
ok(/api\('truck-maint'\)/.test(APP), 'الشاشة بتقرا GET /api/truck-maint (المستحق + الدوريات)');
ok(/api\('truck-maint\/' \+ encodeURIComponent\(code\)\)/.test(APP), 'الشاشة بتقرا GET /api/truck-maint/<كود>');
ok(/api\('truck-maint', \{ method: 'POST', body \}\)/.test(APP), 'الشاشة بتسجل بـPOST /api/truck-maint');

// الحقول اللي السيرفر بيقراها فعلًا في log(b)
for (const f of ['b.truck', 'b.kind', 'b.at_km', 'b.at_date', 'b.cost', 'b.note']) ok(BE.includes(f), 'السيرفر بيقرا الحقل ' + f);
for (const f of ['truck: code', 'kind: String(kindSel.value', 'at_km: iKm.value', 'at_date: iDate.value', 'cost: iCost.value', 'note: iNote.value']) ok(APP.includes(f), 'الشاشة بتبعت الحقل ' + f.split(':')[0]);

// ---------- ٣) الصلاحيات: نفس السيرفر بالحرف ----------
// 419 (٣١ ديسمبر ٢٠٢٦): السيرفر اتفكك — الأدوار بقت ثابت `MAINT_STAFF` والشرط `isMaintStaff(u)`،
//   فالتعبير القديم (قايمة حرفية جوه سطر throw) مابقاش موجود والفحص كان بيقارن '' بأدوار الشاشة.
//   بنقرا الثابت نفسه من نفس الملف — لو اتغيّر، الفحص بيسقط.
const beRoles = (BE.match(/const MAINT_STAFF = \[([^\]]+)\];/) || [])[1] || '';
const beList = beRoles.split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
const uiList = (APP.match(/const TRUCK_MAINT_WRITE = \[([^\]]+)\];/) || [])[1] || '';
const uiRoles = uiList.split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
ok(beList.length === 4, 'السيرفر بيحدد أدوار التسجيل (' + beList.join(' · ') + ')');
ok(JSON.stringify(beList.sort()) === JSON.stringify(uiRoles.sort()), 'أدوار الشاشة = أدوار السيرفر بالحرف', beList + ' ≠ ' + uiRoles);

// ---------- ٤) الريندر الفعلي ----------
const src = (() => {
  const i = APP.indexOf('const TRUCK_MAINT_WRITE');
  const j = APP.indexOf('// ---------- بند ٤٢٠', i);
  return APP.slice(i, j > 0 ? j : i + 12000);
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
  if (kids) e.append(...kids);
  return e;
}
const textOf = (n) => String((n && n.textContent) || '');
const walk = (n, out) => { out = out || []; if (!n) return out; out.push(n); (n.children || []).forEach(c => walk(c, out)); return out; };
const hasText = (root, t) => walk(root).some(n => textOf(n).includes(t));
const findTag = (root, tag, t) => walk(root).find(n => n.tag === tag && (!t || textOf(n).includes(t)));

async function run(role, apiMap) {
  const calls = [];
  const toasts = [];
  const ctx = {
    S: { meta: { user: { role } }, data: {} },
    h: el, tr: (x) => x, trf: (t, v) => { let o = String(t == null ? '' : t); if (v) o = o.replace(/\{(\w+)\}/g, (m, k) => (v[k] == null ? m : String(v[k]))); return o; }, toast: (m, bad) => toasts.push(String(m)),
    fmtNum: (n) => String(Math.round(Number(n) * 100) / 100), dzDmy: (v) => (v ? String(v).slice(0, 10) : '—'),
    encodeURIComponent, JSON, Math, Number, String, Object, Array, Promise, Error, console,
    prompt: () => 'سبب',
    api: async (p, o) => {
      calls.push({ path: p, method: (o && o.method) || 'GET', body: o && o.body });
      const v = apiMap[p];
      if (v instanceof Error) throw v;
      return typeof v === 'function' ? v(p, o) : v;
    }
  };
  vm.createContext(ctx);
  vm.runInContext('(async () => {' + src + '\n; globalThis.__page = pageTruckMaint; })()', ctx);
  await new Promise(r => setImmediate(r));
  const main = el('div');
  await ctx.__page(main);
  return { main, calls, toasts };
}

(async () => {
  const due = { due: [{ truck: 'TR-101', due: ['فرامل'], odo_km: 120000 }], intervals: { 'زيت وفلاتر': 10000, 'فرامل': 20000 } };
  const trucks = [{ code: 'TR-101', type: 'قلاب' }, { code: 'TR-202', type: 'فرادة' }];
  const st = { truck: 'TR-101', odo_km: 120000, items: [
    { kind: 'فرامل', interval_km: 20000, last_km: 100000, last_date: '2026-11-01', next_km: 120000, remaining_km: 0, due: true, never: false },
    { kind: 'زيت وفلاتر', interval_km: 10000, last_km: 118000, last_date: '2026-12-01', next_km: 128000, remaining_km: 8000, due: false, never: false }
  ], due: ['فرامل'] };

  const r1 = await run('operations', { 'truck-maint': due, 'trucks': trucks, 'truck-maint/TR-101': st });
  ok(r1.calls.some(c => c.path === 'truck-maint' && c.method === 'GET'), 'أول ما الشاشة تفتح بتقرا /api/truck-maint');
  ok(hasText(r1.main, 'المستحق الآن'), 'قسم «المستحق الآن» ظاهر');
  ok(hasText(r1.main, 'TR-101'), 'العربية المستحقة ظاهرة بالكود');
  ok(hasText(r1.main, 'فرامل'), 'نوع الصيانة المستحق ظاهر');
  ok(r1.calls.some(c => c.path === 'truck-maint/TR-101'), 'حالة العربية بتتجاب من GET /api/truck-maint/TR-101');
  ok(hasText(r1.main, 'مستحقة'), 'النوع المستحق معلّم «مستحقة»');
  ok(hasText(r1.main, '120000'), 'العداد الحالي ظاهر');
  ok(r1.calls.every(c => c.method === 'GET'), 'الشاشة ما بتبعتش أي كتابة من غير ضغطة');
  ok(hasText(r1.main, 'تسجيل الصيانة'), 'زرار التسجيل ظاهر لدور مسموح (operations)');

  // التسجيل: نفس الحقول
  const btn = findTag(r1.main, 'button', 'تسجيل الصيانة');
  ok(!!btn, 'زرار التسجيل موجود');
  const kind = findTag(r1.main, 'select', 'فرامل');
  const nums = walk(r1.main).filter(n => n.tag === 'input' && n.attrs && n.attrs.type === 'number');
  ok(!!kind, 'قايمة أنواع الصيانة متعبّية من دوريات السيرفر');
  const kmIn = nums.find(n => (n.attrs.placeholder || '').includes('عدّاد'));
  ok(!!kmIn, 'خانة العدّاد موجودة');
  if (kmIn) ok(kmIn.value === '120000', 'خانة العدّاد بتتعبّى بالعداد الحالي من السيرفر', kmIn.value);
  if (kind && kmIn && btn) {
    kind.value = 'فرامل'; kmIn.value = '121500';
    await btn.attrs.onclick();
    const post = r1.calls.find(c => c.path === 'truck-maint' && c.method === 'POST');
    ok(!!post, 'الضغط بيسجل POST /api/truck-maint');
    ok(post && post.body.truck === 'TR-101' && post.body.kind === 'فرامل' && String(post.body.at_km) === '121500', 'الحقول المبعوتة هي اللي السيرفر بيقراها', JSON.stringify(post && post.body));
  }

  // دور مش مسموح: مفيش فورم تسجيل
  const r2 = await run('sales', { 'truck-maint': due, 'trucks': trucks, 'truck-maint/TR-101': st });
  ok(!findTag(r2.main, 'button', 'تسجيل الصيانة'), 'دور مش من أدوار السيرفر مايشوفش زرار التسجيل');
  ok(hasText(r2.main, 'تسجيل الصيانة للتشغيل والإدارة والحسابات.'), 'وبيقوله صراحة إن التسجيل لدور تاني');

  // فاضي: مفيش صيانة مستحقة
  const r3 = await run('operations', { 'truck-maint': { due: [], intervals: { 'فرامل': 20000 } }, 'trucks': trucks, 'truck-maint/TR-101': { truck: 'TR-101', odo_km: null, items: [], due: [] } });
  ok(hasText(r3.main, 'مفيش عربية عليها صيانة مستحقة دلوقتي.'), 'الحالة الفاضية ليها رسالة واضحة');

  // خطأ السيرفر بيظهر
  const r4 = await run('operations', { 'truck-maint': new Error('مفيش صلاحية'), 'trucks': trucks });
  ok(hasText(r4.main, 'مفيش صلاحية'), 'رسالة خطأ السيرفر بتظهر على الشاشة');

  console.log(fails ? '\nFAILED 419 — ' + fails + ' فحص فشل' : '\nOK 419 — كل الفحوصات نجحت');
  process.exit(fails ? 1 : 0);
})();
