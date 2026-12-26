'use strict';
// ============================================================================
// test/deploy-server-parity-1226.test.js — قرار محمد 263318277 (٢٦ ديسمبر ٢٠٢٦):
//   سكربت النشر في الريبو بقى أساسه نسخة السيرفر اللي بتشتغل فعليًا + ٣ إضافات بس.
//   التيست ده بيحرس إن البوابات المهمة اللي في نسخة السيرفر فضلت موجودة بعد الإضافات
//   (ماتشالتش في إعادة البناء): بوابة النصوص · الفحص الحي بلا سقف مسؤولية ·
//   فاصل إعادة التشغيل · تعريف ملفات التشغيل RUNTIME_RE.
//   node test/deploy-server-parity-1226.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'ops-tools', 'deploy.sh'), 'utf8');

ok(/GATE_TEXTS_OK/.test(src) && /ABORT_GATE_TEXTS/.test(src), 'بوابة النصوص GATE_TEXTS لسه موجودة (نجاح + إجهاض)');
ok(/tools\/gate-tests\.js/.test(src), 'بينادي tools/gate-tests.js من الكوميت الهدف');
ok(/tools\/live-no-cap\.js/.test(src) && /LIVE_NO_CAP_HITS/.test(src), 'الفحص الحي live-no-cap لسه موجود');
ok(/RESTART_GAP_EARLY/.test(src), 'فاصل إعادة التشغيل RESTART_GAP_EARLY لسه موجود');
ok(/RUNTIME_RE=/.test(src), 'تعريف ملفات التشغيل RUNTIME_RE لسه موجود');
ok(/require-gate\.js/.test(src), 'بوابة require قبل اللمس لسه موجودة');
ok(/DISK_REQUIRE_OK/.test(src) && /ABORT_DISK_REQUIRE/.test(src), 'فحص القرص لسه موجود (نجاح + إجهاض)');
ok(/PREFLIGHT_/.test(src), 'فحص preflight لسه موجود');

console.log('\nDEPLOY-SERVER-PARITY: ' + (fail ? 'FAILED ' + fail : 'ALL PASS ' + pass));
process.exit(fail ? 1 : 0);
