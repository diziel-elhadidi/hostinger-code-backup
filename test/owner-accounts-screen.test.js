'use strict';
// ============================================================================
// حسابات مالك السيارة المعتمدة للصرف (#/owneraccounts)
//
// كان مسار API موجود ومفيش شاشة، وشاشة تانية (اعتماد تسوية المورد) بتقول للمحاسب
// «سجّله من شاشة حسابات الملاك» — يعني طريق مسدود في مسار الفلوس.
// الاختبار بيتأكد من: الوصل · نفس المسارات والحقول · الصلاحيات = السيرفر · الريندر.
//   node test/owner-accounts-screen.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const BE = (() => {
  const i = SRV.indexOf("if (p[0] === 'owner-accounts') {");
  const j = SRV.indexOf("if (await POD.serve(", i);
  return SRV.slice(i, j > 0 ? j : i + 8000);
})();

// ---------- ١) موصولة ----------
ok(/async function pageOwnerAccounts\(main\)/.test(APP), 'دالة الشاشة pageOwnerAccounts موجودة');
ok(/k === 'owneraccounts'\) await pageOwnerAccounts\(main\)/.test(APP), 'المسار #/owneraccounts موصول في route()');
ok(/\['owneraccounts', 'حسابات الملاك'\]/.test(APP), 'الشاشة في قايمة التطبيق (NAV)');
ok(/NAV_GROUPS[\s\S]{0,3000}'owneraccounts'/.test(APP), 'الشاشة في مجموعة «الحسابات»');
ok(/\? \(!!m\.user\.is_owner \|\| \['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'\]\.includes\(m\.user\.role\)\) :/.test(APP), 'بوابة القايمة بتسمح بنفس أدوار القراءة');

// ---------- ٢) نفس المسارات والحقول ----------
ok(/p\[0\] === 'owner-accounts'/.test(BE), 'السيرفر بيخدم /api/owner-accounts');
ok(/api\('owner-accounts' \+ \(oc \? '\/' \+ encodeURIComponent\(oc\) : ''\)\)/.test(APP), 'الشاشة بتقرا GET /api/owner-accounts[?كود المالك]');
ok(/api\('owner-accounts', \{ method: 'POST', body \}\)/.test(APP), 'الشاشة بتضيف بـPOST /api/owner-accounts');
ok(/api\('owner-accounts\/' \+ a\.id \+ '\/deactivate', \{ method: 'POST', body: \{ reason: why \} \}\)/.test(APP), 'الإيقاف بـPOST /api/owner-accounts/<id>/deactivate بسبب');
for (const f of ['b.owner_code', 'b.account_no', 'b.iban', 'b.label', 'b.bank']) ok(BE.includes(f), 'السيرفر بيقرا الحقل ' + f);
ok(/const why = String\(b\.reason/.test(BE), 'السيرفر بيقرا سبب الإيقاف (b.reason)');
ok(/body = \{ owner_code: oc\.value, label: lb\.value, bank: bk\.value, account_no: ac\.value, iban: ib\.value \}/.test(APP), 'الشاشة بتبعت نفس الحقول الخمسة');

// ---------- ٣) الصلاحيات = السيرفر ----------
const beRead = (BE.match(/\['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'\]\.includes\(String\(u\.role \|\| ''\)\)/) || [])[0];
const beWrite = (BE.match(/String\(u\.role \|\| ''\) === 'admin' \|\| _ownerAcct/) || [])[0];
ok(!!beRead, 'السيرفر بيدّي القراءة لـ٥ أدوار مالية');
ok(!!beWrite, 'السيرفر بيدّي الكتابة لمدير النظام أو المالك بس');
const uiRead = ((APP.match(/const OWNER_ACC_READ = \[([^\]]+)\];/) || [])[1] || '').split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
const uiWrite = ((APP.match(/const OWNER_ACC_WRITE = \[([^\]]+)\];/) || [])[1] || '').split(',').map(s => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
ok(JSON.stringify(uiRead) === JSON.stringify(['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr']), 'أدوار القراءة في الشاشة = السيرفر بالحرف', uiRead.join(' · '));
ok(JSON.stringify(uiWrite) === JSON.stringify(['admin']), 'أدوار الكتابة في الشاشة = السيرفر بالحرف (admin، والمالك بالـis_owner)', uiWrite.join(' · '));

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
const byPh = (root, ph) => walk(root).find(n => n.tag === 'input' && String(n.attrs.placeholder || '') === ph);

async function run(user, apiMap) {
  const calls = []; const toasts = [];
  const ctx = {
    S: { meta: { user }, data: {} }, data: {},
    h: el, tr: (x) => x, trf: (t, v) => { let o = String(t == null ? '' : t); if (v) o = o.replace(/\{(\w+)\}/g, (m, k) => (v[k] == null ? m : String(v[k]))); return o; }, toast: (m) => toasts.push(String(m)),
    fmtNum: (n) => String(Math.round(Number(n) * 100) / 100), moneyC: (v) => String(v),
    dzDmy: (v) => (v ? String(v).slice(0, 10) : '—'), dzBadge: (t) => el('span', {}, t), dzStat: (l, v) => el('div', {}, l + ': ' + v),
    DZ_TONE: { grey: '#eee', green: '#cfc', red: '#fcc', yellow: '#ffc', blue: '#ccf', orange: '#fc9' },
    askText: async () => 'السبب من الشاشة',
    encodeURIComponent, JSON, Math, Number, String, Object, Array, Promise, Error, console,
    api: async (p, o) => {
      calls.push({ path: p, method: (o && o.method) || 'GET', body: o && o.body });
      const v = apiMap[p];
      if (v instanceof Error) throw v;
      return typeof v === 'function' ? v(p, o) : v;
    }
  };
  vm.createContext(ctx);
  vm.runInContext('(async () => {' + src + '\n; globalThis.__page = pageOwnerAccounts; })()', ctx);
  await new Promise(r => setImmediate(r));
  const main = el('div');
  await ctx.__page(main);
  return { main, calls, toasts };
}

(async () => {
  const ACCS = { accounts: [
    { id: 7, owner_code: 'OW-5', label: 'الحساب الأساسي', bank: 'البنك الأهلي', account_no: '1234567890', iban: 'EG380019000500000000263180002', active: 1, approved_by: 'admin', approved_at: '2026-12-01', changed_by: 'admin', changed_at: '2026-12-01' },
    { id: 8, owner_code: 'OW-6', label: 'حساب قديم', bank: 'بنك مصر', account_no: '999', iban: '', active: 0, approved_by: 'admin', approved_at: '2026-11-01', changed_by: 'admin', changed_at: '2026-12-10' }
  ] };

  // محاسب: بيقرا، مابيضيفش
  const r1 = await run({ role: 'accountant' }, { 'owner-accounts': ACCS });
  ok(r1.calls.some(c => c.path === 'owner-accounts' && c.method === 'GET'), 'فتح الشاشة بيقرا GET /api/owner-accounts');
  ok(hasText(r1.main, 'OW-5') && hasText(r1.main, 'OW-6'), 'حسابات الملاك ظاهرة بالكود');
  ok(hasText(r1.main, 'البنك الأهلي'), 'البنك ظاهر');
  ok(hasText(r1.main, 'معتمد وشغال'), 'الحالة «معتمد وشغال» ظاهرة');
  ok(hasText(r1.main, 'موقوف'), 'الحساب الموقوف معلّم');
  ok(hasText(r1.main, 'حسابات مسجلة') && hasText(r1.main, 'معتمدة وشغالة'), 'العدّادات ظاهرة');
  ok(!hasText(r1.main, 'إضافة حساب صرف معتمد'), 'المحاسب مابيشوفش فورم الإضافة (السيرفر بيمنعه)');
  ok(!findTag(r1.main, 'button', 'إيقاف'), 'ولا زرار الإيقاف');
  ok(r1.calls.every(c => c.method === 'GET'), 'مفيش كتابة من غير ضغطة');

  // مدير النظام: بيضيف ويوقف
  const r2 = await run({ role: 'admin' }, { 'owner-accounts': ACCS });
  ok(hasText(r2.main, 'إضافة حساب صرف معتمد'), 'مدير النظام بيشوف فورم الإضافة');
  const oc = byPh(r2.main, 'كود مالك السيارة'), ac = byPh(r2.main, 'رقم الحساب'), ib = byPh(r2.main, 'الآيبان (اختياري لو فيه رقم حساب)');
  const lb = byPh(r2.main, 'البيان (مثال: الحساب الأساسي)'), bk = byPh(r2.main, 'البنك');
  ok(!!oc && !!ac && !!ib && !!lb && !!bk, 'حقول الإضافة الخمسة موجودة');
  const addBtn = findTag(r2.main, 'button', 'أضف واعتمد');
  ok(!!addBtn, 'زرار «أضف واعتمد» موجود');
  if (addBtn && oc) {
    oc.value = 'OW-9'; lb.value = 'حساب جديد'; bk.value = 'بنك القاهرة'; ac.value = '5556667'; ib.value = '';
    await addBtn.attrs.onclick();
    const post = r2.calls.find(c => c.path === 'owner-accounts' && c.method === 'POST');
    ok(!!post, 'الضغط بيسجل POST /api/owner-accounts');
    ok(post && post.body.owner_code === 'OW-9' && post.body.account_no === '5556667' && post.body.bank === 'بنك القاهرة' && post.body.label === 'حساب جديد', 'الحقول المبعوتة هي اللي السيرفر بيقراها', JSON.stringify(post && post.body));
  }
  // تحقق قبل الإرسال: كود المالك مطلوب
  const r3 = await run({ role: 'admin' }, { 'owner-accounts': { accounts: [] } });
  const addBtn3 = findTag(r3.main, 'button', 'أضف واعتمد');
  if (addBtn3) { await addBtn3.attrs.onclick(); ok(!r3.calls.some(c => c.method === 'POST'), 'من غير كود مالك مفيش إرسال (رسالة بس)'); }
  ok(hasText(r3.main, 'مفيش حسابات ملاك مسجلة لسه.'), 'الحالة الفاضية ليها رسالة واضحة');

  // الإيقاف بسبب
  const stop = findTag(r2.main, 'button', 'إيقاف');
  ok(!!stop, 'زرار «إيقاف» ظاهر لمدير النظام');
  if (stop) {
    await stop.attrs.onclick();
    const pd = r2.calls.find(c => c.path === 'owner-accounts/7/deactivate' && c.method === 'POST');
    ok(!!pd, 'الضغط بيسجل POST /api/owner-accounts/7/deactivate');
    ok(pd && pd.body.reason === 'السبب من الشاشة', 'بيبعث سبب الإيقاف اللي اتكتب', JSON.stringify(pd && pd.body));
  }
  // المالك (is_owner) بصلاحية admin
  const r4 = await run({ role: 'executive', is_owner: true }, { 'owner-accounts': ACCS });
  ok(hasText(r4.main, 'إضافة حساب صرف معتمد'), 'المالك (is_owner) بيشوف فورم الإضافة زي السيرفر');
  // دور مش مسموح
  const r5 = await run({ role: 'operations' }, { 'owner-accounts': ACCS });
  ok(hasText(r5.main, 'حسابات مالك السيارة للمالية والإدارة العليا بس.'), 'دور مش مسموح بيشوف منع صريح');
  ok(r5.calls.length === 0, 'ومابيقراش أي API');
  // فلتر بكود المالك
  const r6 = await run({ role: 'accountant' }, { 'owner-accounts/OW-5': { accounts: [ACCS.accounts[0]] } });
  const f = byPh(r6.main, 'كود مالك السيارة (اختياري)');
  const show = findTag(r6.main, 'button', 'اعرض الحسابات');
  if (f && show) { f.value = 'OW-5'; await show.attrs.onclick(); ok(r6.calls.some(c => c.path === 'owner-accounts/OW-5'), 'الفلتر بيقرا GET /api/owner-accounts/OW-5'); }
  // خطأ السيرفر
  const r7 = await run({ role: 'accountant' }, { 'owner-accounts': new Error('حسابات مالك السيارة للمالية والإدارة العليا بس') });
  ok(hasText(r7.main, 'حسابات مالك السيارة للمالية والإدارة العليا بس'), 'رسالة السيرفر بتظهر زي ما هي');

  console.log(fails ? `\nFAIL ${fails}` : '\nOK owner accounts screen: all checks');
  process.exit(fails ? 1 : 0);
})();
