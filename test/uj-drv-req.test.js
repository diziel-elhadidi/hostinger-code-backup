'use strict';
// ============================================================================
// UJ-DRV-7 · UJ-DRV-3 · UJ-DRV-8 — طلب السواق يركب عربية
//   node test/uj-drv-req.test.js
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujdrvreq');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const R = require('../drvreq');
const AA = require('../appapi');
AA.ensureTables();

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });

const DR = 'DR-R1', DR2 = 'DR-R2';
D.db.prepare("INSERT INTO drivers(code,name,phone,status,license_no,license_exp) VALUES(?,?,?,?,?,?)").run(DR, 'سواق طالب', '01000000601', 'نشط', 'L1', '2030-01-01');
D.db.prepare("INSERT INTO drivers(code,name,phone,status,license_no,license_exp) VALUES(?,?,?,?,?,?)").run(DR2, 'سواق تاني', '01000000602', 'نشط', 'L2', '2030-01-01');
const OWN = D.insert('parties', { name: 'مالك عربيات', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000603', is_test: 0 }, 'test');
const OWN2 = D.insert('parties', { name: 'مالك تاني', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', phone: '01000000604', is_test: 0 }, 'test');
const TR = D.insert('trucks', { head_plate: 'س ط ق 9001', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد', owner1: OWN, is_test: 0 }, 'test');

(async () => {
  await t('UJ-DRV-7 إنشاء طلب: بيبدأ «منتظر رد» بمدة صلاحية ٧٢ ساعة', () => {
    const r = R.create({ driver: DR, party: OWN, truck: TR, by: DR, bad });
    ok(r.ok && r.id, 'الطلب ماتعملش');
    ok(r.hours === 72, 'المدة: ' + r.hours);
    const row = D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(r.id);
    ok(R.stateOf(row) === 'pending', 'الحالة: ' + R.stateOf(row));
    const gap = (Date.parse(row.expires_at) - Date.parse(row.created_at)) / 3600000;
    ok(Math.round(gap) === 72, 'الفارق بالساعات: ' + gap);
  });

  await t('UJ-DRV-7 طلب فاتت مدته بيبقى «منتهي» من غير ما حد يلمسه', () => {
    const past = new Date(Date.now() - 3600000).toISOString();
    const id = Number(D.db.prepare("INSERT INTO driver_truck_requests(driver,party,truck,status,hours,created_at,expires_at) VALUES(?,?,?,'pending',1,?,?)")
      .run(DR2, OWN, TR, new Date(Date.now() - 7200000).toISOString(), past).lastInsertRowid);
    const row = D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(id);
    ok(R.stateOf(row) === 'expired', 'الحالة: ' + R.stateOf(row));
    ok(R.view(row).status_label === 'منتهي', 'التسمية: ' + R.view(row).status_label);
  });

  await t('UJ-DRV-7 المسح بيحوّل المنتهي في الداتا نفسها', () => {
    const s = R.sweep();
    ok(s.expired >= 1, 'المسح ما لقاش ولا طلب: ' + JSON.stringify(s));
    const left = D.db.prepare("SELECT COUNT(*) c FROM driver_truck_requests WHERE status='pending' AND expires_at<=?").get(new Date().toISOString()).c;
    ok(left === 0, 'فيه منتظر فات: ' + left);
  });

  await t('UJ-DRV-7 مدة مخصصة وحدودها (١ ساعة → ٣٠ يوم)', () => {
    const a = R.create({ driver: DR, party: OWN, hours: 5, by: DR, bad });
    ok(a.hours === 5, 'المدة: ' + a.hours);
    const b = R.create({ driver: DR, party: OWN, hours: 99999, by: DR, bad });
    ok(b.hours === 720, 'الحد الأقصى: ' + b.hours);
  });

  await t('UJ-DRV-7 سواق مش نشط ميتعملوش طلب', () => {
    D.db.prepare("UPDATE drivers SET status='موقوف' WHERE code=?").run(DR2);
    let err = null; try { R.create({ driver: DR2, party: OWN, by: DR2, bad }); } catch (e) { err = e; }
    D.db.prepare("UPDATE drivers SET status='نشط' WHERE code=?").run(DR2);
    ok(err && /مش نشط/.test(err.message), 'الخطأ: ' + (err && err.message));
  });

  await t('UJ-DRV-3 المالك بيشوف الطلبات اللي عليه بعربية من عربياته', () => {
    const inb = R.inbox(OWN);
    ok(inb.pending >= 1, 'مفيش طلبات منتظرة: ' + JSON.stringify(inb.pending));
    const first = inb.rows.find((x) => x.status === 'pending' && x.truck === TR);
    ok(first && first.driver_name === 'سواق طالب', 'اسم السواق: ' + JSON.stringify(first && first.driver_name));
    ok(first.plate === 'س ط ق 9001', 'العربية: ' + first.plate);
    ok(first.driver_license_ok === true, 'حالة الرخصة مش ظاهرة');
    ok(typeof first.minutes_left === 'number' && first.minutes_left > 0, 'الوقت المتبقي: ' + first.minutes_left);
  });

  await t('UJ-DRV-3 مالك تاني مش بيشوف طلبات مش عليه', () => {
    const inb = R.inbox(OWN2);
    ok(inb.rows.length === 0, 'شايف ' + inb.rows.length + ' طلب مش بتاعه');
  });

  await t('UJ-DRV-3 اللي مش صاحب الطلب ميقدرش يقرر', () => {
    const r = R.create({ driver: DR, party: OWN, truck: TR, by: DR, bad });
    let err = null; try { R.decide({ id: r.id, action: 'accept', by: OWN2, bad, nf }); } catch (e) { err = e; }
    ok(err && /مش عليك/.test(err.message), 'الخطأ: ' + (err && err.message));
  });

  await t('UJ-DRV-3 المالك بيقبل الطلب → «مقبول» وباسمه', () => {
    const r = R.create({ driver: DR, party: OWN, truck: TR, by: DR, bad });
    const d = R.decide({ id: r.id, action: 'accept', by: OWN, bad, nf });
    ok(d.status === 'accepted', 'الحالة: ' + d.status);
    const row = D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(r.id);
    ok(row.decided_by === OWN && !!row.decided_at, 'القرار مش مسجّل: ' + JSON.stringify({ by: row.decided_by, at: row.decided_at }));
  });

  await t('UJ-DRV-3 قرار على طلب مش منتظر بيترفض', () => {
    const r = R.create({ driver: DR, party: OWN, by: DR, bad });
    R.decide({ id: r.id, action: 'reject', by: OWN, bad, nf });
    let err = null; try { R.decide({ id: r.id, action: 'accept', by: OWN, bad, nf }); } catch (e) { err = e; }
    ok(err && /مش منتظر/.test(err.message), 'الخطأ: ' + (err && err.message));
  });

  await t('UJ-DRV-8 السواق بيلغي طلبه المنتظر', () => {
    const r = R.create({ driver: DR, party: OWN, by: DR, bad });
    const c = R.cancel({ id: r.id, by: DR, bad, nf });
    ok(c.status === 'cancelled', 'الحالة: ' + c.status);
  });

  await t('UJ-DRV-8 سواق تاني ميقدرش يلغي طلب مش بتاعه', () => {
    const r = R.create({ driver: DR, party: OWN, by: DR, bad });
    let err = null; try { R.cancel({ id: r.id, by: DR2, bad, nf }); } catch (e) { err = e; }
    ok(err && /مش طلبك/.test(err.message), 'الخطأ: ' + (err && err.message));
  });

  await t('UJ-DRV-8 فك الربط بعد القبول بينهي الربط الحقيقي في driver_links', () => {
    const L = require('../linking');
    const r = R.create({ driver: DR, party: OWN, truck: TR, by: DR, bad });
    R.decide({ id: r.id, action: 'accept', by: OWN, bad, nf });
    // الربط الفعلي اللي بيتعمل عند القبول
    const linkId = Number(D.db.prepare("INSERT INTO driver_links(driver,truck,party,status,requested_by,requested_at,decided_by,decided_at) VALUES(?,?,?,'active',?,?,?,?)")
      .run(DR, TR, OWN, OWN, new Date().toISOString(), OWN, new Date().toISOString()).lastInsertRowid);
    const u = R.unlink({ id: r.id, by: OWN, reason: 'السواق ساب الشغل', bad, nf });
    ok(u.ok && u.freed === true, 'الفك: ' + JSON.stringify(u));
    const ln = D.db.prepare('SELECT * FROM driver_links WHERE id=?').get(linkId);
    ok(ln.status === 'ended', 'الربط لسه: ' + ln.status);
    ok(/ساب الشغل/.test(ln.end_reason || ''), 'سبب الإنهاء: ' + ln.end_reason);
    const row = D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(r.id);
    ok(row.status === 'cancelled' && /ساب الشغل/.test(row.reason || ''), 'السبب مش مسجّل: ' + row.reason);
  });

  await t('UJ-DRV-8 فك ربط على طلب مش مقبول بيترفض', () => {
    const r = R.create({ driver: DR, party: OWN, by: DR, bad });
    let err = null; try { R.unlink({ id: r.id, by: OWN, bad, nf }); } catch (e) { err = e; }
    ok(err && /مفيش ربط/.test(err.message), 'الخطأ: ' + (err && err.message));
  });

  await t('UJ-DRV-8 الإلغاء على طلب مقبول بيقول استخدم فك الربط', () => {
    const r = R.create({ driver: DR, party: OWN, by: DR, bad });
    R.decide({ id: r.id, action: 'accept', by: OWN, bad, nf });
    let err = null; try { R.cancel({ id: r.id, by: DR, bad, nf }); } catch (e) { err = e; }
    ok(err && /فك الربط/.test(err.message), 'الخطأ: ' + (err && err.message));
  });

  await t('UJ-DRV-7/3/8 الراوت بيرد على الملخص والصندوق', async () => {
    const mk = (p, qs, role, code) => {
      const u = new URL('http://x/api/driver-req' + (qs || ''));
      let out = null, code2 = 200;
      const ctx = { req: { url: u.pathname + u.search, headers: {} }, res: {}, url: u, p, method: 'GET', u: { id: 1, username: code || 'qa', role, driver_code: code, party_code: code },
        send: (r, c, b) => { out = b; code2 = c; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m || 'nf'), { status: 404 }) };
      return { ctx, get: () => ({ code: code2, out }) };
    };
    const a = mk(['driver-req']); await AA.route(a.ctx);
    ok(a.get().code === 200 && typeof a.get().out.total === 'number', 'الملخص: ' + JSON.stringify(a.get().out).slice(0, 120));
    const b = mk(['driver-req', 'inbox'], '?party=' + OWN, 'admin', OWN); await AA.route(b.ctx);
    ok(b.get().code === 200 && Array.isArray(b.get().out.rows), 'الصندوق: ' + b.get().code);
  });

  // ---------- UJ-DRV-2: السواق يطلب يركب عربية من حسابه ----------
  const routeCtx = (p, method, u, body, qs) => {
    const uu = new URL('http://x/api/' + p.join('/') + (qs || ''));
    let out = null, code = 200;
    const ctx = {
      req: { url: uu.pathname + uu.search, headers: {} }, res: {}, url: uu, p, method, u,
      send: (r, c, b) => { out = b; code = c; }, readBody: async () => (body || {}), bad,
      forbid: (m) => Object.assign(new Error(m || 'forbidden'), { status: 403 }), nf,
    };
    return { ctx, get: () => ({ code, out }) };
  };

  await t('UJ-DRV-2 السواق بيعمل طلبه من حسابه ويشوفه في «طلباتي»', async () => {
    const drvUser = { id: 21, username: 'drv-user', role: 'driver', driver_code: DR };
    const a = routeCtx(['driver-req'], 'POST', drvUser, { party: OWN, truck: TR, hours: 24 });
    await AA.route(a.ctx);
    const A = a.get();
    ok(A.code === 200 && A.out && A.out.ok && A.out.id, 'الطلب ماتعملش من حساب السواق: ' + A.code + ' ' + JSON.stringify(A.out));
    const row = D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(A.out.id);
    ok(row.driver === DR, 'الطلب اتسجل باسم حد تاني: ' + row.driver);
    ok(+row.hours === 24, 'المدة اللي طلبها السواق مش محفوظة: ' + row.hours);
    const b = routeCtx(['driver-req', 'mine'], 'GET', drvUser);
    await AA.route(b.ctx);
    const B = b.get();
    ok(B.code === 200 && B.out && Array.isArray(B.out.rows), '«طلباتي» مش راجعة: ' + B.code);
    ok(B.out.rows.some((x) => x.id === A.out.id), 'طلبه مش ظاهر في «طلباتي»');
    ok(B.out.rows.every((x) => x.driver === DR), '«طلباتي» فيها طلبات سواق تاني');
  });

  // ---------- UJ-DRV-1: طلب السواق للربط بعربية بيوصل للمالك/التشغيل للموافقة ----------
  await t('UJ-DRV-1 طلب الربط اللي السواق عمله بيوصل صندوق المالك للموافقة', async () => {
    const drvUser = { id: 23, username: 'drv-user-3', role: 'driver', driver_code: DR };
    const mk1 = routeCtx(['driver-req'], 'POST', drvUser, { party: OWN, truck: TR, hours: 48 });
    await AA.route(mk1.ctx);
    const A = mk1.get();
    ok(A.code === 200 && A.out && A.out.id, 'الطلب ماتعملش: ' + A.code + ' ' + JSON.stringify(A.out));
    const box = routeCtx(['driver-req', 'inbox'], 'GET', null, null, '?party=' + OWN);
    // الصندوق بيتقرا بحساب المالك نفسه
    const ownerUser = { id: 24, username: 'own-user', role: 'portal', party: OWN, party_code: OWN };
    const box2 = routeCtx(['driver-req', 'inbox'], 'GET', ownerUser, null, '?party=' + OWN);
    await AA.route(box2.ctx);
    const B = box2.get();
    ok(B.code === 200 && Array.isArray(B.out.rows), 'صندوق المالك مش راجع: ' + B.code + ' ' + JSON.stringify(B.out).slice(0, 160));
    const row = (B.out.rows || []).find((x) => x.id === A.out.id);
    ok(!!row, 'طلب الربط مش واصل صندوق المالك');
    ok(row && String(row.status || '') === 'pending', 'الطلب واصل بحالة مش منتظرة: ' + (row && row.status));
    ok(row && String(row.truck || '') === String(TR), 'الطلب مش حامل العربية المطلوبة: ' + (row && row.truck));
  });

  await t('UJ-DRV-2 السواق مش بيشوف صندوق طلبات حد تاني', async () => {
    const drvUser = { id: 22, username: 'drv-user-2', role: 'driver', driver_code: DR2 };
    let err = null;
    try { await AA.route(routeCtx(['driver-req', 'inbox'], 'GET', drvUser, null, '?party=' + OWN).ctx); } catch (e) { err = e; }
    ok(err && err.status === 403, 'السواق فتح صندوق مالك تاني: ' + (err && (err.status + ' ' + err.message)));
    const mine = routeCtx(['driver-req', 'mine'], 'GET', drvUser);
    await AA.route(mine.ctx);
    const M = mine.get();
    ok(M.code === 200 && (M.out.rows || []).every((x) => x.driver === DR2), '«طلباتي» رجّعت طلبات مش بتاعته');
  });

  // ===== UJ-DRV-2 (٢٨ ديسمبر ٢٠٢٦ — أمر main): «رخصته وبياناته في الطلب» =====
  //   الطلب لازم يحمل رخصة السواق وبياناته (رقم · درجة · انتهاء · حالة · قومي)، مش بوليان «الرخصة سارية».
  await t('UJ-DRV-2 الطلب بيحمل رخصة السواق وبياناته', () => {
    const r = R.create({ driver: DR, party: OWN, truck: TR, by: DR, bad });
    const row = D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(r.id);
    const v = R.view(row);
    ok(v.driver_name === 'سواق طالب', 'اسم السواق: ' + v.driver_name);
    ok(v.driver_phone === '01000000601', 'تليفون السواق: ' + v.driver_phone);
    ok(v.driver_license_no === 'L1', 'رقم الرخصة: ' + v.driver_license_no);
    ok(v.driver_license_exp === '2030-01-01', 'انتهاء الرخصة: ' + v.driver_license_exp);
    ok(v.driver_license_status === 'ساري', 'حالة الرخصة: ' + v.driver_license_status);
    ok(v.driver_license_ok === true, 'الرخصة سارية (البوليان زي ما هو)');
  });

  await t('UJ-DRV-2 سواق من غير رخصة: الطلب بيقول «غير مسجل» مش بيسكت', () => {
    D.db.prepare("INSERT INTO drivers(code,name,phone,status) VALUES(?,?,?,?)").run('DR-NOL', 'سواق بلا رخصة', '01000000609', 'نشط');
    const id = Number(D.db.prepare("INSERT INTO driver_truck_requests(driver,party,truck,status,hours,created_at,expires_at) VALUES(?,?,1,'pending',72,?,?)")
      .run('DR-NOL', OWN, new Date().toISOString(), new Date(Date.now() + 72 * 3600000).toISOString()).lastInsertRowid);
    const row = D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(id);
    const v = R.view(row);
    ok(v.driver_license_status === 'غير مسجل', 'الحالة: ' + v.driver_license_status);
    ok(v.driver_license_ok === false && v.driver_license_no === null, 'ومفيش رقم رخصة متخيّل: ' + JSON.stringify([v.driver_license_ok, v.driver_license_no]));
  });

  await t('UJ-DRV-2 رخصة منتهية: الطلب بيقول «منتهي» وبياناتها ظاهرة', () => {
    D.db.prepare("INSERT INTO drivers(code,name,phone,status,license_no,license_exp) VALUES(?,?,?,?,?,?)").run('DR-EXP', 'سواق رخصته منتهية', '01000000610', 'نشط', 'L9', '2020-01-01');
    const id = Number(D.db.prepare("INSERT INTO driver_truck_requests(driver,party,truck,status,hours,created_at,expires_at) VALUES(?,?,1,'pending',72,?,?)")
      .run('DR-EXP', OWN, new Date().toISOString(), new Date(Date.now() + 72 * 3600000).toISOString()).lastInsertRowid);
    const v = R.view(D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(id));
    ok(v.driver_license_status === 'منتهي' && v.driver_license_ok === false, 'الحالة: ' + v.driver_license_status);
    ok(v.driver_license_no === 'L9' && v.driver_license_exp === '2020-01-01', 'البيانات ظاهرة حتى لو منتهية: ' + JSON.stringify([v.driver_license_no, v.driver_license_exp]));
  });

  console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
  process.exit(fail ? 1 : 0);
})();
