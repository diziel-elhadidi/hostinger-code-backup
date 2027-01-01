'use strict';
// test/TEST-FILTER-GUARD-VS-LIST.test.js — الفرق بين الحارس والقايمة العادية في فلتر is_test
// القاعدة (قرار main ١ يناير ٢٠٢٧): كود المنتج بيستخدم D.noTest صريح · التيست هو اللي بيلف النداء في D.withTest.
// الإثبات: صف is_test=1 ⇒ القايمة العادية **مش** شايفاه، والحارس (المسار اللي بياخد قرار) شايفاه جوّه سياق التيست.
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
const N = require('./_named')('TEST-FILTER-GUARD-VS-LIST');
const DIR = path.join(os.homedir(), '.dz-test-filter-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db');
const PO = require('../portal');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function draftCall(u) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/portal/requests/draft', method: 'POST', headers: {}, socket: {} };
  const run = () => PO.route({ req, res, url: new URL('http://x/api/portal/requests/draft'), p: ['portal', 'requests', 'draft'], method: 'POST', u,
    send, prepare: (e, input) => ({ out: Object.assign({}, input) }), readBody: async () => ({}), bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
  await (typeof D.withTest === 'function' ? D.withTest(run) : run());
  return res;
}
const CLIENT = { id: 51, username: 'f_client', role: 'portal', name: 'عميل الفلتر', party: 'CD-F1' };
(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,approval,credit_limit,client_class) VALUES(?,?,?,?,?,?,?,?)').run('CD-F1', 'عميل الفلتر', 'عميل مباشر', 'نشط', t, 'معتمد', 1000000, 'شركة');
  D.db.prepare('INSERT INTO users(username,name,role,party,perms,salt,hash,active,must_change,email_verified) VALUES(?,?,?,?,?,?,?,?,?,?)').run('f_client', 'عميل', 'portal', 'CD-F1', JSON.stringify({ owner: true, request: true }), 's', 'h', 1, 0, 1);
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)').run('parties', 'CD-F1', kind, 'a.jpg', 'image/jpeg', 10, 'x', t, 'test');
  D.bump();
  const r1 = await draftCall(CLIENT);
  N.ok(r1.status === 200 && r1.payload && r1.payload.code, '١) المسودة اتعملت من المسار', { status: r1.status, payload: r1.payload });
  const row = (typeof D.withTest === 'function' ? D.withTest(() => D.db.prepare('SELECT code, is_test FROM offers WHERE code=?').get(r1.payload.code)) : D.db.prepare('SELECT code, is_test FROM offers WHERE code=?').get(r1.payload.code));
  N.ok(!!row && Number(row.is_test) === 1, '٢) صف المسودة متوسم is_test=1 (زي أي صف في بيئة التيست)', { row });
  const plain = D.db.prepare('SELECT COUNT(*) n FROM offers').get().n;
  N.ok(Number(plain) === 0, '٣) القايمة العادية (SELECT عادي) **مش** شايفة الصف المتوسم', { visible: plain });
  const withT = (typeof D.withTest === 'function') ? D.withTest(() => D.db.prepare('SELECT COUNT(*) n FROM offers').get().n) : plain;
  N.ok(Number(withT) === 1, '٤) نفس القايمة جوّه سياق التيست بتشوف الصف', { visible: withT });
  const r2 = await draftCall(CLIENT);
  N.ok(r2.status === 200 && r2.payload && r2.payload.code === r1.payload.code && r2.payload.reused === true, '٥) الحارس شاف المسودة المفتوحة ورجّعها بدل ما يعمل واحدة جديدة', { first: r1.payload, second: r2.payload });
  N.done();
})().catch((e) => { console.log('✗ x TEST-FILTER-GUARD-VS-LIST: الفحص وقع — ' + ((e && e.message) || e)); console.log('COUNTER ok=0 bad=1'); process.exit(1); });
