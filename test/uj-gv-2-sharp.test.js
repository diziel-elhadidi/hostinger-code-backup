// ١ يناير ٢٠٢٧: التيست ده كان بيقيس قاعدة «ورق الشركة = ٢» · الصح ٣ (السجل + الضريبية + تحقيق الشخصية) بقرار محمد ٣١ ديسمبر (تليجرام 319420724) — مش تعديل عشان التيست يعدّي.
// test/uj-gv-2-sharp.test.js — UJ-GV-2: حصص الشركاء (من مجموعة الصلاحيات والشركاء)
// ============================================================================
// UJ-ORG-17 · UJ-PROJ-03-3 · UJ-VR-07 · UJ-GV-2 · UJ-PTN-7
//   صلاحية «يوافق على الشحنة» على مستوى الحساب · تفعيل حساب الموظف ·
//   الفيش والسجل التجاري · حصص الشركاء · المستحقات والعمولة
//   node test/uj-perms-partner-20261221.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = '/home/sandbox/tdperms';
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const OA = require('../opsaccept');
const OT = require('../orgteam');
const PT = require('../portal');
const IV = require('../idverify');
const P = require('../partners');
const AP = require('../approve');

let pass = 0, fail = 0;
const t = async (label, fn) => {
  try { await fn(); pass++; console.log('✓ ' + label); }
  catch (e) { fail++; console.log('✗ ' + label + ' — ' + e.message); }
};
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => ok(String(a) === String(b), (m || '') + ' — متوقع ' + b + ' · طلع ' + a);

const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const forbid = (m) => { const e = new Error(m || 'ممنوع'); e.status = 403; throw e; };
const nf = (m) => { const e = new Error(m || 'غير موجود'); e.status = 404; throw e; };

const mkUser = (username, party, perms, role) => {
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,active,created_at) VALUES(?,?,?,'s','h',?,?,1,?)")
    .run(username, username, role || 'portal', party, JSON.stringify(perms || {}), D.now()).lastInsertRowid);
  return D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
};
const callApprove = async (u, id, action) => {
  const ctx = {
    req: {}, res: {}, url: new URL('http://t/api/approvals/team/' + id + '/' + action),
    p: ['approvals', 'team', String(id), action], method: 'POST', u,
    send: () => true, readBody: async () => ({}), bad, forbid, nf,
  };
  try { await AP.route(ctx); return null; } catch (e) { return e; }
};

(async () => {
  // ---------- UJ-ORG-17 ----------
  console.log('\n— UJ-ORG-17 صلاحية «يوافق على الشحنة» على مستوى الحساب —');
  const OWN = D.insert('parties', { name: 'مالك أ', type: 'مالك فرد', status: 'نشط', phone: '01000000201' }, 'test');
  const OWN2 = D.insert('parties', { name: 'مالك ب', type: 'مالك فرد', status: 'نشط', phone: '01000000202' }, 'test');
  const TRK = D.insert('trucks', { head_plate: 'A-111', owner1: OWN, type: 'تريلا', status: 'متاحة' }, 'test');
  const TRK2 = D.insert('trucks', { head_plate: 'B-222', owner1: OWN2, type: 'تريلا', status: 'متاحة' }, 'test');
  const TRKC = D.insert('trucks', { head_plate: 'DZ-999', type: 'تريلا', status: 'متاحة' }, 'test');   // عربية باسم ديزل

  const uOwner = mkUser('org-owner', OWN, {});
  const uReqOnly = mkUser('org-req', OWN, { member: true, request: true });
  const uApprove = mkUser('org-approve', OWN, { member: true, approve_shipment: true });
  const uOpsStaff = mkUser('org-ops', null, {}, 'operations');

  await t('UJ-ORG-17 صاحب الحساب بيعتمد شحنته', () => {
    const a = OA.approveAuthority(uOwner, OWN, TRK);
    ok(a.ok === true, 'صاحب الحساب: ' + JSON.stringify(a));
  });

  await t('UJ-ORG-17 عضو عنده «يطلب شحنة» بس مايعتمدش — الصلاحيتين منفصلين', () => {
    const a = OA.approveAuthority(uReqOnly, OWN, TRK);
    eq(a.ok, false, 'منع عضو الطلب');
    eq(a.code, 'not_designated', 'سبب المنع');
    ok(OT.can(uReqOnly, 'request') === true && OT.can(uReqOnly, 'approve_shipment') === false, 'طلب مفتوح واعتماد مقفول على نفس العضو');
  });

  await t('UJ-ORG-17 العضو اللي اتمنح «يوافق على الشحنة» بيعتمد', () => {
    const a = OA.approveAuthority(uApprove, OWN, TRK);
    ok(a.ok === true, 'عضو مفوَّض: ' + JSON.stringify(a));
    ok(OA.shipmentApproval(uApprove).allowed === true, 'الصلاحية على مستوى الحساب');
    ok(OA.shipmentApproval(uReqOnly).allowed === false, 'ومش من صلاحية الطلب');
  });

  await t('UJ-ORG-17 الاعتماد على عربيات الطرف نفسه بس (مش على مستوى العربية)', () => {
    const a = OA.approveAuthority(uOwner, OWN, TRK2);
    eq(a.ok, false, 'مالك أ مش بيعتمد عربية مالك ب');
    eq(a.code, 'not_yours', 'سبب الرفض');
    ok(OA.approveAuthority(uOwner, OWN, TRK).ok === true, 'وبيعتمد أي عربية على اسمه');
  });

  await t('UJ-ORG-17 عربية باسم ديزل: الاعتماد بيد ديزل، وممنوع على الطرف', () => {
    const a = OA.approveAuthority(uOwner, OWN, TRKC);
    eq(a.ok, false, 'الطرف مايعتمدش عربية الشركة');
    eq(a.code, 'company', 'سبب المنع');
    const s = OA.approveAuthority(uOpsStaff, OWN, TRKC);
    ok(s.ok === true && s.code === 'company' && s.by === 'diesel', 'ستاف ديزل بيعتمد عربية الشركة: ' + JSON.stringify(s));
  });

  // ---------- UJ-PROJ-03-3 ----------
  console.log('\n— UJ-PROJ-03-3 تفعيل حساب الموظف —');
  const member = mkUser('proj-member', OWN, { member: true, pending: true, owner: false, by: 'org-owner' }, 'portal');
  D.db.prepare('UPDATE users SET active=0 WHERE id=?').run(member.id);
  const admin = mkUser('proj-admin', null, {}, 'admin');

  await t('UJ-PROJ-03-3 الحساب الجديد بيظهر «بانتظار التفعيل» وممنوع يدخل', () => {
    const list = PT.teamPending().filter((x) => x.id === member.id);
    eq(list.length, 1, 'ظهور الحساب في قايمة الانتظار');
    eq(list[0].by, 'org-owner', 'مين اللي أضافه');
    const why = PT.loginBlockReason(D.db.prepare('SELECT * FROM users WHERE id=?').get(member.id));
    ok(/ينتظر موافقة الشركة/.test(String(why)), 'رسالة المنع: ' + why);
  });

  await t('UJ-PROJ-03-3 المفوَّض نفسه مايفعّلش حسابه — التفعيل للإدارة العليا', async () => {
    const err = await callApprove(uOwner, member.id, 'approve');
    ok(err && err.status === 403, 'المفوَّض اترفض: ' + (err && err.message));
    eq(D.db.prepare('SELECT active FROM users WHERE id=?').get(member.id).active, 0, 'الحساب لسه مقفول');
  });

  await t('UJ-PROJ-03-3 الإدارة العليا بتفعّل الحساب فيدخل الشغل', async () => {
    const err = await callApprove(admin, member.id, 'approve');
    ok(!err, 'الإدارة العليا عدّت: ' + (err && err.message));
    const after = D.db.prepare('SELECT * FROM users WHERE id=?').get(member.id);
    eq(after.active, 1, 'الحساب اتفعّل');
    eq(JSON.parse(after.perms).pending, false, 'خرج من قايمة الانتظار');
    eq(PT.teamPending().filter((x) => x.id === member.id).length, 0, 'مش في قايمة الانتظار');
    eq(PT.loginBlockReason(after), null, 'مفيش منع دخول');
    ok(D.db.prepare("SELECT 1 x FROM audit WHERE action='team_approve' AND code='proj-member'").get(), 'التفعيل مسجل في التدقيق');
  });

  await t('UJ-PROJ-03-3 الرفض بيسيب الحساب مقفول ومسجل', async () => {
    const m2 = mkUser('proj-member-2', OWN, { member: true, pending: true }, 'portal');
    D.db.prepare('UPDATE users SET active=0 WHERE id=?').run(m2.id);
    const err = await callApprove(admin, m2.id, 'reject');
    ok(!err, 'الرفض اتنفذ: ' + (err && err.message));
    const after = D.db.prepare('SELECT * FROM users WHERE id=?').get(m2.id);
    eq(after.active, 0, 'الحساب لسه مقفول');
    eq(JSON.parse(after.perms).rejected, true, 'مسجل مرفوض');
    ok(D.db.prepare("SELECT 1 x FROM audit WHERE action='team_reject' AND code='proj-member-2'").get(), 'الرفض مسجل في التدقيق');
  });

  // ---------- UJ-VR-07 ----------
  console.log('\n— UJ-VR-07 الفيش والسجل التجاري —');

  await t('UJ-VR-07 قايمة التحقق لكل نوع حساب من مصدر واحد', () => {
    eq(IV.requirements('client', 'فرد').join('|'), IV.NID, 'العميل الفرد: بطاقة الرقم القومي');
    ok(IV.requirements('client', 'شركة').includes(IV.CR) && IV.requirements('client', 'شركة').includes(IV.TAX), 'العميل الشركة: سجل تجاري وبطاقة ضريبية');
    ok(IV.requirements('driver', '').includes(IV.FISH), 'السواق: فيش جنائي مطلوب');
    ok(IV.requirements('agent', '').includes(IV.CR), 'الوكيل: سجل تجاري');
    ok(IV.requirements('supplier', 'خدمة').includes(IV.CR), 'مزود الخدمة: سجل تجاري');
  });

  await t('UJ-VR-07 الناقص بيبان بالاسم — الفيش والسجل التجاري مش «مرفوع/مش مرفوع»', () => {
    const s = IV.status('driver', '', [{ kind: 'بطاقة الرقم القومي', status: 'معتمد' }]);
    eq(s.ok, false, 'ناقص');
    eq(s.missing.join('|'), IV.FISH, 'الناقص: الفيش الجنائي');
    // ١ يناير ٢٠٢٧: قرار محمد ٣١ ديسمبر — ورق الشركة تلاتة (السجل + الضريبية + تحقيق الشخصية/الرقم القومي).
    const s2 = IV.status('client', 'شركة', [{ kind: 'سجل تجاري', status: 'معتمد' }]);
    eq(s2.missing.join('|'), [IV.TAX, IV.NID].join('|'), 'الشركة ناقصها البطاقة الضريبية وتحقيق الشخصية');
    ok(IV.status('client', 'شركة', [{ kind: 'السجل التجاري', status: 'معتمد' }, { kind: 'البطاقة الضريبية', status: 'مرفوع' }, { kind: 'بطاقة الرقم القومي', status: 'مرفوع' }]).ok === true, '«ال» التعريف ما بتفرقش في اسم المستند');
  });

  await t('UJ-VR-07 المستند المرفوض مايتحسبش مقبول', () => {
    const s = IV.status('client', 'فرد', [{ kind: 'بطاقة الرقم القومي', status: 'مرفوض' }]);
    eq(s.ok, false, 'المرفوض مش مقبول');
    eq(s.missing.length, 1, 'لسه ناقص');
  });

  await t('UJ-VR-07 البوابة مقفولة افتراضيًا وبتمنع التفعيل لما تتفتح', () => {
    const docs = [{ kind: 'بطاقة الرقم القومي', status: 'معتمد' }];
    eq(IV.enforce(), false, 'المفتاح مقفول افتراضيًا');
    eq(IV.gate('driver', '', docs).ok, false, 'الحالة بتتحسب من غير منع');
    D.setSetting('id_verify_enforce', true);
    let err = null;
    try { IV.gate('driver', '', docs); } catch (e) { err = e; }
    ok(err && err.code === 'ID_VERIFY_MISSING', 'المفتاح مفتوح: منع بالناقص');
    ok(err && /فيش جنائي/.test(err.message), 'الرسالة بتقول الناقص: ' + (err && err.message));
    D.setSetting('id_verify_enforce', false);
    eq(IV.gate('driver', '', docs).ok, false, 'وبعد إقفال المفتاح مفيش منع');
  });

  // ---------- UJ-GV-2 ----------
  console.log('\n— UJ-GV-2 حصص الشركاء —');
  const P1 = D.insert('partners', { name: 'شريك أول', status: 'نشط', kind: 'شريك حصص', agreement_no: 'AGR-1', share_pct: 0.6, join_date: '2026-01-01' }, 'test');
  const P2 = D.insert('partners', { name: 'شريك تاني', status: 'نشط', kind: 'شريك حصص', agreement_no: 'AGR-2', share_pct: 0.4, join_date: '2026-01-01' }, 'test');

  await t('UJ-GV-2 الحصة الحالية = الافتتاحية + حركة الحصص', () => {
    const m = P.shareMap();
    eq(m.get(P1).now, 0.6, 'حصة الشريك الأول');
    D.insert('partner_shares', { partner: P2, kind: 'نقل', pct: 0.1, from_partner: P1, date: '2026-02-01' }, 'test');
    const m2 = P.shareMap();
    eq(m2.get(P1).now, 0.5, 'بعد نقل ١٠٪');
    eq(m2.get(P2).now, 0.5, 'الشريك التاني زاد');
    eq(P.totalShares([...m2.values()]), 1, 'المجموع لسه ١٠٠٪');
  });

  await t('UJ-GV-2 مجموع الحصص أكبر من ١٠٠٪ بيوقف التوزيع', () => {
    D.insert('partners', { name: 'شريك تالت', status: 'نشط', kind: 'شريك حصص', agreement_no: 'AGR-3', share_pct: 0.3, join_date: '2026-01-01' }, 'test');
    let err = null;
    try { P.plan('2026-11', 'EGP'); } catch (x) { err = x; }
    ok(err && /١٠٠/.test(err.message), 'التوزيع اترفض: ' + (err && err.message));
    D.db.prepare("UPDATE partners SET share_pct=0.0 WHERE name='شريك تالت'").run();
  });

  // ---------- UJ-PTN-7 ----------
  console.log('\n— UJ-PTN-7 المستحقات والعمولة —');

  await t('UJ-PTN-7 المستحقات: معتمد غير مصروف + محسوب بانتظار الاعتماد + المصروف', () => {
    D.db.prepare("INSERT INTO partner_distributions(code,period,partner,cur,share_pct,net_profit,amount,commission,status,created_at) VALUES('PD-1','2026-11',?,'EGP',0.5,100000,50000,0,'معتمد',?)").run(P1, D.now());
    D.db.prepare("INSERT INTO partner_distributions(code,period,partner,cur,share_pct,net_profit,amount,commission,status,created_at) VALUES('PD-2','2026-12',?,'EGP',0.5,80000,40000,0,'محسوب',?)").run(P1, D.now());
    D.db.prepare("INSERT INTO partner_distributions(code,period,partner,cur,share_pct,net_profit,amount,commission,status,paid_at,created_at) VALUES('PD-3','2026-10',?,'EGP',0.5,60000,30000,0,'مدفوع',?,?)").run(P1, D.now(), D.now());
    const d = P.duesFor(P1, '2026-12', 'EGP');
    eq(d.due, 50000, 'المستحق (معتمد غير مصروف)');
    eq(d.pending, 40000, 'بانتظار الاعتماد');
    eq(d.paid, 30000, 'المدفوع');
  });

  await t('UJ-PTN-7 عمولة الشريك التجاري بتتحسب على هامش نقله', () => {
    const party = D.insert('parties', { name: 'شريك تجاري', type: 'مورد', status: 'نشط', phone: '01000000203' }, 'test');
    const p3 = D.insert('partners', { name: 'شريك تجاري', status: 'نشط', kind: 'شريك تجاري', agreement_no: 'AGR-4', share_pct: 0, commission_pct: 0.05, party, join_date: '2026-01-01' }, 'test');
    const offer = D.insert('offers', { client: party, from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-05', tons: 30 }, 'test');
    const opc = D.insert('operations', { offer, status: 'مقفلة مالياً', settled: 'نعم', start_date: '2026-12-05', delivery_date: '2026-12-08', c_rate: 100000, s_rate: 80000}, 'test');
    // صفوف التيست بتتستبعد من الكومبيوت — بنشيل العلم عشان النقلة تتحسب زي الحقيقية
    D.db.prepare('UPDATE operations SET is_test=0 WHERE code=?').run(opc);
    D.db.prepare('UPDATE offers SET is_test=0 WHERE code=?').run(offer);
    D.bump();
    const perf = P.performance(p3, '2026-12', 'EGP');
    eq(perf.margin, 20000, 'هامش نقلة الشريك');
    const plan = P.plan('2026-12', 'EGP');
    const row = (plan.rows || []).find((r) => String(r.partner) === String(p3));
    ok(!!row, 'الشريك التجاري ظاهر في خطة الشهر');
    eq(row.commission, 1000, 'عمولة ٥٪ على هامش ٢٠٠٠٠');
    D.insert('partner_distributions', { code: 'PD-C', period: '2026-12', partner: p3, cur: 'EGP', share_pct: 0, net_profit: 0, amount: 0, commission: 1000, status: 'معتمد' }, 'test');
    const d = P.duesFor(p3, '2026-12', 'EGP');
    eq(d.commission, 1000, 'عمولة الشهر');
  });

  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' — صلاحيات وشركاء: ' + pass + ' نجح · ' + fail + ' فشل');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
