'use strict';
// ============================================================================
// إثبات سلوك — المجموعة ١ (أمن وصلاحيات): ٢١ ديسمبر ٢٠٢٦
//
//   ١) it.js       — علامة «مسؤول IT» على المستخدم: بتتحدد من شاشة المستخدمين، وبتفتح لوحة الـIT
//   ٢) docacl.js   — صلاحيات المستندات: مالك العربية بيشوف رخصتها، ووكيل السواق بيشوف رخصته
//   ٣) accountdel  — حذف حساب موظف بيلاقي سجل الموظف (كان بيدوّر على عمود مش موجود)
//   ٤) agreementcode — كود موافقة العرض على جدوله المستقل (كان بيتنازع مع جدول agreement.js)
//
//   node test/phantom2-security.test.js
// ============================================================================
const H = require('./_evharness').boot('phantom2');
const { ok, ins, call, db } = H;

// ---------- بيانات أساسية ----------
ins('parties', { code: 'OWN-1', name: 'مالك العربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: 'OWN-9', name: 'مالك تاني', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('parties', { code: 'AG-1', name: 'وكيل', type: 'بروكر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'EV-T1', head_plate: 'EV-T1', status: 'في عملية', tons: 40, owner1: 'OWN-1', approval: 'معتمد', is_test: 0 });
ins('employees', { code: 'EM-7', name: 'موظف تجريبي', role: 'operations', status: 'نشط' });
ins('drivers', { code: 'EV-D1', name: 'سائق', phone: '01000000031', status: 'نشط', agent: 'AG-1', approval: 'معتمد', is_test: 0 });

const admin = H.user('ev-admin', 'admin');
const C = H.sess(admin);

(async () => {
  // ---------- ١) مسؤول IT ----------
  H.T.item = 'it_officer';
  let _ph = 0;
  const mk = (un, role, extra) => call('POST', '/api/users', { cookie: C, body: Object.assign({
    username: un, name: un, role, password: 'Ev!pass1234567890', phone: '010' + String(10000000 + (++_ph)),
    email: un + '@example.test', account_password: 'pw-ev-admin'
  }, extra || {}) });
  const r1 = await mk('ev-it1', 'operations', { it_officer: true });
  ok('إنشاء موظف بعلامة مسؤول IT من شاشة المستخدمين', r1.status === 200, r1.status + ' ' + r1.body.slice(0, 200));
  const r2 = await mk('ev-ops1', 'operations', {});
  ok('إنشاء موظف تشغيل عادي (من غير العلامة)', r2.status === 200, r2.status + ' ' + r2.body.slice(0, 200));

  const list = await call('GET', '/api/users', { cookie: C });
  const U = Array.isArray(list.json) ? list.json : (list.json.users || []);
  const rowIt = U.find((x) => x.username === 'ev-it1');
  const rowOps = U.find((x) => x.username === 'ev-ops1');
  ok('العلامة رجعت من الـAPI (it_officer=1)', rowIt && rowIt.it_officer === 1, JSON.stringify(rowIt && { it_officer: rowIt.it_officer }));
  ok('الموظف العادي من غير العلامة (it_officer=0)', rowOps && rowOps.it_officer === 0, JSON.stringify(rowOps && { it_officer: rowOps.it_officer }));

  const itUser = db.prepare("SELECT id FROM users WHERE username='ev-it1'").get();
  const opsUser = db.prepare("SELECT id FROM users WHERE username='ev-ops1'").get();
  const CIt = H.sess(itUser.id), COps = H.sess(opsUser.id);

  const dIt = await call('GET', '/api/it/dashboard', { cookie: CIt });
  ok('مسؤول IT بيفتح لوحة الـIT (٢٠٠)', dIt.status === 200, dIt.status + ' ' + dIt.body.slice(0, 160));
  const dOps = await call('GET', '/api/it/dashboard', { cookie: COps });
  ok('موظف التشغيل العادي ممنوع من لوحة الـIT (٤٠٣)', dOps.status === 403, dOps.status + ' ' + dOps.body.slice(0, 160));

  const off = await call('PUT', '/api/users/' + itUser.id, { cookie: C, body: { it_officer: false, account_password: 'pw-ev-admin' } });
  ok('شيل العلامة من الشاشة بينجح', off.status === 200, off.status + ' ' + off.body.slice(0, 160));
  const dIt2 = await call('GET', '/api/it/dashboard', { cookie: CIt });
  ok('بعد شيل العلامة: ممنوع (٤٠٣)', dIt2.status === 403, dIt2.status + ' ' + dIt2.body.slice(0, 160));

  // ---------- ٢) صلاحيات المستندات ----------
  H.T.item = 'docacl';
  const DA = require('../docacl');
  const truckDoc = { entity: 'trucks', ref_code: 'EV-T1', kind: 'رخصة عربية' };
  const v1 = DA.canViewDoc(truckDoc, { role: 'portal', party: 'OWN-1' });
  ok('مالك العربية بيشوف رخصة عربيته', v1.ok === true && v1.why === 'truck', JSON.stringify(v1));
  const v2 = DA.canViewDoc(truckDoc, { role: 'portal', party: 'OWN-9' });
  ok('مالك تاني مش بيشوف رخصة عربية مش بتاعته', v2.ok === false, JSON.stringify(v2));

  const drvDoc = { entity: 'drivers', ref_code: 'EV-D1', kind: 'رخصة قيادة' };
  const v3 = DA.canViewDoc(drvDoc, { role: 'agent', party: 'AG-1' });
  ok('وكيل السواق بيشوف رخصة سواقه', v3.ok === true && v3.why === 'driver', JSON.stringify(v3));
  const v4 = DA.canViewDoc(drvDoc, { role: 'agent', party: 'OWN-9' });
  ok('وكيل تاني مش بيشوف رخصة السواق', v4.ok === false, JSON.stringify(v4));

  // ---------- ٣) حذف حساب موظف ----------
  H.T.item = 'accountdel';
  const AD = require('../accountdel');
  const staffId = H.user('ev-staff9', 'operations', { employee: 'EM-7' });
  const tgt = AD.targetOf(staffId);
  ok('هدف الحذف بيلاقي كود الموظف (EM-7) مش اسم المستخدم', tgt && tgt.kind === 'employee' && tgt.code === 'EM-7', JSON.stringify(tgt && { kind: tgt.kind, code: tgt.code }));

  // ---------- ٤) كود موافقة العرض على جدوله ----------
  H.T.item = 'agreementcode';
  const AC = require('../agreementcode');
  const issued = AC.issue('EV-OF1', 5000);
  ok('إصدار كود للعرض بينجح', issued && /^\d{6}$/.test(String(issued.code)), JSON.stringify(issued));
  ok('الكود غلط بيترفض', AC.verify('EV-OF1', '000000', 5000, 'u1', '1.1.1.1') === false, '');
  ok('الكود الصح بيعدي', AC.verify('EV-OF1', issued.code, 5000, 'u1', '1.1.1.1') === true, '');
  ok('بعد الاستخدام: مفيش كود معلّق (استخدام مرة واحدة)', !AC.pending('EV-OF1'), String(AC.pending('EV-OF1')));
  ok('التأكيد اتسجل في سجل التأكيدات', !!AC.confirmationOf('EV-OF1'), '');
  const tbls = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('agreement_codes','agreement_offer_codes') ORDER BY name").all().map((r) => r.name);
  ok('الجدولين منفصلين (agreement_codes + agreement_offer_codes)', tbls.length === 2, JSON.stringify(tbls));
  const authCols = db.prepare('PRAGMA table_info(agreement_codes)').all().map((c) => c.name);
  ok('جدول agreement.js فضل بشكله (ref/user_id) ومتأثرش', authCols.includes('ref') && authCols.includes('user_id') && !authCols.includes('offer'), JSON.stringify(authCols));

  H.done('المجموعة ١ — أمن وصلاحيات');
})().catch((e) => { console.log('CRASH ' + ((e && e.stack) || e)); process.exit(2); });
