'use strict';
// بند 191: endpoints ملفات المطالبات الستة على /api/claims
const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert');
const DIR = path.join(__dirname, '..', '.testdata191');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let eg = null; try { eg = require.resolve('../envguard'); } catch (e) {}
if (eg) require.cache[eg] = { id: eg, filename: eg, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
const D = require('../db'), C = require('../claims');
const mkUser = (u, r) => { D.db.prepare('INSERT INTO users(username,role,active,name) VALUES(?,?,1,?)').run(u, r, u); return D.db.prepare('SELECT * FROM users WHERE username=?').get(u); };
let cap = null;
const ctx = (p, method, u, body, q) => ({
  req: {}, res: {}, url: new URL('http://x/api/claims/' + p.join('/') + (q ? '?' + q : '')),
  p: ['claims', ...p], method, u,
  send: (res, st, pl) => { cap = { status: st, payload: pl }; return true; },
  readBody: async () => body || {},
  bad: (m) => Object.assign(new Error(m), { http: 400 }),
  forbid: (m) => Object.assign(new Error(m || 'ممنوع'), { http: 403 }),
  nf: (m) => Object.assign(new Error(m || 'مش موجود'), { http: 404 }),
  canSeeFin: true,
});
(async () => {
  let pass = 0, fail = 0;
  const t = async (n, fn) => { try { await fn(); pass++; console.log('ok   ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ' :: ' + e.message); } };
  const admin = mkUser('adm1', 'admin'), acc = mkUser('acc1', 'accountant'), ops = mkUser('ops1', 'operations'), sales = mkUser('sal1', 'sales');
  D.db.prepare("INSERT INTO incidents(code,date,type,severity,status,title,party) VALUES('INC-1','2026-12-10','حادث','متوسط','مفتوح','حادث طريق','شركة أ')").run();
  const call = async (p, method, u, body, q) => { cap = null; try { await C.route(ctx(p, method, u, body, q)); } catch (e) { return { status: e.http || 500, error: e.message }; } return cap; };

  await t('POST /claims/open من غير كود حادث → 400 INCIDENT_MISSING', async () => { const r = await call(['open'], 'POST', ops, {}); assert.equal(r.status, 400); assert.match(r.error, /INCIDENT_MISSING/); });
  await t('POST /claims/open بحقل مسؤولية → 400 LIABILITY_FIELD', async () => { const r = await call(['open'], 'POST', ops, { incidentCode: 'INC-1', fault: 'السواق' }); assert.equal(r.status, 400); assert.match(r.error, /LIABILITY_FIELD/); });
  await t('POST /claims/open ناجح → 200 ورقم ومهلة', async () => { const r = await call(['open'], 'POST', ops, { incidentCode: 'INC-1', date: '2026-12-10', party: 'شركة أ', amount: 5000 }); assert.equal(r.status, 200); assert.ok(r.payload.claim.number); assert.ok(r.payload.claim.notifyBy); });
  await t('POST /claims/open تاني على نفس الحادث → 409 CLAIM_EXISTS', async () => { const r = await call(['open'], 'POST', ops, { incidentCode: 'INC-1' }); assert.equal(r.status, 409); assert.match(r.error, /CLAIM_EXISTS/); });
  let num = null;
  await t('GET /claims بيرجع صف واحد', async () => { const r = await call([], 'GET', sales, null); assert.equal(r.status, 200); assert.equal(r.payload.count, 1); num = r.payload.rows[0].number; });
  await t('GET /claims/:number بيرجع الملخص والتاريخ', async () => { const r = await call([num], 'GET', acc, null); assert.equal(r.status, 200); assert.equal(r.payload.claim.number, num); assert.ok(Array.isArray(r.payload.history)); });
  await t('POST /claims/:number/document من غير مستند → 400 DOC_MISSING', async () => { const r = await call([num, 'document'], 'POST', ops, {}); assert.equal(r.status, 400); assert.match(r.error, /DOC_MISSING/); });
  await t('POST /claims/:number/document بمستند → 200 وقايمة الناقص', async () => { const r = await call([num, 'document'], 'POST', ops, { doc: 'صور الحادث' }); assert.equal(r.status, 200); assert.ok(Array.isArray(r.payload.missing)); });
  await t('POST /claims/:number/notify → 200', async () => { const r = await call([num, 'notify'], 'POST', ops, { at: '2026-12-11' }); assert.equal(r.status, 200); assert.equal(typeof r.payload.late, 'boolean'); });
  await t('POST /claims/:number/status انتقال غير مسموح → 400 BAD_TRANSITION', async () => { const r = await call([num, 'status'], 'POST', admin, { status: 'مقبولة' }); assert.equal(r.status, 400); assert.match(r.error, /BAD_TRANSITION/); });
  await t('POST /claims/:number/status مرفوضة من غير سبب → 400 REASON_REQUIRED', async () => { const r = await call([num, 'status'], 'POST', admin, { status: 'مرفوضة' }); assert.equal(r.status, 400); assert.match(r.error, /REASON_REQUIRED/); });
  await t('POST /claims/:number/status مرفوضة بسبب → 200', async () => { const r = await call([num, 'status'], 'POST', admin, { status: 'مرفوضة', reason: 'وثيقة منتهية' }); assert.equal(r.status, 200); assert.equal(r.payload.claim.status, 'مرفوضة'); });
  await t('صلاحية: sales ممنوع يفتح مطالبة → 403', async () => { const r = await call(['open'], 'POST', sales, { incidentCode: 'INC-1' }); assert.equal(r.status, 403); });
  console.log(pass + ' pass · ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
