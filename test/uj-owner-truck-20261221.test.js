'use strict';
// ============================================================================
// UJ-OWNER-04 · UJ-OWNER-13-2 · UJ-OWNER-13-3 · UJ-OWNER-13-6 · UJ-OWNER-13-7
//   المالك يضيف عربيته · صور المقطورة · مين بيرفع · مين بيشوف · الربط والظهور في النقلة
//   node test/uj-owner-truck-20261221.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujowner');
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
const K = require('../compute');
const PT = require('../portal');
const TP = require('../truckphotos');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); pass++; console.log('✓ ' + label); } catch (e) { fail++; console.log('✗ ' + label + ' — ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const eq = (a, b, m) => ok(String(a) === String(b), (m || '') + ' — متوقع ' + b + ' · طلع ' + a);

const mkUser = (username, party, perms, role) => {
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,active,created_at) VALUES(?,?,?, 's','h',?,?,1,?)")
    .run(username, username, role || 'portal', party, JSON.stringify(perms || {}), D.now()).lastInsertRowid);
  return D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
};

// ---------- طرفين ملاك ومورد ----------
const OWN = D.insert('parties', { name: 'مالك العربية', type: 'مالك فرد', status: 'نشط', phone: '01000000101' }, 'test');
const OWN2 = D.insert('parties', { name: 'مالك تاني', type: 'مالك فرد', status: 'نشط', phone: '01000000102' }, 'test');
const SUP = D.insert('parties', { name: 'مورد الأسطول', type: 'مورد', status: 'نشط', phone: '01000000103' }, 'test');
const uOwner = mkUser('owner-a', OWN, {});
const uOwnerMember = mkUser('owner-a-member', OWN, { member: true });
const uOwnerMemberFleet = mkUser('owner-a-fleet', OWN, { member: true, fleet: true });
const uOther = mkUser('owner-b', OWN2, {});
const uStaff = mkUser('ops-staff', null, {}, 'operations');

const send = (res, status, body) => ({ status, body });
let last = null;
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const forbid = (m) => { const e = new Error(m || 'ممنوع'); e.status = 403; throw e; };
const nf = (m) => { const e = new Error(m || 'غير موجود'); e.status = 404; throw e; };

async function portalPost(p, body, u) {
  last = null;
  const ctx = {
    req: { headers: {}, socket: { remoteAddress: '10.0.0.9' } }, res: {},
    url: new URL('http://test.local/api/' + p.join('/')),
    p, method: 'POST', u, send,
    readBody: async () => body,
    bad, forbid, nf,
    prepare: (e, data) => ({ out: Object.assign({}, data), after: null }),
  };
  try { await PT.route(ctx); return last || { status: 0, body: null }; }
  catch (e) { return { status: e.status || 500, body: { error: e.message } }; }
}

const truckBody = () => ({
  head_plate: 'OWN-1234', type: 'تريلا ستارة', tons: 40, brand: 'مرسيدس', chassis: 'CH-99887766',
  license_owner_name: 'مالك العربية', trailer_plate: 'TRL-5566', trailer_type: 'تريلا ستارة',
  trailer_exp: '2027-06-30',
});

(async () => {
  // ================= UJ-OWNER-04 =================
  console.log('\n— UJ-OWNER-04 المالك يضيف عربية —');
  let truckCode = null;

  await t('UJ-OWNER-04 المالك بيضيف عربيته من حسابه والعربية بتتكتب على اسمه', async () => {
    const r = await portalPost(['portal', 'trucks'], truckBody(), uOwner);
    eq(r.status, 200, 'إضافة العربية: ' + JSON.stringify(r.body));
    ok(r.body && r.body.code, 'العربية اتعملت بكود');
    truckCode = r.body.code;
    const row = D.getRow('trucks', truckCode);
    eq(row.owner1, OWN, 'الملكية على المالك');
    ok(!row.supplier, 'مفيش مورد على عربية المالك');
    eq(row.head_plate, 'OWN-1234', 'اللوحة');
    eq(r.body.poa_state, 'مطابق', 'اسم الرخصة مطابق لاسم المالك — مفيش انتظار توكيل');
  });

  await t('UJ-OWNER-04 العربية بتستنى اعتماد ديزل ومش بتتاعتمد لوحدها', async () => {
    const row = D.getRow('trucks', truckCode);
    ok(row.approval !== 'معتمد', 'العربية مش معتمدة تلقائيًا — الحالة: ' + row.approval);
  });

  await t('UJ-OWNER-04 عضو فريق المالك من غير صلاحية الأسطول مايضيفش عربية', async () => {
    const r = await portalPost(['portal', 'trucks'], truckBody(), uOwnerMember);
    eq(r.status, 403, 'منع العضو');
    ok(/صلاحية/.test(r.body.error), 'رسالة الصلاحية: ' + r.body.error);
  });

  await t('UJ-OWNER-04 عضو فريق المالك بصلاحية الأسطول بيضيف عربية', async () => {
    const r = await portalPost(['portal', 'trucks'], Object.assign(truckBody(), { head_plate: 'OWN-2222', trailer_plate: '', trailer_type: '', chassis: 'CH-2' }), uOwnerMemberFleet);
    eq(r.status, 200, 'إضافة العضو: ' + JSON.stringify(r.body));
    const row = D.getRow('trucks', r.body.code);
    eq(row.owner1, OWN, 'العربية على المالك مش على العضو');
  });

  await t('UJ-OWNER-04 المورد لسه بيضيف باسمه (supplier) زي الأول', async () => {
    const uSup = mkUser('sup-a', SUP, {});
    const r = await portalPost(['portal', 'trucks'], Object.assign(truckBody(), { head_plate: 'SUP-1', trailer_plate: '', trailer_type: '', chassis: 'CH-3', license_owner_name: 'مورد الأسطول' }), uSup);
    eq(r.status, 200, 'إضافة المورد: ' + JSON.stringify(r.body));
    const row = D.getRow('trucks', r.body.code);
    eq(row.supplier, SUP, 'المورد على العربية');
    ok(!row.owner1, 'مفيش مالك على عربية المورد');
  });

  // ================= UJ-OWNER-13-2 =================
  console.log('\n— UJ-OWNER-13-2 صور المقطورة —');

  await t('UJ-OWNER-13-2 المقطورة سجل مستقل مربوط بالقاطرة', async () => {
    const tr = D.getRow('trucks', truckCode);
    ok(!!tr.trailer, 'العربية مربوطة بمقطورة');
    const trailer = D.db.prepare('SELECT * FROM trailers WHERE code=?').get(tr.trailer);
    ok(!!trailer, 'سجل المقطورة موجود لوحده');
    eq(trailer.plate, 'TRL-5566', 'لوحة المقطورة');
    eq(trailer.supplier, OWN, 'المقطورة على نفس المالك');
    eq(trailer.license_exp, '2027-06-30', 'انتهاء رخصة المقطورة');
  });

  await t('UJ-OWNER-13-2 صور المقطورة بتتسجل بنفس طقم زوايا العربية ومحسوبة لوحدها', async () => {
    const tr = D.getRow('trucks', truckCode);
    const subj = Object.keys(TP.SUBJECTS);
    ok(subj.includes('trailers'), 'المقطورة وحدة تصوير مسجلة');
    const g0 = TP.gaps(tr.trailer, 'trailers');
    eq(g0.required || g0.missing.length, TP.REQUIRED.length, 'الزوايا المطلوبة');
    for (const a of TP.REQUIRED) TP.add({ truck: tr.trailer, subject: 'trailers', angle: a, attachment_id: null, by: 'owner-a' });
    const g1 = TP.gaps(tr.trailer, 'trailers');
    ok(g1.complete === true && g1.percent === 100, 'المقطورة بقت مكتملة: ' + JSON.stringify(g1.missing));
    const gTruck = TP.gaps(truckCode, 'trucks');
    ok(gTruck.complete === false, 'صور المقطورة ما اتحسبتش على العربية');
  });

  // ================= UJ-OWNER-13-3 =================
  console.log('\n— UJ-OWNER-13-3 مين بيرفع الصور —');

  await t('UJ-OWNER-13-3 صاحب العربية وستاف ديزل بس اللي بيرفعوا', async () => {
    ok(TP.canUpload(uOwner, 'trucks', truckCode) === true, 'المالك بيرفع');
    ok(TP.canUpload(uOwnerMemberFleet, 'trucks', truckCode) === true, 'عضو بصلاحية الأسطول بيرفع');
    ok(TP.canUpload(uOwnerMember, 'trucks', truckCode) === false, 'عضو من غير صلاحية الأسطول مايرفعش');
    ok(TP.canUpload(uStaff, 'trucks', truckCode) === true, 'ستاف ديزل بيرفع');
    ok(TP.canUpload(uOther, 'trucks', truckCode) === false, 'مالك تاني مايرفعش على عربية غيره');
  });

  await t('UJ-OWNER-13-3 مسار الرفع بيرفض غير صاحب الوحدة بـ403', async () => {
    const ctx = (u) => ({ req: {}, res: {}, url: new URL('http://t/api/truck-photos'), p: ['truck-photos'], method: 'POST', u, send, readBody: async () => ({ truck: truckCode, subject: 'trucks', angle: 'front' }), bad, forbid, nf });
    let err = null;
    try { await TP.route(ctx(uOther)); } catch (e) { err = e; }
    ok(err && err.status === 403, 'غير صاحب الوحدة اترفض: ' + (err && err.message));
    const r = await TP.route(ctx(uOwner));
    ok(r === true, 'صاحب الوحدة عدّى');
  });

  // ================= UJ-OWNER-13-6 =================
  console.log('\n— UJ-OWNER-13-6 مين بيشوف الصور —');

  await t('UJ-OWNER-13-6 الصور بتتشاف لصاحب الوحدة وستاف ديزل بس', async () => {
    ok(TP.canSee(uOwner, 'trucks', truckCode) === true, 'المالك بيشوف');
    ok(TP.canSee(uStaff, 'trucks', truckCode) === true, 'ستاف ديزل بيشوف');
    ok(TP.canSee(uOther, 'trucks', truckCode) === false, 'مالك تاني مايشوفش');
  });

  await t('UJ-OWNER-13-6 قراءة صور وحدة غيرك بترجع 403 ولوحة الستاف للستاف بس', async () => {
    const ctx = (u, p) => ({ req: {}, res: {}, url: new URL('http://t/api/truck-photos'), p, method: 'GET', u, send, readBody: async () => ({}), bad, forbid, nf });
    let err = null;
    try { await TP.route(ctx(uOther, ['truck-photos', truckCode])); } catch (e) { err = e; }
    ok(err && err.status === 403, 'قراءة صور عربية غيرك مرفوضة');
    err = null;
    try { await TP.route(ctx(uOwner, ['truck-photos'])); } catch (e) { err = e; }
    ok(err && err.status === 403, 'لوحة كل الوحدات للستاف بس');
  });

  // ================= UJ-OWNER-13-7 =================
  console.log('\n— UJ-OWNER-13-7 الربط بملف العربية والظهور في النقلة —');

  await t('UJ-OWNER-13-7 المقطورة بتظهر في ملف العربية باللوحة', async () => {
    const c = K.computeAll();
    const tr = c.maps.trk.get(String(truckCode));
    ok(!!tr, 'العربية في الكومبيوت');
    eq(tr.trailer_plate, 'TRL-5566', 'لوحة المقطورة على ملف العربية');
    eq(tr.trailer, D.getRow('trucks', truckCode).trailer, 'كود المقطورة مربوط');
  });

  await t('UJ-OWNER-13-7 النقلة بتقرا المقطورة من ملف العربية (لوحة ونوع ورخصة)', async () => {
    const tr = D.getRow('trucks', truckCode);
    const trailer = D.db.prepare('SELECT * FROM trailers WHERE code=?').get(tr.trailer);
    const c = K.computeAll();
    const inShipment = (() => {
      // نفس اللي بيقراه عرض النقلة في البوابة: ملف العربية + سجل المقطورة
      const t = c.maps.trk.get(String(truckCode)) || {};
      const tl = t.trailer ? c.maps.trl.get(String(t.trailer)) : null;
      return tl ? { code: tl.code, plate: tl.plate, type: tl.type, license_exp: tl.license_exp } : null;
    })();
    ok(!!inShipment, 'النقلة بتلاقي سجل المقطورة');
    eq(inShipment.plate, trailer.plate, 'لوحة المقطورة في النقلة');
    eq(inShipment.license_exp, '2027-06-30', 'رخصة المقطورة في النقلة');
  });

  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' — عربيات المالك: ' + pass + ' نجح · ' + fail + ' فشل');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
