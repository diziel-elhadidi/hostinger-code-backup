'use strict';
// ============================================================================
// test/STAFF-ACCOUNT-NO-SCREEN.test.js — ٢ يناير ٢٠٢٧ · بند STAFF-ACCOUNT-NO-SCREEN
//   العيب: فورم «الموظفين: جديد» بيعمل سجل موظف ومابيعملش حساب دخول — فالموظف الجديد
//   مالوش يوزر ولا باسورد ولا دور، والحساب بيتعمل من شاشة تانية لوحده.
//   الإصلاح: خانة اختيارية «حساب الدخول» في نفس الفورم، والسيرفر بيعمل الاتنين في **معاملة واحدة**
//   (POST /api/employees/account) — لو الحساب فشل، الموظف مايتعملش. الباسورد هاش بس ومش بيرجع في الرد.
//
//   الجزء (أ): HTTP حقيقي على السيرفر — الموظف + الحساب · الدخول الفعلي · الفشل ⇒ مفيش نص حساب.
//   الجزء (ب): الشاشة الحقيقية (public/app.js في jsdom) — الخانة ظاهرة قبل الحفظ وبتقول المطلوب.
//
//   node test/STAFF-ACCOUNT-NO-SCREEN.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const H = require('./_evharness').boot('staffacct');
const D = H.D;
const now = D.now();

let pass = 0, bad = 0;
const ok = (c, n, x) => {
  if (c) { pass++; console.log('✓ ok STAFF-ACCOUNT-NO-SCREEN: ' + n); }
  else { bad++; console.log('✗ x STAFF-ACCOUNT-NO-SCREEN: ' + n + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 260) : '')); }
};
const S = (r) => (r && r.status) + ' ' + String((r && (r.body || r.json)) || '').slice(0, 200).replace(/\n/g, ' ');
const sess = (role, extra) => H.sess(H.user('sa_' + role + '_' + Math.random().toString(36).slice(2, 6), role, extra || {}));
const ADMIN = sess('admin');
const empCount = () => D.db.prepare('SELECT COUNT(*) c FROM employees').get().c;
const STRONG = 'Dz!Test2027#x';

setTimeout(() => { console.log('✗ x STAFF-ACCOUNT-NO-SCREEN: HARD TIMEOUT'); process.exit(3); }, 150000);

(async () => {
  try {
    // ── (أ) السيرفر
    const before = empCount();
    const body = {
      employee: { name: 'موظف حساب جديد', role: 'سيلز', phone: '01000004444', status: 'نشط', scope: 'كل الأقسام' },
      account: { username: 'newstaff1', role: 'sales', password: STRONG },
    };
    const r = await H.call('POST', '/api/employees/account', { cookie: ADMIN, body });
    ok(r.status === 200 && r.json && r.json.ok === true, '١) الموظف + الحساب اتعملوا في نداء واحد', S(r));
    const empCode = r.json && r.json.code;
    const emp = empCode ? D.db.prepare('SELECT * FROM employees WHERE code=?').get(empCode) : null;
    ok(!!emp && emp.name === 'موظف حساب جديد', '٢) سجل الموظف موجود باسمه', emp);
    const usr = D.db.prepare("SELECT id,username,role,employee,salt,hash FROM users WHERE username='newstaff1'").get();
    ok(!!usr && String(usr.employee) === String(empCode) && usr.role === 'sales', '٣) حساب الدخول موجود ومربوط بالموظف نفسه', usr && { role: usr.role, employee: usr.employee });
    ok(!!usr && !!usr.hash && !('password' in (r.json || {})) && String(r.body || '').indexOf(STRONG) < 0, '٤) الباسورد مخزّن هاش ومش راجع في أي رد', r.body && String(r.body).slice(0, 80));
    ok(empCount() === before + 1, '٥) موظف واحد بس اتضاف (مفيش تكرار)', empCount() + ' vs ' + before);

    // ── الموظف الجديد يقدر يدخل فعلًا
    const lg = await H.call('POST', '/api/login', { body: { username: 'newstaff1', password: STRONG } });
    ok(lg.status === 200, '٦) الموظف الجديد يقدر يدخل بالحساب اللي اتعمل', S(lg));
    // الجلسة: بنستخدم نفس الكوكي اللي السيرفر رجّعه في الهيدر
    const _sc = lg.headers && (lg.headers['set-cookie'] || lg.headers['Set-Cookie']);
    const _ck = _sc ? String(Array.isArray(_sc) ? _sc[0] : _sc).split(';')[0] : '';
    const me = await H.call('GET', '/api/me', { cookie: _ck });
    ok(me.status === 200 && me.json && String((me.json.user && me.json.user.username) || me.json.username || '') === 'newstaff1', '٧) الجلسة اللي الدخول عملها بتعرف مين هو', { cookie: _ck ? 'set' : 'none', body: S(me), keys: Object.keys(lg.json || {}) });

    // ── فشل الحساب ⇒ مفيش موظف (مفيش نص حساب)
    const c1 = empCount();
    const dup = await H.call('POST', '/api/employees/account', {
      cookie: ADMIN,
      body: { employee: { name: 'موظف بالاسم المكرر', role: 'سيلز', status: 'نشط', scope: 'كل الأقسام' }, account: { username: 'newstaff1', role: 'sales', password: STRONG } },
    });
    ok(dup.status >= 400 && dup.status < 500, '٨) اسم مستخدم مكرر ⇒ رفض برسالة', S(dup));
    ok(empCount() === c1, '٩) والفشل ما سابش موظف وراه (مفيش نص حساب)', empCount() + ' vs ' + c1);
    ok(D.db.prepare("SELECT 1 FROM employees WHERE name='موظف بالاسم المكرر'").get() === undefined, '١٠) الموظف اللي فشل حسابه مش موجود خالص');

    const c2 = empCount();
    const weak = await H.call('POST', '/api/employees/account', {
      cookie: ADMIN,
      body: { employee: { name: 'موظف باسورد ضعيف', role: 'سيلز', status: 'نشط', scope: 'كل الأقسام' }, account: { username: 'newstaff2', role: 'sales', password: '123' } },
    });
    ok(weak.status >= 400 && weak.status < 500 && empCount() === c2, '١١) باسورد ضعيف ⇒ رفض ومفيش موظف', S(weak));

    const c3 = empCount();
    const badRole = await H.call('POST', '/api/employees/account', {
      cookie: ADMIN,
      body: { employee: { name: 'موظف دور غلط', role: 'سيلز', status: 'نشط', scope: 'كل الأقسام' }, account: { username: 'newstaff3', role: 'مش-دور', password: STRONG } },
    });
    ok(badRole.status >= 400 && badRole.status < 500 && empCount() === c3, '١٢) دور مش من القايمة ⇒ رفض (الدور مايتخمّنش)', S(badRole));

    // ── صلاحية: مش أي حد يعمل حساب
    const SALES = sess('sales', { employee: 'EMP-SA' });
    H.ins('employees', { code: 'EMP-SA', name: 'سيلز', role: 'سيلز', status: 'نشط', created_at: now });
    const c4 = empCount();
    const noPerm = await H.call('POST', '/api/employees/account', {
      cookie: SALES, body: { employee: { name: 'موظف من غير صلاحية', role: 'سيلز', status: 'نشط', scope: 'كل الأقسام' }, account: { username: 'newstaff4', role: 'sales', password: STRONG } },
    });
    ok(noPerm.status === 403 && empCount() === c4, '١٣) غير الإدارة ممنوع يعمل حساب (403 ومفيش موظف)', S(noPerm));

    // ── (ب) الشاشة الحقيقية
    const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
    const CSS = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
    const meta = {
      settings: { company_name: 'ديزل' },
      user: { name: 'مدير تجربة', role: 'admin', username: 'admin', hr: true },
      roles: { admin: 'مدير النظام', executive: 'تنفيذي', sales: 'مبيعات', operations: 'أوبريشن', accountant: 'محاسب' },
      roles_disabled: [],
      lists: { employee_roles: ['سيلز', 'أوبريشن'], party_status: ['نشط'], price_units_selectable: ['طن'] },
      entities: {
        employees: {
          title: 'الموظفين', can: { create: true, update: true }, prefix: 'EM',
          fields: [
            { k: 'code', l: 'الكود', t: 'text', auto: true },
            { k: 'name', l: 'الاسم', t: 'text', req: true },
            { k: 'role', l: 'الوظيفة', t: 'select', opts: ['سيلز', 'أوبريشن'], req: true },
            { k: 'phone', l: 'التليفون', t: 'text' },
            { k: 'status', l: 'الحالة', t: 'select', opts: ['نشط'], def: 'نشط' },
            { k: 'scope', l: 'النطاق', t: 'select', opts: ['كل الأقسام'], req: true },
          ],
        },
      },
    };
    const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><head><style>' + CSS + '</style></head><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="modal-root"></div></body></html>',
      { url: 'https://dashboard.diziel.app/staff/#/employees/new', runScripts: 'outside-only', pretendToBeVisual: true });
    const w = dom.window;
    w.fetch = async (u) => {
      const url = String(u || '');
      const body = url.indexOf('employees') >= 0 ? [] : {};
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) };
    };
    w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
    w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
    w.scrollTo = () => { }; w.alert = () => { };
    const ctx = dom.getInternalVMContext();
    vm.runInContext(SRC, ctx, { filename: 'app.js' });
    const run = (c) => vm.runInContext(c, ctx);
    await run('new Promise((r) => setTimeout(r, 80))');
    run('S.meta = ' + JSON.stringify(meta) + ';');
    let rendered = '';
    try {
      await run('(async () => { location.hash = "#/employees/new"; await route(); })()');
      await run('new Promise((r) => setTimeout(r, 200))');
      rendered = String(w.document.body.textContent || '');
    } catch (e) { rendered = 'EX ' + e.message; }
    ok(rendered.indexOf('حساب الدخول') >= 0, '١٤) خانة «حساب الدخول» ظاهرة في فورم الموظف قبل الحفظ', rendered.slice(0, 160));
    ok(rendered.indexOf('اسم المستخدم') >= 0 && rendered.indexOf('كلمة السر') >= 0 && rendered.indexOf('الدور') >= 0, '١٥) الخانة فيها اسم المستخدم والدور وكلمة السر', rendered.slice(0, 220));
    const sel = w.document.querySelector('.dz-staff-acct select');
    const opts = sel ? Array.from(sel.options).map((o) => o.value).filter(Boolean) : [];
    ok(opts.length >= 3 && opts.indexOf('sales') >= 0, '١٦) الدور من قايمة أدوار حقيقية (مش خانة كتابة)', opts.join(','));
    ok(rendered.indexOf('ولو الحساب فشل، الموظف مايتعملش') >= 0, '١٧) الشاشة بتقول إن الفشل مايسيبش نص حساب', rendered.slice(0, 200));
    // STAFF-ACCOUNT-PW-LOOK: العين/النسخ جوه خانة كلمة السر · وشريط القوة مش ظاهر فاضي
    const _pwIn = w.document.querySelector('.dz-staff-acct input[type=password]');
    const _pwBox = _pwIn ? _pwIn.closest('.dz-pw-in') : null;
    const _toolsIn = _pwBox ? _pwBox.querySelector('.dz-pwtools') : null;
    ok(!!_pwBox && !!_toolsIn, '١٨) زراير العين والنسخ جوه خانة كلمة السر مش برّاها', _pwBox ? _pwBox.outerHTML.slice(0, 120) : null);
    const _barEl = _pwBox ? Array.from(_pwBox.children).find((el) => el.tagName === 'DIV' && /height:\s*6px/.test(String(el.getAttribute('style') || ''))) : null;
    ok(!_barEl || _barEl.style.display === 'none', '١٩) شريط قوة الباسورد مش ظاهر وهو فاضي', _barEl && _barEl.getAttribute('style'));
    try { w.close(); } catch (e) { }
  } catch (e) {
    bad++; console.log('✗ x STAFF-ACCOUNT-NO-SCREEN: استثناء — ' + (e && e.message));
  }
  console.log('COUNTER ok=' + pass + ' bad=' + bad);
  process.exit(bad || !pass ? 1 : 0);
})();
