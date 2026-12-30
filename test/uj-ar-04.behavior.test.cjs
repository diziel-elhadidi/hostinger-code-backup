'use strict';
// test/uj-ar-04.behavior.test.cjs — UJ-AR-04 (النسخ الاحتياطي/الأرشفة والاحتفاظ) — تيست سلوك.
// بيبني أرشيف حقيقي على قرص مؤقت ويتحقق من الملف نفسه: تشفير، بصمة sha256، محتوى يفك بمفتاح
// المالك، دوران الاحتفاظ (KEEP)، ورفض القاعدة التالفة بتسجيل فشل في التدقيق.
// مفيش قراءة كود كنص ولا regex على الملفات.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os'), crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
const DIR = fs.mkdtempSync(path.join(os.homedir(), '.dz-ar04-'));
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

(async () => {
  const { DatabaseSync } = require('node:sqlite');
  // قاعدة مصدر حقيقية + مجلد ملفات
  const srcDb = path.join(DIR, 'app.db');
  const s = new DatabaseSync(srcDb); s.exec('CREATE TABLE demo(a INTEGER, b TEXT)'); s.exec("INSERT INTO demo VALUES (1,'x'),(2,'y')"); s.close();
  fs.mkdirSync(path.join(DIR, 'files'), { recursive: true });
  fs.writeFileSync(path.join(DIR, 'files', 'doc1.txt'), 'hello-1');
  fs.writeFileSync(path.join(DIR, 'files', 'doc2.txt'), 'hello-2');

  const D = require(path.join(ROOT, 'db'));
  const KP = require(path.join(ROOT, 'bkkeypair'));
  const AR = require(path.join(ROOT, 'backuparchive'));
  const BK = require(path.join(ROOT, 'bkcrypto'));

  // مفتاح المالك: الزوج بيتولد هنا، والسرڤر بياخد العام بس (زي ما بيحصل من المتصفح)
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
  KP.registerPublic('test', publicKey.export({ type: 'spki', format: 'pem' }));

  // نلتقط نداءات التدقيق بدل ما نخمّن اسم الجدول
  const audit = [];
  const origAudit = D.audit;
  D.audit = function (...a) { audit.push(String(a[1] || '')); try { return origAudit.apply(D, a); } catch (e) {} };

  // ---------- ١) بناء أرشيف حقيقي ----------
  const r = await AR.build('test');
  ok(r && r.ok === true, 'الأرشيف اتبنى فعلًا (build رجع ok)', r && r.error);
  ok(audit.includes('backup_archive_built'), 'البناء الناجح اتسجل في التدقيق backup_archive_built');

  const file = path.join(AR.DIR, r.name);
  ok(fs.existsSync(file), 'ملف الأرشيف موجود على القرص: ' + r.name);
  const st = fs.statSync(file);
  ok(st.size === r.bytes, 'الحجم المسجّل = حجم الملف الحقيقي', { meta: r.bytes, disk: st.size });
  ok((st.mode & 0o777) === 0o600, 'صلاحية الملف 600 (مش مقروء لغيره)', (st.mode & 0o777).toString(8));
  const diskSha = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  ok(diskSha === r.sha256, 'بصمة sha256 المسجّلة = بصمة الملف الفعلية', { meta: r.sha256, disk: diskSha });

  // ---------- ٢) الملف مشفّر فعلًا ويفك بمفتاح المالك ----------
  const buf = fs.readFileSync(file);
  ok(buf.subarray(0, 5).toString() === 'DZBK2', 'الملف بصيغة DZBK2 المشفّرة', buf.subarray(0, 5).toString());
  ok(buf.indexOf(Buffer.from('SQLite format 3')) < 0, 'جوه الملف مفيش قاعدة SQLite خام (متشفّر)');
  let tarGz = null;
  try { tarGz = BK.decryptKey2WithPrivate(buf, privateKey.export({ type: 'pkcs8', format: 'pem' })); ok(true, 'الملف اتفك بالمفتاح الخاص بتاع المالك'); }
  catch (e) { ok(false, 'الملف اتفك بالمفتاح الخاص بتاع المالك', String(e && e.message)); }
  if (tarGz) {
    const tgz = path.join(DIR, 'unpacked.tar.gz'); fs.writeFileSync(tgz, tarGz);
    const list = execFileSync('tar', ['-tzf', tgz], { encoding: 'utf8' });
    ok(/app\.db/.test(list), 'الأرشيف المفكوك فيه app.db');
    ok(/files\/doc1\.txt/.test(list) && /files\/doc2\.txt/.test(list), 'وفيه ملفات المستندات (files/)');
    const outDir = path.join(DIR, 'out'); fs.mkdirSync(outDir, { recursive: true });
    execFileSync('tar', ['-xzf', tgz, '-C', outDir], { stdio: 'ignore' });
    const ex = new DatabaseSync(path.join(outDir, 'app.db'), { readOnly: true });
    const n = ex.prepare('SELECT count(*) c FROM demo').get().c; ex.close();
    ok(n === 2, 'قاعدة الأرشيف بتفتح وفيه صفوفها (٢ صف)', n);
  }
  ok(r.tables >= 1, 'عدد الجداول المسجّل > 0', r.tables);
  ok(r.files === 2, 'عدد الملفات المسجّل = ٢', r.files);

  // ---------- ٣) latest بيوصف آخر أرشيف ----------
  const lat = AR.latest();
  ok(lat && lat.name === r.name && lat.sha256 === r.sha256, 'latest() بيشاور على آخر أرشيف بنفس البصمة', lat && lat.name);

  // ---------- ٤) الاحتفاظ: الأقدم بيتشال عند الزيادة عن KEEP ----------
  ok(AR.KEEP > 0, 'سياسة الاحتفاظ معرّفة (KEEP > 0)', AR.KEEP);
  for (let i = 1; i <= AR.KEEP; i++) fs.writeFileSync(path.join(AR.DIR, 'dz-2020-01-' + String(i).padStart(2, '0') + '-0000.dzbk'), 'old');
  const before = fs.readdirSync(AR.DIR).filter((f) => /^dz-.*\.dzbk$/.test(f));
  ok(before.length === AR.KEEP + 1, 'قبل الدوران: KEEP + ١ ملفات', before.length);
  const r2 = await AR.build('test');
  const after = fs.readdirSync(AR.DIR).filter((f) => /^dz-.*\.dzbk$/.test(f));
  ok(r2.ok && after.length === AR.KEEP, 'بعد الدوران: العدد رجع KEEP بالظبط', after.length);
  ok(!after.includes('dz-2020-01-01-0000.dzbk'), 'الأقدم اتشال (dz-2020-01-01-0000)');
  ok(after.includes('dz-2020-01-' + String(AR.KEEP).padStart(2, '0') + '-0000.dzbk'), 'أحدث نسخة قديمة لسه موجودة (مش مسح زيادة)');

  // ---------- ٥) قاعدة تالفة: البناء يرفض ويسجل فشل، ومفيش ملف جديد ----------
  const bad = path.join(DIR, 'broken.db'); fs.writeFileSync(bad, 'not a sqlite file at all');
  const cnt0 = fs.readdirSync(AR.DIR).filter((f) => /^dz-.*\.dzbk$/.test(f)).length;
  const r3 = await AR.build('test', { srcDb: bad });
  ok(r3 && r3.ok === false, 'بناء من قاعدة تالفة بيرجع ok:false', r3 && (r3.error || r3.ok));
  ok(audit.includes('backup_archive_failed'), 'الفشل اتسجل في التدقيق backup_archive_failed');
  const cnt1 = fs.readdirSync(AR.DIR).filter((f) => /^dz-.*\.dzbk$/.test(f)).length;
  ok(cnt1 === cnt0, 'مفيش أرشيف نص-نص اتحفظ بعد الفشل', { before: cnt0, after: cnt1 });

  // ---------- ٦) dailyTick: النهاردة موجود => مايبنيش تاني ----------
  const tk = await AR.dailyTick();
  ok(tk && tk.built === false && tk.reason === 'exists', 'dailyTick مابيبنيش أرشيف تاني لنفس اليوم', tk && tk.reason);

  D.audit = origAudit;
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log('\nUJ-AR-04 behavior — ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ crash :: ' + (e && e.stack || e)); console.log('\nUJ-AR-04 behavior — ' + pass + ' ✓ / ' + (fail + 1) + ' ✗'); try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (x) {} process.exit(1); });
