'use strict';
// test/docs495.test.cjs — بند ٤٩٥: اعتماد مستندات سواق الناقل (رخصة القيادة والسجل التجاري) من شاشة المراجعة.
const path = require('node:path'); const fs = require('node:fs');
// قاعدة الاختبار: لو DATA_DIR متحدد من البيئة نستخدمه زي ما هو (وما نمسحوش)، وإلا نعمل مجلد جوّه الشجرة.
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.D495_DIR || path.join(__dirname, '..', '.testdata-495');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const DR = require('../driver');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const admin = { id: 1, username: 'admin1', role: 'admin', name: 'admin1' };
db.prepare("INSERT INTO drivers(code,name,status) VALUES('DR-1','سائق ناقل','نشط')").run();
function addDoc(kind, name) {
  const cols = db.prepare('PRAGMA table_info(attachments)').all().map((c) => c.name);
  const row = { entity: 'drivers', ref_code: 'DR-1', kind: kind, name: name, stored: 'x', created_at: '2026-12-18T00:00:00Z', created_by: 'admin1' };
  const use = Object.keys(row).filter((k) => cols.includes(k));
  return Number(db.prepare('INSERT INTO attachments(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k])).lastInsertRowid);
}
const lic = addDoc('رخصة قيادة', 'license.pdf');
const cr = addDoc('بطاقة / سجل تجاري', 'cr.pdf');

function ctx(p, method, body) {
  let out = null;
  return { req: {}, res: {}, url: { searchParams: { get: () => null } }, p: p, method: method, u: admin,
    send: (res, code, b) => { out = { code: code, body: b }; }, readBody: async () => body || {},
    bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
    nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; }, _out: () => out };
}
(async () => {
  const g = ctx(['driver-accounts', 'docs'], 'GET');
  let err = null; try { await DR.route(g); } catch (e) { err = e; }
  const body = g._out() ? g._out().body : null;
  ok(!err && body && Array.isArray(body.kinds), 'قايمة المراجعة بترجع أنواع المستندات', err && err.message);
  ok(body && body.kinds.includes('رخصة قيادة'), 'الرخصة ضمن أنواع المراجعة', body && body.kinds.join(' / '));
  ok(body && body.kinds.includes('بطاقة / سجل تجاري'), 'السجل التجاري ضمن أنواع المراجعة');
  for (const [id, label] of [[lic, 'رخصة القيادة'], [cr, 'السجل التجاري']]) {
    const c = ctx(['driver-accounts', 'docs', String(id), 'review'], 'POST', { status: 'ok' });
    let e2 = null; try { await DR.route(c); } catch (e) { e2 = e; }
    const r = db.prepare('SELECT review, review_by FROM attachments WHERE id=?').get(id);
    ok(!e2 && r && r.review === 'معتمد' && r.review_by === 'admin1', 'اعتماد ' + label + ' بينجح ويسجل مين اعتمد', e2 ? e2.message : JSON.stringify(r));
  }
  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
