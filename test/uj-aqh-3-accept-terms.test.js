'use strict';
// ============================================================================
// test/uj-aqh-3-accept-terms.test.js — بند UJ-AQH-3 «شروط القبول لكل دور»
//   بيثبت على موديول acceptterms.js الحقيقي (اللي السيركر بيركّبه على /api/accept-terms):
//   كل دور له شروطه (عميل · مورد · سائق · وكيل · موظف · شريك) فوق الشروط العامة،
//   والفحص بيرجّع الناقص بالاسم، والقبول بيتسجل بالنسخة، وأي رفع نسخة بيرجّع الحساب «ناقص قبول».
// التشغيل: node test/uj-aqh-3-accept-terms.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);
const throws = (fn, re, l) => { let e = null; try { fn(); } catch (x) { e = x; } ok(!!e && (!re || re.test(e.message)), l, e && e.message); };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'terms-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
const audits = [];
const AT = require('../acceptterms').setDb({ db, now: () => '2026-12-31T13:00:00Z', audit: (u, a, e, c, d) => audits.push({ u, a, d }), getSettings: () => ({}) });

// ١) لكل دور شروطه
const clientT = AT.roleTerms('عميل');
ok(clientT.extra.includes('client_class'), 'العميل: تصنيف العميل مطلوب', clientT.extra);
const supplierT = AT.roleTerms('مورد');
ok(supplierT.extra.includes('supplier_class') && supplierT.extra.includes('national_id'), 'المورد: التصنيف والرقم القومي مطلوبين', supplierT.extra);
const driverT = AT.roleTerms('سائق');
ok(driverT.extra.includes('license_no'), 'السائق: رقم الرخصة مطلوب', driverT.extra);
throws(() => AT.roleTerms('كائن فضائي'), /دور غير معروف/, 'دور غير معروف بيترفض');

// ٢) الفحص بيرجّع الناقص بالاسم
const bad = AT.check('عميل', { email: 'x', phone: '123', password: '123', twofa: false });
eq(bad.ok, false, 'بيانات ناقصة = مرفوض');
const fields = bad.missing.map(m => m.field).sort().join(',');
ok(fields.includes('email') && fields.includes('phone') && fields.includes('password') && fields.includes('twofa') && fields.includes('client_class') && fields.includes('accepted'), 'كل ناقص ظاهر باسمه (إيميل · موبايل · كلمة سر · 2FA · تصنيف · قبول)', fields);

// ٣) موبايل مصري بالصيغ المختلفة
const good = { email: 'a@b.com', phone: '01000000123', password: 'StrongPass1', twofa: true, accepted: true, client_class: 'شركة' };
eq(AT.check('عميل', good).ok, true, 'بيانات سليمة للعميل = مقبول');
eq(AT.check('عميل', Object.assign({}, good, { phone: '+201000000123' })).ok, true, 'الموبايل بصيغة +20 مقبول');
eq(AT.check('عميل', Object.assign({}, good, { phone: '0200000000' })).ok, false, 'رقم أرضي مرفوض');
eq(AT.check('سائق', Object.assign({}, good, { client_class: 'شركة' })).ok, false, 'السائق بشروط العميل مرفوض (ناقص الرخصة)');
eq(AT.check('سائق', Object.assign({}, good, { license_no: 'LIC-9', national_id: '29001011234567' })).ok, true, 'السائق بشروط دوره مقبول');

// ٤) القبول بيتسجل بالنسخة
const u = { id: 7, username: 'drv-7' };
const acc = AT.accept({ role: 'سائق', version: AT.VERSION }, u);
eq(acc.ok, true, 'القبول اتسجل');
eq(acc.already, false, 'أول مرة');
const acc2 = AT.accept({ role: 'سائق', version: AT.VERSION }, u);
eq(acc2.already, true, 'التاني مش بيكرر السطر');
eq(db.prepare('SELECT COUNT(*) c FROM terms_acceptance WHERE username=?').get('drv-7').c, 1, 'سطر قبول واحد بس');
ok(audits.some(a => a.a === 'terms_accepted'), 'وفي سطر تدقيق للقبول');
throws(() => AT.accept({ role: 'سائق', version: '2020-01-01' }, u), /نسخة الشروط مختلفة/, 'قبول بنسخة قديمة بيترفض');

// ٥) حالة القبول: ناقص / مقبول / قديم بعد رفع النسخة
const st1 = AT.status({ id: 8, username: 'new-8', role_label: 'عميل' });
eq(st1.ok, false, 'مستخدم لسه مقبلش = ناقص');
AT.accept({ role: 'عميل' }, { id: 8, username: 'new-8' });
const st2 = AT.status({ id: 8, username: 'new-8', role_label: 'عميل' });
eq(st2.ok, true, 'بعد القبول = مكتمل');
eq(st2.required_version, AT.VERSION, 'والنسخة المطلوبة هي الحالية');
db.prepare("UPDATE terms_acceptance SET version='2020-01-01' WHERE username='new-8'").run();
const st3 = AT.status({ id: 8, username: 'new-8', role_label: 'عميل' });
eq(st3.ok, false, 'لو النسخة اتغيرت = ناقص قبول تاني');
eq(st3.stale, true, 'ومعلّم إن القبول قديم');

// ٦) الراوت
function ctx(method, p, body, u) {
  const out = { status: 0, body: null };
  return {
    out, req: { url: '/api/accept-terms', headers: {} }, res: {}, p, method, u: u || { id: 9, username: 'r9', role_label: 'شريك' },
    send: (res, code, b) => { out.status = code; out.body = b; }, readBody: async () => body || {},
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, nf: () => { const e = new Error('nf'); e.status = 404; throw e; }, bad: (m) => { const e = new Error(m); e.status = 400; throw e; }
  };
}
(async () => {
  const c1 = ctx('GET', ['accept-terms', 'roles']);
  ok(await AT.route(c1) === true && c1.out.body.roles.length === 6, 'الراوت بيرجّع شروط ٦ أدوار', c1.out.body && c1.out.body.roles.length);
  const c2 = ctx('POST', ['accept-terms', 'check'], { role: 'وكيل', data: { email: 'a@b.com', phone: '01100000123', password: 'StrongPass1', twofa: true, accepted: true } });
  await AT.route(c2);
  ok(c2.out.body.ok === false && c2.out.body.missing.some(m => m.field === 'agent_code'), 'الوكيل من غير كود وكيل مرفوض من الراوت', c2.out.body && c2.out.body.missing.map(m => m.field));
  const c3 = ctx('GET', ['accept-terms', 'status']);
  await AT.route(c3);
  ok(c3.out.status === 200 && c3.out.body.role === 'شريك', 'حالة القبول بترجّع دور المستخدم', c3.out.body);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
