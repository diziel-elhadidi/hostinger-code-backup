'use strict';
// ============================================================================
// test/deploy-main-ff-after-verify-1226.test.js — قرار محمد 263318277 (٢٦ ديسمبر ٢٠٢٦):
//   دفع main (مرآة فرع النشر) بيتأخر لحد ما التحقق يعدّي (VOK=1) — مش بيحصل
//   لما النشر يفشل. الفحص: بوابة VOK موجودة قبل بلوك MAIN_FF، والدفع نفسه بعدها.
//   node test/deploy-main-ff-after-verify-1226.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'ops-tools', 'deploy.sh'), 'utf8');

const pushIdx = src.indexOf('push -q bk "$TARGET:refs/heads/main"');
const okIdx = src.indexOf('log "DEPLOY_OK $SHORT"');
const guardIdx = src.indexOf('if [ "${VOK:-0}" != 1 ]');
const deferIdx = src.indexOf('MAIN_FF_DEFERRED');

ok(pushIdx > 0, 'سطر دفع main موجود');
ok(okIdx > 0, 'سطر DEPLOY_OK موجود');
ok(guardIdx > 0 && deferIdx > 0, 'فيه بوابة VOK قبل بلوك دفع main (MAIN_FF_DEFERRED)');
ok(guardIdx > 0 && pushIdx > guardIdx, 'الدفع جوه/بعد بوابة VOK، مش قبلها');
ok(okIdx > 0 && pushIdx > okIdx, 'الدفع بعد سطر DEPLOY_OK في الترتيب');
ok(/RESTART_FAILED — رجوع[\s\S]*exit 1/.test(src), 'مسار فشل الريسارت لسه بيخرج قبل أي دفع');

console.log('\nDEPLOY-MAIN-FF-AFTER-VERIFY: ' + (fail ? 'FAILED ' + fail : 'ALL PASS ' + pass));
process.exit(fail ? 1 : 0);
