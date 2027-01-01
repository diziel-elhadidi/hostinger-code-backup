'use strict';
// ============================================================================
// P40 · VENDOR-TRUCK-UNLINK-TRANSFER-TEST — حارس «العربية مش في خدمة» (٤٠٩)
//   ١) عربية في خدمة ⇒ ٤٠٩ · ٢) عربية متاحة ⇒ ٢٠٠ · ٣) العربية في رحلة ملغاة ⇒ ٢٠٠
//   ٤) نقل من غير صلاحية ⇒ ٤٠٣
//   node test/VENDOR-TRUCK-UNLINK-TRANSFER-TEST.test.js
// ============================================================================
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('vttr');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (a, b, x) => { const c = typeof a === 'boolean' ? a : b; const n = typeof a === 'boolean' ? b : a; if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const L = require(path.join(ROOT, 'vendortrucklinks'));
const ins = (sql, ...a) => D.db.prepare(sql).run(...a);
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-T1', 'مزود أول', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO parties(code,name,type,status,approval) VALUES(?,?,?,?,?)", 'SP-T2', 'مزود تاني', 'مورد', 'نشط', 'معتمد');
ins("INSERT INTO trucks(code,head_plate,type,status) VALUES(?,?,?,?)", 'TR-BUSY', 'BSY-1', 'تريلا', 'متاحة');
ins("INSERT INTO trucks(code,head_plate,type,status) VALUES(?,?,?,?)", 'TR-FREE', 'FRE-1', 'تريلا', 'متاحة');
ins("INSERT INTO trucks(code,head_plate,type,status) VALUES(?,?,?,?)", 'TR-CANC', 'CNC-1', 'تريلا', 'متاحة');
ins("INSERT INTO operations(code,truck,status) VALUES(?,?,?)", 'OP-BUSY', 'TR-BUSY', 'في الطريق');
ins("INSERT INTO operations(code,truck,status) VALUES(?,?,?)", 'OP-CANC', 'TR-CANC', 'ملغاة');

const staff = { id: 1, role: 'operations', username: 'qa.ops' };
const supplier = { id: 5, role: 'portal', party: 'SP-T1', username: 'spt1' };
function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: staff, res: {}, body: null, url: new URL('http://x/api/vendor-admin/trucks') }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await L.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}

(async () => {
  await expectThrow('١) نقل عربية في خدمة ⇒ ٤٠٩', () => call({ p: ['vendor-admin', 'trucks', 'TR-BUSY', 'link'], method: 'POST', body: { supplier: 'SP-T2' } }), 409);
  const busyNow = D.db.prepare("SELECT supplier FROM trucks WHERE code='TR-BUSY'").get().supplier;
  ok(busyNow == null, '١ب) عربية في خدمة مااتنقلتش (المزود فضل فاضي)', String(busyNow));

  let r = await call({ p: ['vendor-admin', 'trucks', 'TR-FREE', 'link'], method: 'POST', body: { supplier: 'SP-T2' } });
  ok(r.c.sent && r.c.sent.code === 200 && r.c.sent.payload.supplier === 'SP-T2', '٢) عربية متاحة ⇒ ٢٠٠', JSON.stringify(r.c.sent && r.c.sent.payload));

  r = await call({ p: ['vendor-admin', 'trucks', 'TR-CANC', 'link'], method: 'POST', body: { supplier: 'SP-T1' } });
  ok(r.c.sent && r.c.sent.code === 200, '٣) العربية في رحلة ملغاة ⇒ ٢٠٠ (مش ٤٠٩)', JSON.stringify(r.c.sent && r.c.sent.payload));

  await expectThrow('٤) نقل من غير صلاحية ⇒ ٤٠٣', () => call({ p: ['vendor-admin', 'trucks', 'TR-FREE', 'link'], method: 'POST', u: supplier, body: { supplier: 'SP-T1' } }), 403);
  console.log('RESULT VENDOR-TRUCK-UNLINK-TRANSFER-TEST pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
