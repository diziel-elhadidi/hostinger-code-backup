'use strict';
// ============================================================================
// test/run-all-nested-lock.behavior.test.js — RUN-ALL-NESTED-LOCK (بند ١٠)
//   العيب: قفل test/run-all.js كان بمسار ثابت جوّه شجرة واحدة، ومفيش أي وضع تصدير
//   ولا مهلة — فتشغيل تاني في نفس الوقت (أو نسخة تانية من الكود) كان بيدمّر الأول،
//   ومفيش طريقة تقيس سلوك القفل من غير ما تشغّل الـ٧٣٠ ملف كلهم.
//   اللي بيتقاس: مسار القفل اللي الرانر بيستخدمه فعلًا (بيتقري من البيئة) وحكم القفل
//   على ران حي/ساكت — قيم بيرجّعها الكود، مش وجود دالة.
//   node test/run-all-nested-lock.behavior.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-lock-'));
const LP = path.join(TMP, 'custom.lock');

// ١) الرانر بياخد مسار القفل من البيئة (وضع التصدير: مفيش تشغيل لسويت)
const child = spawnSync(process.execPath, ['-e',
  'process.env.RUN_ALL_EXPORT_ONLY="1";const m=require(' + JSON.stringify(path.join(__dirname, 'run-all.js')) + ');' +
  'console.log(JSON.stringify({lock:m.LOCK_PATH||null,hasSummary:typeof m.summaryLine}));'],
  { env: Object.assign({}, process.env, { RUN_ALL_LOCK_PATH: LP, RUN_ALL_EXPORT_ONLY: '1' }), timeout: 15000, encoding: 'utf8' });
let got = null; try { got = JSON.parse(String(child.stdout || '').trim().split('\n').pop()); } catch (e) { got = null; }
ok(!!got && got.lock === LP, 'RUN-ALL-NESTED-LOCK: مسار القفل بيتقري من RUN_ALL_LOCK_PATH', got ? got.lock : ('no json; status=' + child.status + ' signal=' + child.signal));
ok(!!got && got.hasSummary === 'function', 'RUN-ALL-NESTED-LOCK: وضع التصدير بيرجّع الملخص من غير تشغيل السويت', got ? got.hasSummary : 'n/a');

// ٢) حكم القفل: ران حي بضربات قلب حديثة = مش مسروق · ساكت ٩٠ دقيقة = مسروق
process.env.RUN_ALL_EXPORT_ONLY = '1';   // مفيش تشغيل للسويت في العملية دي
const RA = (() => { try { return require('./run-all.js'); } catch (e) { return null; } })();
if (RA && typeof RA.lockVerdict === 'function') {
  const live = RA.lockVerdict({ pid: process.pid, heartbeat_ms: Date.now() - 60 * 1000, started_ms: Date.now() - 60 * 1000 });
  ok(live && live.stale === false, 'RUN-ALL-NESTED-LOCK: قفل ران حي (نبض قبل دقيقة) مش بيتسرق', live);
  const idle = RA.lockVerdict({ pid: process.pid, heartbeat_ms: Date.now() - 90 * 60 * 1000, started_ms: Date.now() - 90 * 60 * 1000 });
  ok(idle && idle.stale === true && idle.why === 'idle', 'RUN-ALL-NESTED-LOCK: قفل ساكت ٩٠ دقيقة بيتسرق (why=idle)', idle);
} else {
  ok(false, 'RUN-ALL-NESTED-LOCK: حكم القفل متاح للقياس', 'مفيش');
}

console.log('\n' + (fail ? 'FAILED: ' + fail + ' فشل · ' + pass + ' نجح' : 'PASSED: ' + pass + ' فحص'));
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
