'use strict';
// test/owner-recovery-migrate.test.js — ٢٢ ديسمبر ٢٠٢٦ (قرار main): إعادة بناء owner_recovery_requests بترحيل.
//
// العيب: الجدول على برود اتعمل بشكل أقدم (reference · cookie_digest · pending_until · owner_id …)،
// فالـCREATE TABLE IF NOT EXISTS في ownerrecovery.js:24 عمره ما اشتغل، والكود بيستخدم
// id/status/activate_at/ip اللي مش موجودين — فكل مسارات استرجاع حساب المالك بتفشل.
//
// التيست بيثبت بالتنفيذ:
//   ١) ترحيل صف قديم: العدد زي ما هو · الـreference محفوظ · status من القايمة المسموحة ·
//      activate_at من pending_until · نسخة JSON مكتوبة قبل الترحيل.
//   ٢) الترحيل بيمشي مرتين من غير ما يضاعف.
//   ٣) قاعدة جديدة من غير الجدول: ensure() بيعمله بالشكل الصح، ومفيش ترحيل.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const BASE = path.join(ROOT, '..', 'dz-tmp');
fs.mkdirSync(BASE, { recursive: true });

function run(code) {
  const DIR = fs.mkdtempSync(path.join(BASE, 'dz-or-'));
  fs.writeFileSync(path.join(DIR, '.drill'), '1');
  const HOME_DIR = path.join(DIR, 'home'); fs.mkdirSync(HOME_DIR, { recursive: true });
  const env = Object.assign({}, process.env, { NODE_ENV: 'test', DATA_DIR: DIR, HOME: HOME_DIR, TMPDIR: BASE, BOOTFP_STORE: path.join(HOME_DIR, '.dz-security', 'bootfp.json'), OR_DIR: DIR });
  delete env.DZ_SRC_DB;
  const r = spawnSync(process.execPath, ['-e', code], { cwd: ROOT, env, encoding: 'utf8', timeout: 180000 });
  const m = String(r.stdout || '').match(/RESULT=(\{.*\})/);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  if (!m) throw new Error('الطفل مرجّعش نتيجة: ' + String(r.stdout || '').slice(-300) + ' | ' + String(r.stderr || '').slice(-400));
  return JSON.parse(m[1]);
}

const LEGACY = `
const fs = require('node:fs'), path = require('node:path');
const D = require('./db');
D.db.exec(\`CREATE TABLE IF NOT EXISTS owner_recovery_requests (
  reference TEXT, cookie_digest TEXT NOT NULL, requested_at INTEGER NOT NULL,
  pending_until INTEGER NOT NULL, owner_id INTEGER, activated_at INTEGER,
  active_until INTEGER, used_at INTEGER, attempts INTEGER NOT NULL DEFAULT 0)\`);
D.db.prepare('INSERT INTO owner_recovery_requests(reference,cookie_digest,requested_at,pending_until,owner_id,activated_at,active_until,used_at,attempts) VALUES(?,?,?,?,?,?,?,?,?)')
  .run('DAA02CC977FC62D4','deadbeef',1797526116369,1797526716369,3,1797526164517,1797527064517,1797526232409,0);
const OR = require('./ownerrecovery');
const out = {};
out.mig1 = OR.migrateLegacy();
const cols = new Set(D.db.prepare("SELECT name FROM pragma_table_info('owner_recovery_requests')").all().map(r => r.name));
out.cols = [...cols];
out.n = D.db.prepare('SELECT COUNT(*) n FROM owner_recovery_requests').get().n;
out.row = D.db.prepare('SELECT * FROM owner_recovery_requests').get();
out.mig2 = OR.migrateLegacy();
out.n2 = D.db.prepare('SELECT COUNT(*) n FROM owner_recovery_requests').get().n;
out.backups = fs.readdirSync(path.join(process.env.OR_DIR, 'backups')).filter(f => f.startsWith('owner_recovery_requests-'));
console.log('RESULT=' + JSON.stringify(out));
`;

test('١) ترحيل الصف القديم: نفس العدد · الـreference محفوظ · status من القايمة · نسخة قبليه', () => {
  const r = run(LEGACY);
  assert.ok(r.mig1, 'الترحيل مارجعش نتيجة');
  assert.strictEqual(r.n, 1, 'العدد بعد الترحيل');
  assert.strictEqual(r.mig1.rows, 1, 'عدد الصفوف المترحّلة');
  ['id', 'method', 'code_id', 'requested_at', 'activate_at', 'status', 'ip', 'activated_at', 'finished_at', 'note'].forEach((c) => {
    assert.ok(r.cols.includes(c), 'عمود ناقص بعد الترحيل: ' + c);
  });
  ['reference', 'cookie_digest', 'pending_until', 'owner_id', 'active_until', 'used_at', 'attempts'].forEach((c) => {
    assert.ok(r.cols.includes(c), 'العمود القديم ضاع: ' + c);
  });
  assert.strictEqual(r.row.reference, 'DAA02CC977FC62D4', 'الـreference ضاع');
  assert.strictEqual(r.row.owner_id, 3, 'owner_id ضاع');
  assert.strictEqual(r.row.status, 'active', 'status لازم يكون من قايمة الموديول (pending/active)');
  assert.strictEqual(r.row.activate_at, new Date(1797526716369).toISOString(), 'activate_at من pending_until');
  assert.strictEqual(r.row.requested_at, new Date(1797526116369).toISOString(), 'requested_at نص ISO');
  assert.strictEqual(r.row.method, null, 'method لازم يفضل null — مش معروف');
  assert.strictEqual(r.row.code_id, null, 'code_id لازم يفضل null — مش معروف');
  assert.ok(r.backups && r.backups.length === 1, 'مفيش نسخة JSON قبل الترحيل');
});

test('٢) الترحيل بيمشي مرتين من غير ما يضاعف', () => {
  const r = run(LEGACY);
  assert.strictEqual(r.mig2, null, 'الترحيل التاني لازم يتخطى');
  assert.strictEqual(r.n2, 1, 'العدد اتضاعف في الترحيل التاني');
});

test('٣) قاعدة جديدة من غير الجدول: ensure بيعمله صح ومفيش ترحيل', () => {
  const r = run(`
const D = require('./db');
const OR = require('./ownerrecovery');
OR.ensure();
const cols = new Set(D.db.prepare("SELECT name FROM pragma_table_info('owner_recovery_requests')").all().map(r => r.name));
const out = { hasId: cols.has('id'), n: D.db.prepare('SELECT COUNT(*) n FROM owner_recovery_requests').get().n, mig: OR.migrateLegacy() };
console.log('RESULT=' + JSON.stringify(out));
`);
  assert.strictEqual(r.hasId, true, 'الجدول الجديد لازم يكون فيه id');
  assert.strictEqual(r.n, 0, 'مفيش صفوف في قاعدة جديدة');
  assert.strictEqual(r.mig, null, 'مفيش ترحيل على قاعدة جديدة');
});
