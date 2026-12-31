'use strict';
// test/privacy-294.test.cjs — بند ٢٩٤: مسؤول الخصوصية (privacy_officer) وإخفاء البيانات الشخصية (mask_pii).
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.PRIV_DIR || path.join(__dirname, '..', '.testdata-priv294');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const P = require('../privacy');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

// ---- ١) التقنيع ----
ok(P.maskPII('01000000000', 'phone') === '••••••000', 'تليفون: آخر ٣ أرقام بس', P.maskPII('01000000000', 'phone'));
ok(P.maskPII('+20 100 000 0000', 'phone').endsWith('000'), 'تليفون فيه مسافات و+ يتقنّع');
ok(P.maskPII('mohamed@diziel.app', 'email') === 'mo•••@diziel.app', 'إيميل: أول حرفين والنطاق', P.maskPII('mohamed@diziel.app', 'email'));
ok(P.maskPII('29808150101234', 'id') === '••••••••••1234', 'رقم قومي: آخر ٤', P.maskPII('29808150101234', 'id'));
ok(P.maskPII('محمد', 'name') === 'م•••', 'اسم: أول حرف بس', P.maskPII('محمد', 'name'));
ok(P.maskPII('', 'phone') === '', 'قيمة فاضية تفضل فاضية');
ok(P.maskPII(null, 'name') === '', 'null يبقى فاضي مش «null»');

// ---- ٢) الصف الكامل ----
const row = { code: 'CD-1', name: 'محمد الهديدي', phone: '01000000000', email: 'm@x.com', national_id: '29808150101234', credit_limit: 5000 };
const m = P.maskRow(row);
ok(m.name === 'م•••' && m.phone === '••••••000' && m.email === 'm•••@x.com', 'الصف بيتقنّع في نسخة');
ok(row.name === 'محمد الهديدي' && row.phone === '01000000000', 'الأصل ما اتغيّرش');
ok(m.credit_limit === 5000 && m.code === 'CD-1', 'الحقول غير الشخصية زي ما هي');

// ---- ٣) الدور موجود في مصدر الأدوار ----
const M = require('../meta');
ok(!!M.ROLES.privacy_officer, 'الدور privacy_officer مسجل في meta.ROLES', String(M.ROLES.privacy_officer));
const R = require('../roles');
ok(R.normalizeRole('privacy_officer').role === 'privacy_officer' && R.normalizeRole('privacy_officer').known === true, 'roles.js بيعرف الدور');

// ---- ٤) الصلاحية ----
ok(P.can({ id: 1, username: 'priv', role: 'privacy_officer' }) === true, 'مسؤول الخصوصية يدخل');
ok(P.can({ id: 2, username: 'sales1', role: 'sales' }) === false, 'السيلز ما يدخلش شاشة الخصوصية');
ok(P.can({ id: 3, username: 'admin1', role: 'admin' }) === false, 'مدير النظام ممنوع من شاشة الخصوصية (قرار محمد ١٩ ديسمبر — التضييق)');

// ---- ٥) القايمة المقنّعة ----
D.db.prepare("INSERT INTO parties(code,name,type,status,phone,national_id) VALUES('CD-1','محمد الهديدي','عميل مباشر','نشط','01000000000','29808150101234')").run();
const list = P.parties('CD-1', 10);
ok(list.length === 1 && list[0].phone === '••••••000' && list[0].name === 'م•••', 'قايمة الأطراف مقنّعة', JSON.stringify(list[0]));

// ---- ٦) الكشف بسبب + سجل ----
const out = P.reveal({ user: { id: 1, username: 'priv', role: 'privacy_officer' }, kind: 'parties', ref: 'CD-1', field: 'phone', reason: 'مراجعة شكوى العميل', ip: '127.0.0.1' });
ok(out.ok === true && out.value === '01000000000', 'الكشف بيرجّع القيمة الكاملة للمسؤول');
const log = D.db.prepare('SELECT * FROM privacy_reveal').all();
ok(log.length === 1 && log[0].username === 'priv' && log[0].field === 'phone' && log[0].reason.includes('شكوى'), 'الكشف اتسجل في privacy_reveal', JSON.stringify(log[0]));
const adm = P.reveal({ user: { id: 3, username: 'admin1', role: 'admin' }, kind: 'parties', ref: 'CD-1', field: 'phone', reason: 'مراجعة شكوى — الأدمن' });
const log2 = D.db.prepare("SELECT * FROM privacy_reveal WHERE username='admin1'").all();
ok(adm.ok === true && log2.length === 1 && log2[0].field === 'phone', 'كشف الأدمن بيتسجل برضه في privacy_reveal', JSON.stringify(log2[0]));
let threw = false; try { P.reveal({ user: { id: 1, username: 'priv' }, kind: 'parties', ref: 'CD-1', field: 'phone', reason: 'x' }); } catch (e) { threw = e.status === 400; }
ok(threw, 'كشف بلا سبب واضح بيترفض (400)');
threw = false; try { P.reveal({ user: { id: 1, username: 'priv' }, kind: 'parties', ref: 'CD-1', field: 'credit_limit', reason: 'مراجعة حساب' }); } catch (e) { threw = e.status === 400; }
ok(threw, 'حقل مش شخصي ما يتكشفش من شاشة الخصوصية');

// ---- ٧) الراوتر: منع غير المسؤول ----
(async () => {
  const mk = (u, method, p, body) => {
    let res = {}; let sent = null;
    const ctx = { req: { url: '/api/privacy/overview' }, res, p, method, u, send: (r, code, b) => { sent = { code, body: b }; }, readBody: async () => body || {}, forbid: (m) => Object.assign(new Error(m || 'forbidden'), { status: 403 }), bad: (m) => Object.assign(new Error(m), { status: 400 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }), ip: '127.0.0.1' };
    return { ctx, out: () => sent };
  };
  let t = mk({ id: 2, username: 'sales1', role: 'sales' }, 'GET', ['privacy', 'overview']);
  let code = 0; try { await P.route(t.ctx); } catch (e) { code = e.status; }
  ok(code === 403, 'راوتر: غير المسؤول بياخد 403', String(code));
  t = mk({ id: 1, username: 'priv', role: 'privacy_officer' }, 'GET', ['privacy', 'overview']);
  await P.route(t.ctx);
  ok(t.out() && t.out().code === 200 && t.out().body.role === 'privacy_officer', 'راوتر: المسؤول بياخد overview');
  ok(t.out().body.counts.parties >= 1, 'العدّاد بيعد الأطراف');
  console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();

