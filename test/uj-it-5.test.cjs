'use strict';
// test/uj-it-5.test.cjs — بند UJ-IT-5: المفاتيح والأسرار.
// المطلوب: المفتاح بره مجلد البيانات (نسخة القاعدة ما تجيبش المفتاح معاها)، صلاحيات مقفولة،
// عزل بين البيئات، ترحيل المفتاح القديم من غير مسح، تدوير متاح، وإدارة مفاتيح بصلاحيات وانتهاء.
const path = require('node:path'); const fs = require('node:fs'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const KV = require('../keyvault');

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kv-data-'));
const keyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kv-keys-'));
process.env.DIZIEL_KEY_DIR = keyDir;
const vaultOf = () => KV.vaultDir(process.env, dataDir);

// ١) المفتاح بيتكتب بره DATA_DIR
const k1 = KV.getOrCreate(dataDir, 'test.key', 32);
ok(Buffer.isBuffer(k1) && k1.length === 32, 'إنشاء مفتاح ٣٢ بايت', k1 && String(k1.length));
ok(fs.existsSync(path.join(vaultOf(), 'test.key')), 'المفتاح اتكتب في مجلد المفاتيح بره DATA_DIR', vaultOf());
ok(!fs.existsSync(path.join(dataDir, 'test.key')), 'مفيش نسخة من المفتاح جوه مجلد البيانات');
const st = fs.statSync(path.join(vaultOf(), 'test.key'));
ok((st.mode & 0o077) === 0, 'صلاحية ملف المفتاح مقفولة على المالك (٦٠٠)', (st.mode & 0o777).toString(8));

// ٢) مسار جوه DATA_DIR مرفوض
let refused = null;
try { KV.assertOutside(dataDir, path.join(dataDir, 'keys')); } catch (e) { refused = e; }
ok(!!refused, 'مجلد مفاتيح جوه DATA_DIR مرفوض صريح', refused ? String(refused.message).slice(0, 60) : '');

// ٣) نفس المفتاح بيرجع نفسه (مش بيتولّد كل مرة)
ok(Buffer.compare(KV.getOrCreate(dataDir, 'test.key', 32), k1) === 0, 'القراءة التانية بترجّع نفس المفتاح');

// ٤) الترحيل من DATA_DIR: بينسخ وبيسيب القديم (مفيش مسح صامت)
fs.mkdirSync(path.join(dataDir, 'keys'), { recursive: true });
fs.writeFileSync(path.join(dataDir, 'keys', 'legacy.key'), Buffer.alloc(32, 7), { mode: 0o600 });
const mig = KV.migrateFromDataDir(dataDir, 'legacy.key', path.join('keys', 'legacy.key'));
ok(mig && mig.migrated === true, 'ترحيل المفتاح القديم بيتم', JSON.stringify(mig));
ok(fs.existsSync(path.join(dataDir, 'keys', 'legacy.key')), 'الأصل في DATA_DIR اتساب مكانه (مفيش مسح صامت)');
ok(Buffer.compare(KV.read(dataDir, 'legacy.key'), Buffer.alloc(32, 7)) === 0, 'المفتاح المُرحَّل بيتقرا صح من المخزن');
// resolveRead بيفضّل المخزن، وبيرجع القديم بس لو المخزن فاضي
const rr = KV.resolveRead(dataDir, 'legacy.key', path.join('keys', 'legacy.key'));
ok(rr.where === 'vault', 'القراءة بتفضل المخزن على المسار القديم', JSON.stringify(rr));

// ٥) عزل البيئات
const prodDir = KV.vaultDir({}, '/home/x/domains/dashboard.diziel.app/ops-data');
const testDir = KV.vaultDir({}, '/home/x/domains/test.diziel.app/ops-data');
ok(prodDir !== testDir && /prod$/.test(prodDir) && /test$/.test(testDir), 'لكل بيئة مجلد مفاتيح مستقل (برود ≠ تيست)', prodDir + ' / ' + testDir);

// ٦) التدوير متاح في مسار النسخ الاحتياطي
const bsrc = fs.readFileSync(path.join(__dirname, '..', 'backup.js'), 'utf8');
ok(/function rotateKey\(\)/.test(bsrc) && /POST/.test(bsrc), 'تدوير مفتاح المزامنة متاح من مسار محمي', '');
ok(/timingSafeEqual/.test(bsrc), 'مقارنة المفتاح بوقت ثابت (مش مقارنة نص عادية)', '');

// ٧) إدارة المفاتيح بصلاحيات وانتهاء وإلغاء
const src = fs.readFileSync(path.join(__dirname, '..', 'public-api.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/p\[0\] === 'apikeys'/.test(src) && /require\('\.\/public-api'\)\.route/.test(src), 'مسار إدارة المفاتيح /api/apikeys موجود ومربوط في server.js', '');
ok(/expires|expiry|exp_at/.test(src) && /revoke/.test(src), 'المفاتيح ليها انتهاء وإلغاء', '');

// ٨) مفيش مفتاح مكتوب في الكود
const root = path.join(__dirname, '..');
const bad = [];
for (const f of fs.readdirSync(root)) {
  if (!/\.js$/.test(f)) continue;
  const t = fs.readFileSync(path.join(root, f), 'utf8');
  if (/(api[_-]?key|secret|token)\s*[:=]\s*['"][A-Za-z0-9_\-]{32,}['"]/i.test(t)) bad.push(f);
}
ok(bad.length === 0, 'مفيش مفتاح/سر مكتوب في كود الجذر', bad.slice(0, 5).join(' · '));

fs.rmSync(dataDir, { recursive: true, force: true }); fs.rmSync(keyDir, { recursive: true, force: true });
delete process.env.DIZIEL_KEY_DIR;
console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
