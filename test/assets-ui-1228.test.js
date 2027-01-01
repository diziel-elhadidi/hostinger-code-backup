'use strict';
// ============================================================================
// test/assets-ui-1228.test.js
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ عبر main: واجهة الأصول والإهلاك.
//   • الصلاحية: المالك والستاف المالي بس — أي حد تاني ٤٠٣.
//   • ترحيل الشهر مرتين ⇒ مفيش قيد تاني.
//   • المجمع بعد الترحيل = القسط.
//   • كل الأرقام من الراوتات (depreciation.js) — الواجهة مابتحسبش.
//   node test/assets-ui-1228.test.js
// ============================================================================
const path = require('node:path'); const fs = require('node:fs'); const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-assets-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const D = require(path.join(ROOT, 'db'));
const AS = require(path.join(ROOT, 'assets'));
const DEP = require(path.join(ROOT, 'depreciation'));

const call = async (p, method, u, body) => {
  let out = null;
  const ctx = { p, method, u, url: new URL('http://x/api/' + p.join('/')), req: {}, res: {},
    send: (r, s, b) => { out = { status: s, body: b }; return true; },
    readBody: async () => (body || {}),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: () => Object.assign(new Error('not found'), { status: 404 }) };
  const handled = await AS.route(ctx);
  return { handled, out };
};
const owner = { username: 'owner1', role: 'admin' };
const staff = { username: 'acc1', role: 'accountant' };
const client = { username: 'cl1', role: 'client' };

(async () => {
  // ١) الصلاحية
  let denied = null;
  try { await call(['assets'], 'GET', client); } catch (e) { denied = e; }
  ok(denied && denied.status === 403, '(١) العميل بياخد ٤٠٣', denied && denied.status);
  const deniedRows = (() => { try { return D.db.prepare("SELECT * FROM audit WHERE action='assets_denied'").all(); } catch (e) { return []; } })();
  ok(deniedRows.length === 1, '(١) محاولة العميل متسجلة في التدقيق', deniedRows.length);
  const staffOk = await call(['assets'], 'GET', staff);
  ok(staffOk.handled === true && staffOk.out.status === 200, '(١) الستاف المالي بيدخل', staffOk.out && staffOk.out.status);

  // ٢) إضافة أصل من الراوت
  const added = await call(['assets'], 'POST', staff, { code: 'FA-UI', name: 'ونش', cost: 24000, salvage: 0, months: 12, start_month: '2026-01' });
  ok(added.out.status === 201 && added.out.body.asset.asset.code === 'FA-UI', '(٢) الأصل اتضاف من الراوت', added.out && added.out.status);
  ok(added.out.body.asset.monthly === 2000, '(٢) القسط الشهري ٢٬٠٠٠ (٢٤٬٠٠٠ ÷ ١٢)', added.out.body.asset.monthly);

  // ٣) ترحيل شهر مرتين ⇒ قيد واحد بس
  const p1 = await call(['assets', 'FA-UI', 'post'], 'POST', staff, { period: '2026-01' });
  ok(p1.out.body.posted.length === 1 && p1.out.body.posted[0].amount === 2000, '(٣) شهر ٢٠٢٦-٠١ اترحّل بـ٢٬٠٠٠', p1.out.body.posted);
  const p2 = await call(['assets', 'FA-UI', 'post'], 'POST', staff, { period: '2026-01' });
  ok(p2.out.body.posted.length === 0 && p2.out.body.already === true, '(٣) نفس الشهر تاني ⇒ مفيش قيد جديد', p2.out.body);
  const cnt = D.db.prepare("SELECT COUNT(*) c FROM gl_entries WHERE source='depreciation' AND ref=?").get('DEP-FA-UI-2026-01').c;
  ok(cnt === 1, '(٣) قيد واحد بس في الدفتر', cnt);

  // ٤) المجمع بعد الترحيل = القسط، والقيمة الدفترية = التكلفة − المجمع
  const st = (await call(['assets', 'FA-UI'], 'GET', staff)).out.body;
  ok(st.accumulated === 2000, '(٤) المجمع بعد شهر = ٢٬٠٠٠', st.accumulated);
  ok(st.book_value === 22000, '(٤) القيمة الدفترية = ٢٤٬٠٠٠ − ٢٬٠٠٠ = ٢٢٬٠٠٠', st.book_value);
  ok(st.remaining_months === 11, '(٤) فاضل ١١ شهر', st.remaining_months);

  // ٥) الجدول كله من الراوت
  const list = (await call(['assets'], 'GET', owner)).out.body;
  ok(list.count === 1 && list.assets[0].asset.code === 'FA-UI', '(٥) جدول الأصول من الراوت', list.count);

  // ٦) جدول الراوتات معروض للتسجيل
  ok(Array.isArray(AS.ROUTES) && AS.ROUTES.length === 4 && AS.ROUTES.every(r => r.method && r.path && r.handler && r.perm), '(٦) ROUTES فيه method · path · handler · perm', AS.ROUTES.length);
  let registered = null;
  AS.register((p, h) => { registered = { p, h }; });
  ok(registered && registered.p === 'assets' && typeof registered.h === 'function', '(٦) register() بيسجّل الراوت بسطر واحد', registered && registered.p);

  console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
