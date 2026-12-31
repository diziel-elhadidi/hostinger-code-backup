'use strict';
// ============================================================================
// التحصيل المستحق — قايمة التذاكر بدون ميعاد صرف (#/dueswatch)
//
// dueswatch.js كان موصول في السيرفر ومفيش شاشة بتناديه. الشاشة قراءة بس.
// الاختبار: الوصل · نفس المسار · الصلاحيات = السيرفر (بما فيها أدوار تعديل العروض) · الريندر والبحث.
//   node test/dueswatch-screen.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const BE = fs.readFileSync(path.join(ROOT, 'dueswatch.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// ---------- ١) موصولة ----------
ok(/async function pageDuesWatch\(main\)/.test(APP), 'دالة الشاشة pageDuesWatch موجودة');
ok(/k === 'dueswatch'\) await pageDuesWatch\(main\)/.test(APP), 'المسار #/dueswatch موصول في route()');
ok(/\['dueswatch', 'التحصيل المستحق'\]/.test(APP), 'الشاشة في قايمة التطبيق (NAV)');
ok(/NAV_GROUPS[\s\S]{0,3000}'dueswatch'/.test(APP), 'الشاشة في مجموعة «التقارير والضرايب» جنب التحصيل');
ok(/require\('\.\/dueswatch'\)\.route\(ctx\)/.test(SRV), 'السيرفر موصل dueswatch');

// ---------- ٢) نفس المسار ----------
ok(/p\[1\] === 'missing'/.test(BE), 'السيرفر بيخدم /api/dueswatch/missing');
ok(/api\('dueswatch\/missing'\)/.test(APP), 'الشاشة بتنادي GET /api/dueswatch/missing بالظبط');
ok(!/dueswatch[^\n]{0,80}method: 'POST'/.test(APP), 'الشاشة مابتبعتش أي كتابة (قراءة بس)');
for (const f of ['r.client_name', 'r.bol_no', 'r.op_code', 'r.remaining', 'r.total', 'r.paid', 'r.why', 'r.op_status', 'r.delivered_on'])
  ok(APP.includes(f), 'الشاشة بتعرض الحقل اللي السيرفر بيرجّعه: ' + f);

// ---------- ٣) الصلاحيات = السيرفر ----------
ok(/role === 'admin' \|\| role === 'executive'/.test(BE), 'السيرفر: الإدارة والتنفيذي');
ok(/role === 'operations'/.test(BE), 'السيرفر: التشغيل');
ok(/M\.entities && M\.entities\.offers && M\.entities\.offers\.update/.test(BE), 'السيرفر: أدوار تعديل العروض كمان');
ok(/\['admin', 'executive', 'operations'\]\.indexOf\(role\) >= 0 \|\| offerRoles\.indexOf\(role\) >= 0/.test(APP), 'الشاشة بتستخدم نفس التلاتة + أدوار تعديل العروض');
ok(/S\.meta\.entities\.offers\.update/.test(APP), 'وأدوار تعديل العروض بتتجاب من نفس مصدر السيرفر (entities.offers.update)');

// ---------- ٤) الريندر ----------
const src = (() => {
  const i = APP.indexOf('const DZ_TONE');
  const j = APP.indexOf('// ---------- UJ-CLOSE-03-2');
  return APP.slice(i, j);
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
  e.addEventListener = function (ev, fn) { this['on' + ev] = fn; return this; };
  if (kids) e.append(...kids);
  return e;
}
const textOf = (n) => String((n && n.textContent) || '');
const walk = (n, out) => { out = out || []; if (!n) return out; out.push(n); (n.children || []).forEach(c => walk(c, out)); return out; };
const hasText = (root, t) => walk(root).some(n => textOf(n).includes(t));
const countRows = (root) => walk(root).filter(n => n.tag === 'tr').length;

async function run(user, apiMap) {
  const calls = []; const toasts = [];
  const ctx = {
    S: { meta: { user, entities: { offers: { update: ['sales_mgr'] } } }, data: {} }, data: {},
    h: el, tr: (x) => x, trf: (t, v) => { let o = String(t == null ? '' : t); if (v) o = o.replace(/\{(\w+)\}/g, (m, k) => (v[k] == null ? m : String(v[k]))); return o; }, toast: (m) => toasts.push(String(m)),
    fmtNum: (n) => String(Math.round(Number(n) * 100) / 100), moneyC: (v) => String(v),
    dzDmy: (v) => (v ? String(v).slice(0, 10) : '—'), dzBadge: (t) => el('span', {}, t), dzStat: (l, v) => el('div', {}, l + ': ' + v),
    DZ_TONE: { grey: '#eee', green: '#cfc', red: '#fcc', yellow: '#ffc', blue: '#ccf', orange: '#fc9' },
    encodeURIComponent, JSON, Math, Number, String, Object, Array, Promise, Error, console,
    api: async (p, o) => {
      calls.push({ path: p, method: (o && o.method) || 'GET', body: o && o.body });
      const v = apiMap[p];
      if (v instanceof Error) throw v;
      return typeof v === 'function' ? v(p, o) : v;
    }
  };
  vm.createContext(ctx);
  vm.runInContext('(async () => {' + src + '\n; globalThis.__page = pageDuesWatch; })()', ctx);
  await new Promise(r => setImmediate(r));
  const main = el('div');
  await ctx.__page(main);
  return { main, calls, toasts };
}

(async () => {
  const D = { count: 2, total: 21000, rows: [
    { bol_no: 'BOL-1001', op_code: 'OP-77', offer_code: 'OF-9', client: 'CL-3', client_name: 'شركة الدلتا', remaining: 15000, total: 20000, paid: 5000, credit_kind: null, offer_credit_days: null, party_credit_days: null, delivered_on: '2026-12-01', op_status: 'تم التسليم', why: 'لا توجد أيام سماح على الطلب ولا على كارت العميل' },
    { bol_no: 'BOL-1002', op_code: 'OP-78', offer_code: 'OF-10', client: 'CL-4', client_name: 'مصنع النيل', remaining: 6000, total: 6000, paid: 0, credit_kind: null, offer_credit_days: null, party_credit_days: null, delivered_on: null, op_status: 'جاري التنفيذ', why: 'لم تُسلَّم الشحنة ولا يوجد موعد مكتوب' }
  ] };

  const r1 = await run({ role: 'operations' }, { 'dueswatch/missing': D });
  ok(r1.calls.some(c => c.path === 'dueswatch/missing' && c.method === 'GET'), 'فتح الشاشة بيقرا GET /api/dueswatch/missing');
  ok(hasText(r1.main, 'شركة الدلتا') && hasText(r1.main, 'مصنع النيل'), 'أسماء العملاء ظاهرة');
  ok(hasText(r1.main, 'BOL-1001'), 'رقم البوليصة ظاهر');
  ok(hasText(r1.main, 'OP-77'), 'كود النقلة ظاهر');
  ok(hasText(r1.main, '15000'), 'المبلغ المتبقي ظاهر');
  ok(hasText(r1.main, '21000'), 'إجمالي المتبقي (من السيرفر) ظاهر');
  ok(hasText(r1.main, 'سبب الظهور'), 'عمود سبب الظهور موجود');
  ok(hasText(r1.main, 'لا توجد أيام سماح'), 'سبب الظهور لكل تذكرة ظاهر');
  ok(hasText(r1.main, 'تذاكر بدون ميعاد'), 'عدّاد التذاكر ظاهر');
  ok(hasText(r1.main, 'الميعاد بيتكتب من شاشة الطلب نفسها'), 'الشاشة بتقول إنها قراءة بس ومن فين يتكتب الميعاد');
  const link = walk(r1.main).find(n => n.tag === 'a' && String(n.attrs.href || '').includes('OP-77'));
  ok(!!link && link.attrs.href === '#/operations/OP-77', 'كود النقلة لينك لشاشة العمليات', link && link.attrs.href);
  ok(r1.calls.every(c => c.method === 'GET'), 'مفيش أي كتابة — الشاشة قراءة بس');
  ok(countRows(r1.main) === 5, 'صفين بيانات + سطر سبب لكل تذكرة + صف عناوين', String(countRows(r1.main)));

  // البحث
  const q = walk(r1.main).find(n => n.tag === 'input' && String(n.attrs.placeholder || '').includes('دوّر'));
  ok(!!q, 'خانة البحث موجودة');
  if (q) {
    q.value = 'الدلتا'; if (q.oninput) q.oninput();
    ok(hasText(r1.main, 'شركة الدلتا') && !hasText(r1.main, 'مصنع النيل'), 'البحث بالعميل بيفلتر');
    q.value = 'BOL-1002'; if (q.oninput) q.oninput();
    ok(hasText(r1.main, 'مصنع النيل') && !hasText(r1.main, 'شركة الدلتا'), 'البحث برقم البوليصة بيفلتر');
    q.value = 'كلام مش موجود'; if (q.oninput) q.oninput();
    ok(hasText(r1.main, 'مفيش نتايج للبحث.'), 'نتيجة فاضية ليها رسالة');
  }

  // دور مسموح من أدوار تعديل العروض
  const r2 = await run({ role: 'sales_mgr' }, { 'dueswatch/missing': D });
  ok(hasText(r2.main, 'شركة الدلتا'), 'دور تعديل العروض بيشوف القايمة زي السيرفر');
  // دور مش مسموح
  const r3 = await run({ role: 'driver' }, { 'dueswatch/missing': D });
  ok(hasText(r3.main, 'القايمة دي للحسابات والإدارة والمبيعات بس.'), 'دور مش مسموح بيشوف منع صريح');
  ok(r3.calls.length === 0, 'ومابيقراش أي API');
  // فاضية
  const r4 = await run({ role: 'admin' }, { 'dueswatch/missing': { count: 0, total: 0, rows: [] } });
  ok(hasText(r4.main, 'مفيش تذاكر مستحقة بدون ميعاد'), 'القايمة الفاضية ليها رسالة مطمّنة');
  // خطأ السيرفر
  const r5 = await run({ role: 'admin' }, { 'dueswatch/missing': new Error('هذه القائمة للحسابات والإدارة والمبيعات فقط') });
  ok(hasText(r5.main, 'هذه القائمة للحسابات والإدارة والمبيعات فقط'), 'رسالة السيرفر بتظهر زي ما هي');

  console.log(fails ? `\nFAIL ${fails}` : '\nOK dueswatch screen: all checks');
  process.exit(fails ? 1 : 0);
})();
