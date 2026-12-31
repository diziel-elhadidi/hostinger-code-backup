'use strict';
// test/perms17-truckmaint-session.test.js — PERMS-17 (دفعة ٣٠ ديسمبر ٢٠٢٦)
// البنود: UJ-MT-01 · UJ-MT-02 · UJ-MT-04 (صيانة العربية) + الثغرة اللي لقيتها في نفس الملف.
// العيب اللي اتصلح:
//   ١) GET /api/truck-maint/<truck> و GET /api/truck-maint كانوا بيقرروا من غير أي تسجيل دخول — باب مفتوح.
//   ٢) POST /api/truck-maint كان للتشغيل والإدارة والحسابات بس، وصاحب العربية (الدور في الشيت: مالك) مش داخل.
// الإصلاح: حارس جلسة أول، وبعده حارس صريح: ستاف (admin/executive/operations/accountant) أو صاحب العربية على عربيته هو.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const mem = new DatabaseSync(':memory:');
mem.exec('CREATE TABLE IF NOT EXISTS operations (id INTEGER PRIMARY KEY, truck TEXT, odo_end REAL, delivery_date TEXT, start_date TEXT, created_at TEXT)');
const stub = (mod, exports) => { const p = require.resolve(path.join(__dirname, '..', mod)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };

stub('db', { db: mem, getSettings: () => ({}), bump: () => {}, now: () => new Date().toISOString() });
// الملكية من مصدر واحد (linking.ownerTruckSet) — OW-1 صاحب TR-1، وOW-2 عنده TR-2، وDR-9 سواق مش صاحب عربية
stub('linking', { ownerTruckSet: (p) => new Set(String(p) === 'OW-1' ? ['TR-1'] : String(p) === 'OW-2' ? ['TR-2'] : []) });

const TM = require('../truckmaint');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const err403 = (m) => { const e = new Error(m); e.status = 403; return e; };
const err400 = (m) => { const e = new Error(m); e.status = 400; return e; };
let SENT = null;
const ctxOf = (p, method, u, body) => ({
  p, method, u, res: {}, send: (res, code, b) => { SENT = { code, b }; return true; },
  readBody: async () => (body || {}), forbid: err403, bad: err400, nf: err403,
});
const call = async (ctx) => { SENT = null; let err = null; try { await TM.route(ctx); } catch (e) { err = e; } return { err, sent: SENT }; };

const STAFF = { id: 1, username: 'op1', role: 'operations' };
const OWNER1 = { id: 2, username: 'ow1', role: 'portal', party: 'OW-1' };
const OWNER2 = { id: 3, username: 'ow2', role: 'portal', party: 'OW-2' };
const DRIVER = { id: 4, username: 'dr9', role: 'driver', party: 'DR-9' };

(async () => {
  console.log('— ١) حارس الجلسة (كان مفتوح) —');
  {
    const r = await call(ctxOf(['truck-maint', 'TR-1'], 'GET', null));
    ok(!!r.err && r.err.status === 403, 'بدون تسجيل دخول: GET /truck-maint/TR-1 → 403', r.err && r.err.message);
    ok(r.sent === null, 'مافيش رد ٢٠٠ اتبعت');
    const r2 = await call(ctxOf(['truck-maint'], 'GET', null));
    ok(!!r2.err && r2.err.status === 403, 'بدون تسجيل دخول: GET /truck-maint (قايمة المستحق) → 403');
  }

  console.log('— ٢) صاحب العربية على عربيته —');
  {
    const r = await call(ctxOf(['truck-maint', 'TR-1'], 'GET', OWNER1));
    ok(!r.err && r.sent && r.sent.code === 200, 'OW-1 على TR-1 → 200', r.err && r.err.message);
    const r2 = await call(ctxOf(['truck-maint', 'TR-2'], 'GET', OWNER1));
    ok(!!r2.err && r2.err.status === 403, 'OW-1 على TR-2 (مش عربيته) → 403');
  }

  console.log('— ٣) الستاف زي ما هو —');
  {
    const r = await call(ctxOf(['truck-maint', 'TR-1'], 'GET', STAFF));
    ok(!r.err && r.sent && r.sent.code === 200, 'operations على TR-1 → 200');
    const r2 = await call(ctxOf(['truck-maint'], 'GET', STAFF));
    ok(!r2.err && r2.sent && r2.sent.code === 200, 'operations على قايمة المستحق → 200');
  }

  console.log('— ٤) السواق مش صاحب عربية —');
  {
    const r = await call(ctxOf(['truck-maint', 'TR-1'], 'GET', DRIVER));
    ok(!!r.err && r.err.status === 403, 'سواق على TR-1 → 403');
    const r2 = await call(ctxOf(['truck-maint'], 'GET', DRIVER));
    ok(!!r2.err && r2.err.status === 403, 'سواق على قايمة المستحق → 403');
  }

  console.log('— ٥) التسجيل (POST) —');
  {
    const r = await call(ctxOf(['truck-maint'], 'POST', OWNER1, { truck: 'TR-1', kind: 'زيت وفلاتر', at_km: 120000 }));
    ok(!r.err && r.sent && r.sent.code === 200, 'OW-1 يسجّل صيانة على TR-1 → 200', r.err && r.err.message);
    const n = mem.prepare('SELECT COUNT(*) c FROM truck_maint').get().c;
    ok(n === 1, 'الصف اتكتب فعلًا في truck_maint', n);
    const r2 = await call(ctxOf(['truck-maint'], 'POST', OWNER1, { truck: 'TR-2', kind: 'فرامل', at_km: 120000 }));
    ok(!!r2.err && r2.err.status === 403, 'OW-1 يسجّل على TR-2 (مش عربيته) → 403');
    const r3 = await call(ctxOf(['truck-maint'], 'POST', OWNER2, { truck: 'TR-2', kind: 'فرامل', at_km: 90000 }));
    ok(!r3.err && r3.sent && r3.sent.code === 200, 'OW-2 يسجّل على TR-2 (عربيته) → 200');
    const r4 = await call(ctxOf(['truck-maint'], 'POST', STAFF, { truck: 'TR-9', kind: 'صيانة دورية', at_km: 5000 }));
    ok(!r4.err && r4.sent && r4.sent.code === 200, 'operations يسجّل على أي عربية → 200');
    const r5 = await call(ctxOf(['truck-maint'], 'POST', DRIVER, { truck: 'TR-1', kind: 'فرامل', at_km: 1 }));
    ok(!!r5.err && r5.err.status === 403, 'سواق يسجّل صيانة → 403');
  }

  console.log('— ٦) مسار تاني على نفس الراوتر —');
  {
    const r = await call(ctxOf(['truck-money', 'OP-1'], 'GET', OWNER1));
    ok(!r.err && r.sent === null, 'مسار مش بتاع truck-maint بيرجع false بدون رد');
  }

  console.log('PERMS17-TRUCKMAINT pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
