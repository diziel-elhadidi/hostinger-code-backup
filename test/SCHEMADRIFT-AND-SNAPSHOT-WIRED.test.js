'use strict';
// ============================================================================
// SCHEMADRIFT-AND-SNAPSHOT-WIRED.test.js — أداتين كانتا مكتوبتين ومحدش بيشغّلهم:
//   • schemadrift.js   — فحص انحراف المخطط اليومي (قسم الأمن والـIT). التوصيل: nightly.js (مرة/يوم).
//   • ops/snapshot-retention.js — سياسة الاحتفاظ بنسخ النشر. التوصيل: ops/deploy-guarded.sh بعد نجاح النشر.
//   الفحص بيقيس (١) إن الفحص بيكتشف انحراف فعلي على قاعدة حقيقية، (٢) إن الاحتفاظ بيمسح اللي موجود في
//   git وبيسيب اللي مش موجود، (٣) إن الاتنين متوصلين في المكان الصح.
//   التشغيل: node test/SCHEMADRIFT-AND-SNAPSHOT-WIRED.test.js
// ============================================================================
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + String(x).slice(0, 240) : ''))); };

// ---------- أ) انحراف المخطط ----------
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'drift-'));
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
const egPath = require.resolve('../envguard');
require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, children: [], paths: [], exports: {
  ROOTS: {}, assertBoot: () => ({ ok: true }), assertNotProdWrite: () => true, drillActive: () => false,
  isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
  check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
} };
const D = require('../db');
const SD = require('../schemadrift');

let r0 = null;
try { r0 = SD.check(); } catch (e) { r0 = { err: e.message }; }
t('١) فحص الانحراف بيشتغل على قاعدة حقيقية وبيقيس', !!r0 && typeof r0.total === 'number' && /^SCHEMADRIFT db=/.test(String((r0.lines || [])[0])), r0 && (r0.err || (r0.lines || [])[0]));
const before = r0 && r0.total;
try { D.db.exec('DROP TABLE IF EXISTS "offers"'); } catch (e) {}
let r1 = null;
try { r1 = SD.check(); } catch (e) { r1 = { err: e.message }; }
t('٢) جدول ناقص ⇒ الفحص بيكتشف انحراف (العدد زاد)', !!r1 && typeof r1.total === 'number' && r1.total > before, { before, after: r1 && r1.total });
t('٣) الفحص بيرجّع أسماء الناقص (تفاصيل مش رقم بس)', !!r1 && Array.isArray(r1.miss && r1.miss.table) && r1.miss.table.length > 0, r1 && r1.miss && r1.miss.table);

// التوصيل اليومي
const nightly = fs.readFileSync(path.join(ROOT, 'nightly.js'), 'utf8');
t('٤) nightly.js بيشغّل الفحص مرة في اليوم (مرتبط بيوم القاهرة)', /SCHEMADRIFT-DAILY/.test(nightly) && /driftDay !== _dd/.test(nightly) && /require\('\.\/schemadrift'\)\.check\(\)/.test(nightly));
t('٥) الفحص نفسه ملفوف بـtry (خطأه مايوقفش النسخة الليلية)', /try \{\s*\n\s*const _dr = require\('\.\/schemadrift'\)\.check\(\);/.test(nightly) || /try \{[^}]*schemadrift/.test(nightly));

// ---------- ب) الاحتفاظ بنسخ النشر ----------
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-'));
const REPO = path.join(T, 'repo'), SNAPS = path.join(T, 'deploys'), LOG = path.join(T, 'ret.log');
fs.mkdirSync(REPO, { recursive: true }); fs.mkdirSync(SNAPS, { recursive: true });
fs.writeFileSync(path.join(REPO, 'kept.txt'), 'same bytes\n');
const g = (a) => spawnSync('git', a, { cwd: REPO, encoding: 'utf8' });
g(['init', '-q']); g(['add', '.']); g(['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'init']);
// نسخة كل ملفاتها موجودة في git
const A = path.join(SNAPS, 'snap-A'); fs.mkdirSync(A);
fs.writeFileSync(path.join(A, 'kept.txt'), 'same bytes\n');
// نسخة فيها ملف مش موجود في git
const B = path.join(SNAPS, 'snap-B'); fs.mkdirSync(B);
fs.writeFileSync(path.join(B, 'random.txt'), 'not in git at all\n');
const r = spawnSync(process.execPath, [path.join(ROOT, 'ops', 'snapshot-retention.js'), '--dry-run', '--max-age-days', '0', '--max-count', '0'],
  { env: Object.assign({}, process.env, { SNAP_DIR: SNAPS, SNAP_REPO: REPO, SNAP_LOG: LOG }), encoding: 'utf8' });
const out = (r.stdout || '') + (r.stderr || '');
t('٦) الاحتفاظ بيمسح النسخة اللي كل ملفاتها في git (WOULD_REMOVE)', /WOULD_REMOVE snap-A/.test(out), out.slice(0, 200));
t('٧) وبيسيب النسخة اللي فيها ملف مش في git (KEPT)', /KEPT snap-B/.test(out) && !/WOULD_REMOVE snap-B/.test(out), out.slice(0, 200));
t('٨) DRY_RUN مابيمسحش من القرص فعلًا', fs.existsSync(A) && fs.existsSync(B));
// التوصيل بعد النشر
const dg = fs.readFileSync(path.join(ROOT, 'ops', 'deploy-guarded.sh'), 'utf8');
t('٩) deploy-guarded.sh بينادي الاحتفاظ بعد نجاح النشر', /SNAP_RETENTION:-on/.test(dg) && /snapshot-retention\.js/.test(dg) && dg.indexOf('snapshot-retention.js') < dg.indexOf('DEPLOY_OK commit='));
t('١٠) وبينفع يتوقف بـSNAP_RETENTION=off', /SNAP_RETENTION:-on\}" != "off"/.test(dg));

fs.rmSync(DIR, { recursive: true, force: true }); fs.rmSync(T, { recursive: true, force: true });
console.log('\nSCHEMADRIFT-AND-SNAPSHOT-WIRED: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
