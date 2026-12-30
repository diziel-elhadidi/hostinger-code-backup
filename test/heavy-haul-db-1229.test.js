'use strict';
// test/heavy-haul-db-1229.test.js — HEAVY-HAUL-OVERSIZE على قاعدة حقيقية عبر الراوت (٣٠ ديسمبر ٢٠٢٦)
// اللي بيتقاس: النقلة والعربية بيتقروا من الجداول · التصنيف على الوزن والمقاسات · التصريح بيتسجل في heavy_permits
// · الفحص بيتحفظ في heavy_checks · الجاهزية بتتغير بعد التصريح · الصلاحيات.
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
const dbPath = path.join(__dirname, '..', 'db.js');
const madeStub = !fs.existsSync(dbPath);
if (madeStub) fs.writeFileSync(dbPath, 'module.exports = {};\n');
const stub = {
  db, now: () => new Date().toISOString(),
  tx: (fn) => { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  audit: () => {}, noTest: () => '', getSettings: () => ({}), setSetting: () => {}, bump: () => {},
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub, children: [], paths: [] };
const H = require('../heavyhaul');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

async function call(segments, method, body, user, query) {
  const out = { status: null, body: null };
  const send = (res, status, obj) => { out.status = status; out.body = obj; return true; };
  const ctx = {
    req: { url: '/api/' + segments.join('/') + (query ? '?' + query : '') }, res: {}, p: segments, method,
    u: user || { username: 'ops1', role: 'operations' }, send,
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'x'), { status: 404 }),
    readBody: async () => body,
  };
  try { const handled = await H.route(ctx); return { handled, ...out }; }
  catch (e) { return { handled: true, threw: true, status: e.status, message: e.message }; }
}

(async () => {
  H.ensure();
  ok('جدول heavy_permits اتعمل', db.prepare('PRAGMA table_info(heavy_permits)').all().length > 0, null);
  ok('جدول heavy_checks اتعمل', db.prepare('PRAGMA table_info(heavy_checks)').all().length > 0, null);
  db.exec('CREATE TABLE operations (code TEXT PRIMARY KEY, tons REAL, truck TEXT)');
  db.exec('CREATE TABLE trucks (code TEXT PRIMARY KEY, width_m REAL, height_m REAL, len_m REAL)');
  db.prepare('INSERT INTO trucks (code, width_m, height_m, len_m) VALUES (?,?,?,?)').run('TR-1', 3.2, 4.5, 18);
  db.prepare('INSERT INTO operations (code, tons, truck) VALUES (?,?,?)').run('OP-1', 70, 'TR-1');   // ٧٠ طن + عرض ٣٫٢ = أوفرسايز
  db.prepare('INSERT INTO operations (code, tons, truck) VALUES (?,?,?)').run('OP-2', 10, null);      // عادي

  // ---------- فحص نقلة ثقيلة ----------
  const check = await call(['heavyhaul', 'check'], 'POST', { operation: 'op-1', save: true });
  ok('الفحص رجع 200', check.status === 200, check);
  ok('التصنيف OVERSIZE (عرض ٣٫٢ فوق ٢٫٥)', check.body && check.body.classification.class === 'OVERSIZE', check.body && check.body.classification.class);
  ok('فيه أعلام (OVERWEIGHT + OVERWIDTH)', check.body && check.body.classification.flags.length >= 2, check.body && check.body.classification.flags.map((f) => f.code));
  ok('تصاريح مطلوبة', check.body && check.body.classification.required_permits.length > 0, check.body && check.body.classification.required_permits.map((p) => p.code));
  ok('مش جاهز قبل التصاريح', check.body && check.body.permits.ready === false, check.body && check.body.permits);
  const chkRow = db.prepare("SELECT * FROM heavy_checks WHERE operation='OP-1'").get();
  ok('الفحص اتكتب في الجدول', chkRow && chkRow.class === 'OVERSIZE' && chkRow.ready === 0, chkRow);
  ok('الأعلام محفوظة JSON', chkRow && JSON.parse(chkRow.flags).length >= 2, chkRow && chkRow.flags);
  ok('الناقص محفوظ', chkRow && JSON.parse(chkRow.missing).length > 0, chkRow && chkRow.missing);
  ok('مين فحص متسجل', chkRow && chkRow.by === 'ops1', chkRow && chkRow.by);

  // ---------- تصريح ----------
  const permit = await call(['heavyhaul', 'permit'], 'POST', { operation: 'OP-1', kind: 'pass_permit', number: 'P-99', authority: 'المرور', expires_at: '2027-06-30' });
  ok('تسجيل التصريح رجع 200', permit.status === 200, permit);
  const pRow = db.prepare("SELECT * FROM heavy_permits WHERE operation='OP-1'").get();
  ok('التصريح اتكتب في الجدول', pRow && pRow.kind === 'PASS_PERMIT' && pRow.number === 'P-99', pRow);
  ok('تاريخ الانتهاء محفوظ', pRow && pRow.expires_at === '2027-06-30', pRow && pRow.expires_at);
  ok('حالة التصريح ACTIVE', pRow && pRow.status === 'ACTIVE', pRow && pRow.status);

  // ---------- الفحص بعد التصريح ----------
  const after1 = await call(['heavyhaul', 'check'], 'GET', null, null, 'operation=OP-1');
  ok('الفحص من غير save ما بيكتبش صف جديد', db.prepare("SELECT COUNT(*) c FROM heavy_checks WHERE operation='OP-1'").get().c === 1, db.prepare("SELECT COUNT(*) c FROM heavy_checks WHERE operation='OP-1'").get().c);
  ok('التصريح المطلوب بقى VALID', after1.body && after1.body.permits.rows.some((r) => r.code === 'PASS_PERMIT' && r.state === 'VALID'), after1.body && after1.body.permits.rows);
  ok('لسه فيه تصاريح ناقصة', after1.body && after1.body.permits.ready === false, after1.body && after1.body.permits.missing);

  // ---------- قايمة التصاريح ----------
  const list = await call(['heavyhaul', 'permits', 'OP-1'], 'GET');
  ok('قايمة التصاريح من القاعدة', list.status === 200 && list.body.count === 1, list.body && list.body.count);

  // ---------- نقلة عادية ----------
  const normal = await call(['heavyhaul', 'check'], 'POST', { operation: 'OP-2', width_m: 2.0, height_m: 3.0, length_m: 10, save: true });
  ok('النقلة العادية NORMAL', normal.body && normal.body.classification.class === 'NORMAL', normal.body && normal.body.classification.class);
  ok('النقلة العادية جاهزة', normal.body && normal.body.permits.ready === true, normal.body && normal.body.permits);
  ok('اتكتب صف تاني في الفحوصات', db.prepare('SELECT COUNT(*) c FROM heavy_checks').get().c === 2, db.prepare('SELECT COUNT(*) c FROM heavy_checks').get().c);

  // ---------- صلاحيات وأخطاء ----------
  const driver = await call(['heavyhaul', 'check'], 'POST', { operation: 'OP-1' }, { username: 'd1', role: 'driver' });
  ok('السواق ممنوع', driver.threw && driver.status === 403, driver);
  const noOp = await call(['heavyhaul', 'check'], 'POST', {});
  ok('بدون كود نقلة = 400', noOp.threw && noOp.status === 400, noOp);
  const ghost = await call(['heavyhaul', 'check'], 'POST', { operation: 'OP-GHOST' });
  ok('نقلة مش موجودة = 404', ghost.threw && ghost.status === 404, ghost);
  const badKind = await call(['heavyhaul', 'permit'], 'POST', { operation: 'OP-1', kind: 'ANYTHING' });
  ok('نوع تصريح غلط = 400', badKind.threw && badKind.status === 400, badKind);
  ok('التصريح الغلط ما اتكتبش', db.prepare('SELECT COUNT(*) c FROM heavy_permits').get().c === 1, db.prepare('SELECT COUNT(*) c FROM heavy_permits').get().c);

  if (fails.length) console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n'));
  console.log('HEAVY-HAUL-OVERSIZE (قاعدة حقيقية) — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
  try { if (madeStub) fs.unlinkSync(dbPath); } catch (e) { /* noop */ }
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('CRASH ' + (e && e.stack || e)); process.exit(1); });
