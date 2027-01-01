'use strict';
// ============================================================================
// UJ-AGENT-12 · UJ-OWNER-14 · UJ-ORDER-20
//   طلب الشحنة من حساب الوكيل والمالك بنفس دورة العميل، وتمييز مصدره في العمليات.
//   الاختبار بينادي PT.route نفسه (in-process) زي test/portal-member-perms.test.js.
//   node test/uj-shipment-source.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujship');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
      drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try {
  const pp = require.resolve('../procsafe');
  require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } };
} catch (e) {}

const D = require('../db');
const PT = require('../portal');
const K = require('../compute');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

// طرف مالك + طرف وكيل (مورد له سجل وكيل)
const OW = D.insert('parties', { name: 'مالك شحن', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000801', is_test: 0 }, 'test');
const AGP = D.insert('parties', { name: 'وكيل شحن', type: 'مورد', status: 'نشط', approval: 'معتمد', phone: '01000000802', is_test: 0 }, 'test');
try { D.db.prepare('ALTER TABLE agents ADD COLUMN own_party TEXT'); } catch (e) {}
D.db.prepare("INSERT INTO agents(code,name,phone,status,track,own_party) VALUES(?,?,?,?,?,?)").run('AG-SHIP', 'وكيل شحن', '01000000802', 'نشط', 'عام', AGP);

const h = D.hashPw('Pw123456!');
const mk = (un, party, perms) => Number(D.db.prepare("INSERT INTO users(username,name,role,party,salt,hash,active,must_change,perms) VALUES(?,?,'portal',?,?,?,1,0,?)")
  .run(un, un, party, h.salt, h.hash, JSON.stringify(perms || {})).lastInsertRowid);
const uOwner = mk('ow-ship', OW, {});
const uAgent = mk('ag-ship', AGP, {});
const uAgentNoReq = mk('ag-ship-member', AGP, { member: true });
const uAgentReq = mk('ag-ship-member2', AGP, { member: true, request: true });

// ctx مقلّد للي السيرفر بيبعته لـ PT.route. prepare هنا شيم بسيط:
// النسخة الحقيقية جوه server.js (مش مصدَّرة)، وبتتحقق من الحقول — الشيم بيبني نفس العرض من نفس الحقول.
const call = async (uid, pp, method, body) => {
  let out = null, code = 200;
  const ctx = {
    req: { url: '/api/portal/' + pp.join('/'), headers: {} }, res: {}, p: ['portal', ...pp], method,
    u: D.db.prepare('SELECT * FROM users WHERE id=?').get(uid),
    send: (r, c, b) => { out = b; code = c; },
    readBody: async () => (body || {}),
    prepare: (e, b) => ({ out: b, after: null }),
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }),
  };
  try { await PT.route(ctx); } catch (e) { code = e.status || 500; out = { error: e.message, stack: (e.stack||'').split('\n').slice(0,6) }; }
  return { code, out };
};

const reqBody = () => ({ price_accepted: true,
  from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'حديد', tons: 25, trucks_needed: 1,
  unit: 'طن', weigh_tol: 0.003, unload_papers: 'لا', pay_terms: 'on_delivery', calc: 'بالوزن (طن)',
  trip_type: 'نقل محلي', truck_type: 'تريلا ستارة', ins_type: 'uninsured',
  // ٣١ ديسمبر ٢٠٢٦: القيمة المعلنة للبضاعة بقت إجبارية على كل طلب (portal.js:2767) — كانت ناقصة من الفيكستشر.
  cargo_value: 500000,
  from_lat: 30.04, from_lng: 31.23, to_lat: 31.2, to_lng: 29.95,
});

(async () => {
  // ---------- UJ-OWNER-14 ----------
  let ownerCode = null;
  await t('UJ-OWNER-14 المالك بيعمل طلب شحنة من حسابه', async () => {
    const r = await call(uOwner, ['requests'], 'POST', reqBody());
    ok(r.code === 200 && r.out && r.out.code, 'الطلب ما اتعملش: ' + JSON.stringify(r).slice(0, 300));
    ownerCode = r.out.code;
    const row = D.db.prepare('SELECT * FROM offers WHERE code=?').get(ownerCode);
    ok(row && row.client === OW, 'الطلب مش على طرف المالك');
    ok(['جديد', 'ناقص بيانات'].includes(row.status), 'حالة الطلب مش على مسار العروض العادي: ' + row.status);   // «ناقص بيانات» = نفس مسار العرض، ناقص حقول حقيقية (الـprepare الحقيقي في server.js هو اللي بيكمّلها)
  });

  await t('UJ-OWNER-14 الطلب بيظهر في «طلباتي» للمالك', async () => {
    const r = await call(uOwner, ['requests', ownerCode], 'GET', null);
    ok(r.code === 200 && r.out, 'فتح الطلب فشل: ' + JSON.stringify(r).slice(0, 300));
  });

  // ---------- UJ-AGENT-12 ----------
  let agentCode = null;
  await t('UJ-AGENT-12 الوكيل بيعمل طلب شحنة من حسابه', async () => {
    const r = await call(uAgent, ['requests'], 'POST', reqBody());
    ok(r.code === 200 && r.out && r.out.code, 'طلب الوكيل ما اتعملش: ' + JSON.stringify(r).slice(0, 300));
    agentCode = r.out.code;
    const row = D.db.prepare('SELECT * FROM offers WHERE code=?').get(agentCode);
    ok(row && row.client === AGP, 'الطلب مش على طرف الوكيل');
    ok(['جديد', 'ناقص بيانات'].includes(row.status), 'حالة طلب الوكيل مش على مسار العروض العادي: ' + row.status);
  });

  await t('UJ-AGENT-12 طلب الوكيل بيظهر في «طلباتي» بنفس دورة العميل', async () => {
    const r = await call(uAgent, ['requests', agentCode], 'GET', null);
    ok(r.code === 200 && r.out, 'فتح طلب الوكيل فشل: ' + JSON.stringify(r).slice(0, 300));
  });

  await t('UJ-AGENT-12 نفس المسار: طلب الوكيل عرض عادي (جديد) في نفس قايمة العروض اللي التسعير والاعتماد بيشتغلوا عليها', async () => {
    const c = K.computeAll();
    const f = c.R.offers.find((x) => x.code === agentCode);
    ok(f, 'الطلب مش في قايمة العروض الموحّدة');
    ok(['جديد', 'ناقص بيانات'].includes(f.status), 'الحالة مش على مسار العروض — يعني مسار تاني: ' + f.status);
  });

  // ---------- صلاحية الطلب (UJ-ORG-16 على مسار حقيقي) ----------
  await t('UJ-ORG-16 عضو فريق وكيل من غير منحة «يطلب شحنة» ممنوع (403)', async () => {
    const r = await call(uAgentNoReq, ['requests'], 'POST', reqBody());
    ok(r.code === 403, 'العضو عدّى من غير صلاحية: ' + JSON.stringify(r).slice(0, 200));
    ok(/صلاحية طلب نقل/.test(r.out.error || ''), 'رسالة الرفض مش واضحة: ' + r.out.error);
  });

  await t('UJ-ORG-16 عضو فريق وكيل بمنحة «يطلب شحنة» بيعدي', async () => {
    const r = await call(uAgentReq, ['requests'], 'POST', reqBody());
    ok(r.code === 200 && r.out.code, 'العضو المصرّح له اتمنع: ' + JSON.stringify(r).slice(0, 300));
  });

  // ---------- UJ-ORDER-20: المصدر في شاشة العمليات ----------
  await t('UJ-ORDER-20 مصدر الطلب مسجّل على العرض (وكيل / مالك) وبشروطه', async () => {
    const a = D.db.prepare('SELECT requester_role, requester_party, source FROM offers WHERE code=?').get(agentCode);
    ok(a.requester_role === 'agent', 'مصدر طلب الوكيل مش agent: ' + JSON.stringify(a));
    ok(/وكيل/.test(a.source || ''), 'مصدر الطلب مش مكتوب وكيل: ' + a.source);
    const o = D.db.prepare('SELECT requester_role, source FROM offers WHERE code=?').get(ownerCode);
    ok(o.requester_role === 'owner' && /مالك/.test(o.source || ''), 'مصدر طلب المالك مش owner: ' + JSON.stringify(o));
  });

  await t('UJ-ORDER-20 النقلة في شاشة العمليات بتورّث مصدر الطلب وشروطه', async () => {
    const TR = D.insert('trucks', { head_plate: 'س ح ن 2001', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, supplier: AGP, status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test');
    const DR = D.insert('drivers', { name: 'سواق شحن', phone: '01000000803', status: 'نشط', approval: 'معتمد', license_no: 'L-1', license_exp: '2030-01-01', national_id: '29001011234567', is_test: 0 }, 'test');
    // ٢٥ ديسمبر ١١:١٧م: شروط الطلب على الصف من مسار إداري (PUT /api/offers/:code ⇒ prepare)، مش من body العميل.
    const SRV = require('../server');
    const ADM = { id: 1, username: 'qa-adm', name: 'QA Admin', role: 'admin' };
    const _of = D.db.prepare('SELECT * FROM offers WHERE code=?').get(agentCode);
    const _pr = SRV.prepare('offers', { pay_terms: 'on_delivery', date: _of.date || require('../compute').todayISO() }, ADM, _of);
    D.update('offers', agentCode, _pr.out, 'qa-adm'); D.bump();
    const _pt = D.db.prepare('SELECT pay_terms FROM offers WHERE code=?').get(agentCode);
    ok(_pt && _pt.pay_terms === 'on_delivery', 'شروط السداد اتكتبت من المسار الإداري مش بإيد التيست: ' + JSON.stringify(_pt));
    const OP = D.insert('operations', { offer: agentCode, truck: TR, driver: DR, start_date: K.todayISO(), status: 'جاري التنفيذ' }, 'test');
    const c = K.computeAll();
    const o = c.R.operations.find((x) => x.code === OP);
    ok(o, 'النقلة مش موجودة');
    ok(o.requester_role === 'agent', 'دور مصدر الطلب مش agent: ' + o.requester_role);
    ok(o.requester_label === 'وكيل', 'اللابل مش وكيل: ' + o.requester_label);
    ok(o.requester_terms && o.requester_terms.pay_terms === 'on_delivery', 'شروط الطلب مش واصلة للنقلة: ' + JSON.stringify(o.requester_terms));
  });

  await t('UJ-ORDER-20 عرض العميل العادي لسه بيتقال عليه «عميل»', async () => {
    // نوع العميل بيتكتب من مسار التسجيل (test/party-client-class-path.test.js) — هنا بيانات تحضير بس.
    const CL = D.insert('parties', { name: 'عميل شحن', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000804', client_class: 'فرد', national_id: '29001011234550', is_test: 0 }, 'test');
    try { D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,review,created_at,created_by) VALUES('parties',?,?,?,?,?,?,?,?,?)").run((CL.code || CL), 'بطاقة الرقم القومي', 'id.pdf', 'application/pdf', 1, 'test/id.pdf', 'معتمد', '2026-12-20', 'ops'); } catch (e) { console.log('ATT_ERR', e.message); }
    const uCl = mk('cl-ship', CL, {});
    const r = await call(uCl, ['requests'], 'POST', reqBody());
    ok(r.code === 200 && r.out.code, 'طلب العميل ما اتعملش: ' + JSON.stringify(r).slice(0, 200));
    const c = K.computeAll();
    const f = c.R.offers.find((x) => x.code === r.out.code);
    ok(f && f.requester_label === 'عميل', 'لابل العميل غلط: ' + (f && f.requester_label));
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
