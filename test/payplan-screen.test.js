'use strict';
// ============================================================================
// خطة سداد النقلة (#/payplan) — الشاشة على payplan.js
//
// الباك-إند كان مكتوب ومش موصول ولا معروض. الاختبار بيتأكد من:
//   ١) الشاشة موصولة فعلًا (دالة + راوتر + قايمة + مجموعة + بوابة صلاحيات في القايمة).
//   ٢) المسارات والحقول المبعوتة هي اللي payplan.js بيقراها بالحرف.
//   ٣) الصلاحيات: أدوار الشاشة = أدوار السيرفر، ومفيش دور بيشوف زرار كتابة مش من حقه.
//   ٤) الريندر الفعلي (DOM مزيّف): الموقوف بيبان، التحصيل بيتسجل بنفس الحقول، والإلغاء كمان.
//   node test/payplan-screen.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0;
const CONFIRMS = [];   // UI-009: سجل شاشات التأكيد (askConfirm) عشان التيست يتحكم فيها
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const BE = fs.readFileSync(path.join(ROOT, 'payplan.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// ---------- ١) موصولة ----------
ok(/async function pagePayPlan\(main, code0\)/.test(APP), 'دالة الشاشة pagePayPlan موجودة');
ok(/k === 'payplan'\) await pagePayPlan\(main/.test(APP), 'المسار #/payplan موصول في route()');
ok(/\['payplan', 'خطة سداد النقلات'\]/.test(APP), 'الشاشة في قايمة التطبيق (NAV)');
ok(/NAV_GROUPS[\s\S]{0,3000}'payplan'/.test(APP), 'الشاشة في مجموعة «الحسابات»');
ok(/\? \['admin', 'executive', 'accountant', 'fin_mgr', 'operations', 'ops_mgr', 'sales_mgr'\]\.includes\(m\.user\.role\) :/.test(APP), 'بوابة القايمة بتسمح بنفس أدوار القراءة');
ok(/require\('\.\/payplan'\)\.route\(ctx\)/.test(SRV), 'السيرفر بيوصل مسار payplan (كان مكتوب ومش موصول)');

// ---------- ٢) نفس المسارات والحقول ----------
ok(/p\[0\] !== 'payplan'/.test(BE), 'السيرفر بيخدم /api/payplan');
ok(/api\('payplan\/' \+ encodeURIComponent\(code\)\)/.test(APP), 'الشاشة بتقرا GET /api/payplan/<كود>');
ok(/api\('payplan\/mark', \{ method: 'POST', body \}\)/.test(APP), 'الشاشة بتسجل التحصيل بـPOST /api/payplan/mark');
ok(/api\('payplan\/cancel', \{ method: 'POST', body: \{ op_code: code, by: by\.value, hours_to_load: hrs\.value, reason: why\.value \} \}\)/.test(APP), 'الإلغاء بـPOST /api/payplan/cancel بنفس الحقول');
for (const f of ['b.id', 'b.status', 'opts.paid_amount', 'opts.method', 'opts.note']) ok(BE.includes(f), 'السيرفر بيقرا الحقل ' + f + ' في mark()');
for (const f of ['b.op_code', 'opts.by', 'opts.hours_to_load', 'opts.reason']) ok(BE.includes(f), 'السيرفر بيقرا الحقل ' + f + ' في cancel()');
ok(/paid_amount: amt\.value, method: mth\.value, note: note\.value/.test(APP), 'الشاشة بتبعت المبلغ والطريقة والملاحظة');
ok(/api\('pay-sched'\)/.test(APP), 'الشاشة بتقارن نسبها بجدول السداد المعتمد (/api/pay-sched)');
ok(/p\[0\] === 'pay-sched'/.test(SRV), 'مسار /api/pay-sched موجود في السيرفر');

// ---------- ٣) الصلاحيات = السيرفر بالحرف ----------
const beRead = (BE.match(/const READ = \[([^\]]+)\];/) || [])[1] || '';
const beWrite = (BE.match(/const WRITE = \[([^\]]+)\];/) || [])[1] || '';
const list = (s) => s.split(',').map(x => x.trim().replace(/^'|'$/g, '')).filter(Boolean);
const uiRead = list((APP.match(/const PAYPLAN_READ = \[([^\]]+)\];/) || [])[1] || '');
const uiWrite = list((APP.match(/const PAYPLAN_WRITE = \[([^\]]+)\];/) || [])[1] || '');
ok(list(beRead).length === 8 && list(beRead).includes('sales_mgr'), 'السيرفر بيحدد ٨ أدوار قراءة (' + list(beRead).join(' · ') + ')');   // 2026-12-21: sales_mgr اتضاف للكود وده الصح — التيست كان متوقع ٧
ok(JSON.stringify(list(beRead).sort()) === JSON.stringify(uiRead.sort()), 'أدوار القراءة في الشاشة = السيرفر بالحرف', list(beRead) + ' ≠ ' + uiRead);
ok(JSON.stringify(list(beWrite).sort()) === JSON.stringify(uiWrite.sort()), 'أدوار التحصيل في الشاشة = السيرفر بالحرف', list(beWrite) + ' ≠ ' + uiWrite);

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
const findTag = (root, tag, t) => walk(root).find(n => n.tag === tag && (!t || textOf(n).includes(t)));

async function run(role, apiMap, code0) {
  const calls = []; const toasts = [];
  const ctx = {
    S: { meta: { user: { role }, data: {} }, data: {} },
    h: el, tr: (x) => x, toast: (m) => toasts.push(String(m)),
    // ٢٨ ديسمبر ٢٠٢٦ (PAYPLAN-INIT-ALWAYS-FAILS / UI-009): الشاشة بقت بتستخدم trf (قالب بمتغيّرات)
    // زي باقي الشاشات، والساندبوكس مكانش فيه غير tr — فكان بيقع بـReferenceError مش موجود في التطبيق.
    trf: (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m)),
    fmtNum: (n) => String(Math.round(Number(n) * 100) / 100), moneyC: (v) => String(v),
    dzDmy: (v) => (v ? String(v).slice(0, 10) : '—'), dzBadge: (t) => el('span', {}, t), dzStat: (l, v) => el('div', {}, l + ': ' + v),
    DZ_TONE: { grey: '#eee', green: '#cfc', red: '#fcc', yellow: '#ffc', blue: '#ccf', orange: '#fc9' },
    askText: async () => 'سبب',
    askConfirm: (m) => new Promise((res) => { CONFIRMS.push({ msg: String(m), res }); }),
    encodeURIComponent, JSON, Math, Number, String, Object, Array, Promise, Error, console,
    api: async (p, o) => {
      calls.push({ path: p, method: (o && o.method) || 'GET', body: o && o.body });
      const v = apiMap[p];
      if (v instanceof Error) throw v;
      return typeof v === 'function' ? v(p, o) : v;
    }
  };
  vm.createContext(ctx);
  vm.runInContext('(async () => {' + src + '\n; globalThis.__page = pagePayPlan; })()', ctx);
  await new Promise(r => setImmediate(r));
  const main = el('div');
  await ctx.__page(main, code0);
  return { main, calls, toasts };
}

(async () => {
  const PLAN = { plan: [
    { id: 11, op_code: 'OP-1', seq: 1, key: 'deposit', label: 'عربون حجز (١٠٪)', pct: 10, amount: 1500, due_at: '2026-12-25T00:00:00', status: 'مستحقة', paid_amount: null },
    { id: 12, op_code: 'OP-1', seq: 2, key: 'on_arrival', label: 'عند وصول العربية (٥٠٪)', pct: 50, amount: 7500, due_at: '2026-12-25T00:00:00', status: 'مستحقة', paid_amount: null },
    { id: 13, op_code: 'OP-1', seq: 3, key: 'before_unload', label: 'قبل التفريغ (٤٠٪)', pct: 40, amount: 6000, due_at: '2026-12-25T00:00:00', status: 'مستحقة', paid_amount: null }
  ], can_start: { ok: false, why: 'العربون ١٠٪ لسه مش مدفوع — النقلة ماتتحركش قبل تحصيله.', deposit: { id: 11, amount: 1500 } } };
  const SCHED = { deposit: 10, after_load: 60, before_unload: 30 };

  // ---------- قراءة (operations): بيشوف ومابيكتبش ----------
  const r1 = await run('operations', { 'payplan/OP-1': PLAN, 'pay-sched': SCHED }, 'OP-1');
  ok(r1.calls.some(c => c.path === 'payplan/OP-1' && c.method === 'GET'), 'فتح الشاشة بكود بقرا GET /api/payplan/OP-1');
  ok(hasText(r1.main, 'عربون حجز'), 'بند العربون ظاهر باسmeه');
  ok(hasText(r1.main, 'النقلة موقوفة'), 'لافتة الوقف ظاهرة لما العربون مش مدفوع');
  ok(hasText(r1.main, 'العربون ١٠٪ لسه مش مدفوع'), 'سبب الوقف مكتوب زي ما السيرفر رجّعه');
  ok(hasText(r1.main, 'العربون المطلوب'), 'مبلغ العربون المطلوب ظاهر');
  ok(hasText(r1.main, '1500'), 'قيمة العربون ظاهرة');
  ok(hasText(r1.main, 'إجمالي الخطة'), 'إجمالي الخطة ظاهر');
  ok(hasText(r1.main, '15000'), 'إجمالي الخطة = مجموع البنود');
  ok(hasText(r1.main, 'مستحقة'), 'حالة البند ظاهرة');
  ok(hasText(r1.main, 'تنبيه: نسب خطة النقلة'), 'بيحذّر لما نسب الخطة تختلف عن جدول السداد المعتمد');
  ok(!findTag(r1.main, 'button', 'تحصيل'), 'دور قراءة بس مابيشوفش زرار التحصيل');
  ok(!findTag(r1.main, 'button', 'سجّل الإلغاء'), 'دور قراءة بس مابيشوفش زرار الإلغاء');
  ok(r1.calls.every(c => c.method === 'GET'), 'مفيش أي كتابة من غير ضغطة');

  // ---------- كتابة (accountant): التحصيل ----------
  const r2 = await run('accountant', { 'payplan/OP-1': PLAN, 'pay-sched': SCHED }, 'OP-1');
  const b1 = findTag(r2.main, 'button', 'تحصيل');
  ok(!!b1, 'المحاسب بيشوف زرار «تحصيل»');
  await b1.attrs.onclick();
  ok(hasText(r2.main, 'تسجيل تحصيل'), 'الضغط بيفتح فورم التسجيل');
  const amt = walk(r2.main).find(n => n.tag === 'input' && n.attrs && n.attrs.type === 'number' && String(n.value) === '1500');
  ok(!!amt, 'خانة المبلغ متعبّية بمبلغ البند');
  const sel = walk(r2.main).find(n => n.tag === 'select' && walk(n).some(o => textOf(o) === 'نقدي'));
  ok(!!sel, 'قايمة طريقة التحصيل موجودة');
  const go = walk(r2.main).find(n => n.tag === 'button' && textOf(n).trim() === 'سجّل');
  ok(!!go, 'زرار التأكيد موجود');
  if (go && amt) {
    amt.value = '1500';
    await go.attrs.onclick();
    const post = r2.calls.find(c => c.path === 'payplan/mark' && c.method === 'POST');
    ok(!!post, 'الضغط بيسجل POST /api/payplan/mark');
    ok(post && post.body.id === 11 && post.body.status === 'مدفوعة', 'بعت رقم البند وحالة «مدفوعة»');
    ok(post && String(post.body.paid_amount) === '1500' && post.body.method, 'بعت المبلغ والطريقة اللي السيرفر بيقراها');
  }
  // ---------- الإلغاء ----------
  const bySel = walk(r2.main).find(n => n.tag === 'select' && walk(n).some(o => textOf(o) === 'ديزل بيلغي'));
  const hrs = walk(r2.main).find(n => n.tag === 'input' && n.attrs && n.attrs.type === 'number' && String(n.attrs.placeholder || '').includes('ساعة'));
  const why = walk(r2.main).find(n => n.tag === 'input' && String(n.attrs.placeholder || '') === 'سبب الإلغاء');
  const cancelBtn = findTag(r2.main, 'button', 'سجّل الإلغاء');
  ok(!!bySel && !!hrs && !!why && !!cancelBtn, 'فورم الإلغاء كامل (مين بيلغي · كام ساعة · السبب)');
  if (bySel && hrs && why && cancelBtn) {
    bySel.value = 'diziel'; hrs.value = '5'; why.value = 'مفيش عربية';
    // UI-009 (قرار محمد): الإلغاء بيرجّع عربون — لازم تأكيد صريح. التيست بيتأكد إن مفيش POST قبل التأكيد.
    const _p = cancelBtn.attrs.onclick();
    await new Promise((r) => setImmediate(r));
    ok(!r2.calls.find(c => c.path === 'payplan/cancel' && c.method === 'POST'), 'الضغط لوحده مابيبعتش POST — التأكيد مطلوب (UI-009)');
    const _cf = CONFIRMS[CONFIRMS.length - 1];
    ok(!!_cf && /إلغاء النقلة OP-1/.test(_cf.msg), 'شاشة التأكيد بتوضح النقلة والرد', _cf && _cf.msg);
    if (_cf) _cf.res(true);
    await _p;
    const pc = r2.calls.find(c => c.path === 'payplan/cancel' && c.method === 'POST');
    ok(!!pc, 'الضغط بيسجل POST /api/payplan/cancel بعد التأكيد');
    ok(pc && pc.body.op_code === 'OP-1' && pc.body.by === 'diziel' && String(pc.body.hours_to_load) === '5' && pc.body.reason === 'مفيش عربية', 'حقول الإلغاء هي اللي السيرفر بيقراها', JSON.stringify(pc && pc.body));
  }
  // ---------- دور مش مسموح ----------
  const r3 = await run('driver', { 'payplan/OP-1': PLAN }, 'OP-1');
  ok(hasText(r3.main, 'الشاشة دي للحسابات والإدارة والتشغيل والمبيعات بس.'), 'دور مش من أدوار السيرفر بيشوف منع صريح');
  ok(r3.calls.length === 0, 'والشاشة مابتقراش أي API لدور ممنوع');
  // ---------- العربون مدفوع ----------
  const PAID = { plan: PLAN.plan.map(r => (r.key === 'deposit' ? Object.assign({}, r, { status: 'مدفوعة', paid_amount: 1500 }) : r)), can_start: { ok: true } };
  const r4 = await run('operations', { 'payplan/OP-1': PAID, 'pay-sched': { deposit: 10, after_load: 60, before_unload: 30 } }, 'OP-1');
  ok(hasText(r4.main, 'النقلة مسموح تتحرك'), 'لما العربون مدفوع، اللافتة بتقول مسموح');
  ok(hasText(r4.main, 'تنبيه: نسب خطة النقلة'), 'التحذير بيفضل شغال لما الاتنين مش متطابقين (الخطة ١٠/٥٠/٤٠ والنظام ١٠/٦٠/٣٠)');
  ok(hasText(r4.main, 'مدفوعة'), 'حالة «مدفوعة» ظاهرة');
  // ---------- خطأ السيرفر ----------
  // نقلة قديمة مستثناة من البوابة (ترحيل): اللافتة بتقول كده مش «العربون محصّل»
  const GR = { plan: PLAN.plan, can_start: { ok: true, mode: 'block', grandfathered: true } };
  const r6 = await run('operations', { 'payplan/OP-1': GR, 'pay-sched': SCHED }, 'OP-1');
  ok(hasText(r6.main, 'مستثناة من البوابة'), 'النقلة المستثناة بالترحيل ليها لافتة خاصة');
  ok(!hasText(r6.main, 'العربون محصّل — مفيش حاجة واقفة'), 'ومابتقولش إن العربون محصّل وهي مش محصّلة');
  const r5 = await run('accountant', { 'payplan/OP-9': new Error('النقلة غير موجودة') }, 'OP-9');
  ok(hasText(r5.main, 'النقلة غير موجودة'), 'رسالة السيرفر بتظهر زي ما هي');

  console.log(fails ? `\nFAIL ${fails}` : '\nOK payplan screen: all checks');
  process.exit(fails ? 1 : 0);
})();
