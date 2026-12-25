'use strict';
// ============================================================================
// مسار المراحل: فشل قراءة stage_events_on = منع + سطر في السجل (أمر main ٢٠٢٦-١٢-٢٣)
// قبل: أي خطأ قراءة كان بيرجّع false (يعني «مش على المسار الجديد») ⇒ النقلة تتقدم
// من المسار القديم ومتطلبات المسار الجديد (صور · عداد · تسلسل) تتخطى بهدوء.
//   node test/stage-path-fail-closed.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const DIR = path.join('/tmp', 'dz-stagepath-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;

const dbP = require.resolve('../db');
require.cache[dbP] = { id: dbP, filename: dbP, loaded: true, exports: { db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} }, getSettings: () => ({}), now: () => '2026-12-23T05:00:00Z' } };
// driver-stage-events.js بيجرّ وحدة weighmatch عند التحميل — بنستبدلها بستَب عشان الاختبار
// ما يحتاجش قاعدة كاملة (weighmatch نفسها مش موضع الاختبار ده).
const wmP = require.resolve('../weighmatch');
require.cache[wmP] = { id: wmP, filename: wmP, loaded: true, exports: { TOL_MAX: 0.05 } };
const DSE = require('../driver-stage-events');
const fbFile = require('../auditfail').file();

const okDb = { prepare: () => ({ get: () => ({ stage_events_on: 1 }) }) };
const legacyDb = { prepare: () => ({ get: () => ({ stage_events_on: 0 }) }) };
const brokenDb = { prepare: () => { throw new Error('no such column: stage_events_on'); } };

ok(DSE.isActive(okDb, 'OP-1') === true, 'stage_events_on=1 ⇒ المسار الجديد نشط');
ok(DSE.isActive(legacyDb, 'OP-1') === false, 'stage_events_on=0 ⇒ المسار القديم (زي ما هي)');
fs.rmSync(fbFile, { force: true });
ok(DSE.isActive(brokenDb, 'OP-9') === true, 'فشل قراءة العمود ⇒ المسار الجديد (منع) — مش القديم');
ok(fs.existsSync(fbFile) && fs.readFileSync(fbFile, 'utf8').includes('stage_path_read_failed'), 'الفشل اتكتب في audit-fallback.log — مش صمت');
const DRV = R('driver.js');
ok(/let _act = true; try \{ _act = require\('\.\/driver-stage-events'\)\.isActive\(D\.db, cur\.code\); \} catch \(e2\) \{ _act = true;/.test(DRV), 'مسار driver/status: فشل الفحص = منع (مش تقديم المرحلة)');
ok(!/if \(require\('\.\/driver-stage-events'\)\.isActive\(D\.db, cur\.code\)\) return send\(res, 409[^\n]*\} catch \(e\) \{\} \}/.test(DRV), 'الـcatch الفاضي اللي كان بيبلع الفحص اتشال');
fs.rmSync(DIR, { recursive: true, force: true });
console.log('\n' + (fails ? ('✗ ' + fails + ' فشل من ' + checks) : ('✓ كل الـ' + checks + ' فحص عدّوا')));
process.exit(fails ? 1 : 0);
