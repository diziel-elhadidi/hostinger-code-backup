'use strict';
// test/backup-silent-source-skip.test.js — BACKUP-SILENT-SOURCE-SKIP (٢٢ ديسمبر ٢٠٢٦)
// العيب: backuparchive.js كان بيدخّل المصادر بـ if (fs.existsSync(...)) وخلاص — أي مصدر مفقود
// بيتشال في صمت، والنسخة تطلع ناقصة وسليمة الشكل.
// التيست بيعمل نسختين ورا بعض على نفس المجلد: واحدة والمصدر موجود وواحدة وهو مش موجود،
// وبيتأكد إن latest.json واللوج اتغيروا، والنسخة نفسها لسه بتطلع (مش بتفشل).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const DIR = fs.mkdtempSync(path.join(os.homedir(), 'dzsrcskip-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.ADMIN_PASSWORD = 'Src!pass1234';
process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1'; process.env.DZ_ENVGUARD_CI = '1';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) { }

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) pass++; else fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); };
const cleanup = () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { /* مفيش */ } };

(async () => {
  const D = require('../db');
  const AM = require('../backuparchive');
  const KP = require('../bkkeypair');
  const SRC_DB = path.join(D.DATA_DIR, 'app.db');
  const SRC_FILES = path.join(D.DATA_DIR, 'files');
  const APPS_MISSING = path.join(D.DATA_DIR, 'no-apps-here');
  const LOG = path.join(D.DATA_DIR, 'nightly-proof.log');
  const LATEST = path.join(D.DATA_DIR, 'backups-archive', 'latest.json');

  // مفتاح نسخة (البناء بيتشفر قبل ما يطلع — من غير مفتاح بيرفض)
  const kp = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
  KP.registerPublic('test', kp.publicKey.export({ type: 'spki', format: 'pem' }));

  // مستند تشغيلي حقيقي
  fs.mkdirSync(SRC_FILES, { recursive: true });
  fs.writeFileSync(path.join(SRC_FILES, 'doc.txt'), 'x'.repeat(2048));

  // ---------- ١) المصادر موجودة = status ok ----------
  const b1 = await AM.build('test', { srcDb: SRC_DB, srcFiles: SRC_FILES, srcApps: APPS_MISSING });
  ok('نسخة ١: طلعت', b1 && b1.ok === true, b1 && (b1.error || b1.name));
  ok('نسخة ١: الحالة ok', b1 && b1.status === 'ok', b1 && b1.status);
  ok('نسخة ١: مفيش مصدر متوقع غايب', b1 && Array.isArray(b1.missing) && b1.missing.length === 0, b1 && b1.missing);
  const src1 = (b1 && b1.sources) || [];
  ok('نسخة ١: المصادر مسجّلة بالحالة', src1.length === 3 && src1.every((x) => typeof x.present === 'boolean' && x.path), src1.map((x) => x.name + ':' + x.present).join(','));
  ok('نسخة ١: files موجود ومقروء', src1.some((x) => x.name === 'files' && x.present === true && x.bytes >= 2048), src1.filter((x) => x.name === 'files'));
  ok('نسخة ١: apps اختياري وغايبه مش نقص', src1.some((x) => x.name === 'apps' && x.optional === true && x.present === false) && b1.status === 'ok', src1.filter((x) => x.name === 'apps'));

  // ---------- ٢) المصدر المتوقع اختفى = INCOMPLETE ----------
  fs.rmSync(SRC_FILES, { recursive: true, force: true });
  const b2 = await AM.build('test', { srcDb: SRC_DB, srcFiles: SRC_FILES, srcApps: APPS_MISSING });
  ok('نسخة ٢: طلعت برضه (مش فشل)', b2 && b2.ok === true, b2 && (b2.error || b2.name));
  ok('نسخة ٢: الحالة بقت INCOMPLETE', b2 && b2.status === 'INCOMPLETE', b2 && b2.status);
  ok('نسخة ٢: المصدر الغايب مسمّى', b2 && Array.isArray(b2.missing) && b2.missing.indexOf('files') >= 0, b2 && b2.missing);
  ok('نسخة ٢: files اتسجل present=false', (b2 && b2.sources || []).some((x) => x.name === 'files' && x.present === false), (b2 && b2.sources || []).filter((x) => x.name === 'files'));

  // ---------- ٣) الحالة والسبب مكتوبين في latest.json ----------
  const meta = JSON.parse(fs.readFileSync(LATEST, 'utf8'));
  ok('latest.json: status=INCOMPLETE', meta.status === 'INCOMPLETE', meta.status);
  ok('latest.json: فيه قايمة sources كاملة', Array.isArray(meta.sources) && meta.sources.length === 3, meta.sources && meta.sources.length);
  ok('latest.json: missing فيها files', (meta.missing || []).indexOf('files') >= 0, meta.missing);

  // ---------- ٤) سطر SOURCE_MISSING في اللوج ----------
  let lines = [];
  try { lines = fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch (e) { lines = []; }
  const miss = lines.filter((x) => x.source_missing && (x.source_missing || []).indexOf('files') >= 0);
  ok('اللوج: سطر SOURCE_MISSING اتكتب', miss.length === 1, lines.length);
  ok('اللوج: السطر بيقول INCOMPLETE', miss[0] && miss[0].status === 'INCOMPLETE', miss[0] && miss[0].status);
  ok('اللوج: السطر مابيتحسبش نسخة (مفيش bytes)', miss[0] && miss[0].bytes === undefined, miss[0] && miss[0].bytes);

  // ---------- ٥) النسخة موجودة على القرص (البناء مش بيتوقف) ----------
  // ملاحظة: اسم الأرشيف بالدقيقة (dz-<يوم>-<ساعةدقيقة>)، فالنسختين في نفس الدقيقة بياخدوا نفس
  // الاسم والتانية بتكتب فوق الأولى — ده سلوك قديم مش من البند ده، والفحص هنا إن النسخة موجودة.
  const files = fs.readdirSync(path.join(D.DATA_DIR, 'backups-archive')).filter((f) => /\.dzbk$/.test(f));
  ok('القرص: النسخة الأخيرة موجودة ومطابقة للـlatest', files.length >= 1 && files.indexOf(meta.name) >= 0, { files, latest: meta.name });

  cleanup();
  if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); process.exit(1); }
  console.log('✓ ' + pass + ' فحص ناجح — BACKUP-SILENT-SOURCE-SKIP');
  process.exit(0);
})().catch((e) => { cleanup(); console.error('✗ استثناء: ' + String((e && e.stack) || e)); process.exit(1); });
