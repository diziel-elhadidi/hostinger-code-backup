'use strict';
// test/GUARDS-READ-FILTERED-CACHE.test.js — «حُرّاس بتقرا كاش مفلتر بـis_test»
// الإثبات المطلوب: على بيئة نظيفة (كل الصفوف is_test=0) الحُرّاس بتشتغل:
//   ٥ مسودات ⇒ السادسة تترفض بـTOO_MANY_DRAFTS · ٢٠ طلب مفتوح ⇒ ٢١ يترفض.
// لو التيست ده وقع يبقى الحارس مكسور فعلًا، ولو عدّى يبقى الحارس سليم ومش محتاج تعديل.
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const N = require('./_named')('GUARDS-READ-FILTERED-CACHE');
const DIR = path.join(os.homedir(), '.dz-test-guards-' + process.pid);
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
const CLIENT = { id: 61, username: 'g_client', role: 'portal', name: 'عميل الحُرّاس', party: 'CD-G1' };
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
// صفوف البيئة النظيفة: is_test=0 صراحة — نفس حالة برود
const mkOffer = (status, code) => D.insert('offers', { code: code, date: D.today(), client: 'CD-G1', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', truck_type: 'تريلا', tons: 20, status: status, is_test: 0, source: 'تطبيق' }, 'guard-test');
(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,approval,credit_limit,client_class) VALUES(?,?,?,?,?,?,?,?)').run('CD-G1', 'عميل الحُرّاس', 'عميل مباشر', 'نشط', t, 'معتمد', 1000000, 'شركة');
  D.db.prepare('INSERT INTO users(username,name,role,party,perms,salt,hash,active,must_change,email_verified) VALUES(?,?,?,?,?,?,?,?,?,?)').run('g_client', 'عميل', 'portal', 'CD-G1', JSON.stringify({ owner: true, request: true }), 's', 'h', 1, 0, 1);
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)').run('parties', 'CD-G1', kind, 'a.jpg', 'image/jpeg', 10, 'x', t, 'test');
  D.bump();

  // ١) سدّ المسودات: ٥ مسودات ⇒ السادسة تترفض
  for (let i = 1; i <= 5; i++) mkOffer('مسودة', 'DR-G-' + i);
  D.bump();
  const d6 = await call(['portal', 'requests', 'draft'], 'POST', CLIENT, {});
  N.ok(d6.status === 400 && d6.payload && d6.payload.code === 'TOO_MANY_DRAFTS', '١) ٥ مسودات مفتوحة ⇒ السادسة تترفض بكود TOO_MANY_DRAFTS', { status: d6.status, payload: d6.payload, error: d6.error });

  // ٢) سدّ الطلبات المفتوحة: ٢٠ طلب مش مسودة ⇒ ٢١ يترفض
  for (let i = 1; i <= 20; i++) mkOffer('جديد', 'RQ-G-' + i);
  D.bump();
  const base = { price_accepted: true, from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18, cargo: 'حديد', ins_type: 'uninsured', cargo_value: 850000, deliver_by: day(10), calc: 'بالوزن (طن)', unit: 'طن', unload_papers: 'توقيع إلكتروني مجاني', pay_method: 'كاش', pay_terms: 'كامل عند التسليم' };
  const r21 = await call(['portal', 'requests'], 'POST', CLIENT, base);
  N.ok(r21.status === 400 && /طلبات كثيرة|كثيرة/.test(String((r21.payload || {}).error || r21.error || '')), '٢) ٢٠ طلب مفتوح ⇒ الطلب ٢١ يترفض', { status: r21.status, payload: r21.payload, error: r21.error });
  N.done();
})().catch((e) => { console.log('✗ x GUARDS-READ-FILTERED-CACHE: الفحص وقع — ' + ((e && e.message) || e)); console.log('COUNTER ok=0 bad=1'); process.exit(1); });
