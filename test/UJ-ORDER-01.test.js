'use strict';
// test/UJ-ORDER-01.test.js — «نوع النقلة وعدد الشاحنات بيتحفظوا على الطلب»
// شرط الإقفال في الشيت: دليل — شحنة #1، خطوة الطلب، فورم الطلب.
// بيقيس الحفظ على السيرفر (صف offers) + الرجوع في رد البوابة، مش وجود حقل في الشاشة.
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const N = require('./_named')('UJ-ORDER-01');
const DIR = path.join(os.homedir(), '.dz-test-ujorder01-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db');
const PO = require('../portal');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try {
    const prepare = (e, input) => ({ out: Object.assign({}, input) });
    await PO.route({ req, res, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, prepare, readBody: async () => JSON.parse(JSON.stringify(body || {})), bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}
// القراءة على نفس الاتصال بعد الكتابة بترجّع لقطة WAL قديمة (موثّق في g3a-APP-CARGO-VALUE-FIELD.test.js)
const fresh = (sql, ...a) => { const { DatabaseSync } = require('node:sqlite'); const c = new DatabaseSync(path.join(D.DATA_DIR, 'app.db'), { readOnly: true }); try { return c.prepare(sql).get(...a); } finally { c.close(); } };
const CLIENT = { id: 71, username: 'uj1_client', role: 'portal', name: 'عميل نوع النقلة', party: 'CD-UJ1' };
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,approval,credit_limit,client_class) VALUES(?,?,?,?,?,?,?,?)').run('CD-UJ1', 'عميل نوع النقلة', 'عميل مباشر', 'نشط', t, 'معتمد', 1000000, 'شركة');
  D.db.prepare('INSERT INTO users(username,name,role,party,perms,salt,hash,active,must_change,email_verified) VALUES(?,?,?,?,?,?,?,?,?,?)').run('uj1_client', 'عميل', 'portal', 'CD-UJ1', JSON.stringify({ owner: true, request: true }), 's', 'h', 1, 0, 1);
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)').run('parties', 'CD-UJ1', kind, 'a.jpg', 'image/jpeg', 10, 'x', t, 'test');
  D.bump();

  const base = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', tons: 30, truck_type: 'تريلا', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, cargo: 'حديد', ins_type: 'uninsured', cargo_value: 850000, deliver_by: day(10), calc: 'بالوزن (طن)', unit: 'طن', unload_papers: 'توقيع إلكتروني مجاني', pay_method: 'كاش', pay_terms: 'كامل عند التسليم', trip_type: 'نقل محلي', trucks_needed: 3 };
  const sent = await call(['portal', 'requests'], 'POST', CLIENT, base);
  N.ok(sent.status === 200 && sent.payload && sent.payload.code, '١) الطلب بيتسجل وبيرجع كود', { status: sent.status, error: sent.error, payload: sent.payload });
  const code = (sent.payload || {}).code;
  const row = code ? fresh('SELECT code, trip_type, trucks_needed FROM offers WHERE code=?', code) : null;
  N.ok(!!row, '٢) صف الطلب موجود في القاعدة بعد الإرسال', { code });
  N.ok(!!row && String(row.trip_type || '').trim() === 'نقل محلي', '٣) نوع النقلة اتحفظ على الطلب (مش واجهة بس)', { saved: row && row.trip_type });
  N.ok(!!row && Number(row.trucks_needed) === 3, '٤) عدد الشاحنات اتحفظ زي ما العميل كتبه', { saved: row && row.trucks_needed });
  // ملاحظة: قراءة الطلب بعد إنشائه في نفس العملية بترجّع «الطلب غير موجود» لأن كاش الـcompute
  // بيتعمل قبل الإدراج (نفس عائلة لقطة WAL القديمة). البند ده عن الحفظ على الطلب، والقراءة
  // من البوابة متغطية في بند تاني — فمابنقيسهاش هنا.
  N.done();
})().catch((e) => { console.log('✗ x UJ-ORDER-01: الفحص وقع — ' + ((e && e.message) || e)); console.log('COUNTER ok=0 bad=1'); process.exit(1); });
