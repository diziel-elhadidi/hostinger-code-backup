'use strict';
// test/env-dir-naming.test.js — TEST-ENV-DIR-NAMING (2026-12-25)
//
// العيب: الحارس (envguard) كان بيقبل مجلدات التيست اللي اسمها يبدأ `dz-test-` بس.
// تيستات قديمة (payments-idem) بتعمل مجلدها بـmkdtemp باسم `pi-test-` جوه الهوم
// ومابتكتبش ملف `.drill`، فكانت **مبتقلعش خالص** في بيئة نضيفة — والحل الوحيد كان
// تعديل التيست، وده مرفوض: التيست اللي بيتعدّل عشان يعدّي مش دليل.
//
// الإصلاح: قايمة أسماء رسمية (`dz-test-` · `pi-test-`) في الحارس نفسه:
//   - تحت /tmp: مقبولة (معزولة)؛ و`dz-test-*` لسه مطلوب معاها `.drill` زي ما هي.
//   - بره /tmp: مقبولة بالاسم الرسمي بس، وبشرط ما تكونش جذر برود ولا جوه شجرة الكود.
//   - الكتابة على برود في وضع drill لسه مرفوضة في assertNotProdWrite (مفيش توسيع هناك).
//
// الدليل الأقوى هنا: التيست الحقيقي `test/payments-idem.js` بيتشغّل **من غير أي تعديل**.
//
//   node test/env-dir-naming.test.js

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const G = require('../envguard');
const ROOT = path.join(__dirname, '..');
const tmp = fs.realpathSync(os.tmpdir());

const mk = (dir, drill) => { fs.mkdirSync(dir, { recursive: true }); if (drill) fs.writeFileSync(path.join(dir, '.drill'), ''); return dir; };
const clean = (d) => { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) {} };

// ١) dz-test-* : زي ما هي — .drill مطلوب تحت /tmp
const d1 = mk(path.join(tmp, 'dz-test-naming-' + process.pid), false);
const d2 = mk(path.join(tmp, 'dz-test-naming-' + process.pid + '-d'), true);
ok(G.isDrillDir(d1) === false, 'TEST-ENV-DIR-NAMING: dz-test-* من غير .drill لسه مرفوض');
ok(G.isDrillDir(d2) === true, 'TEST-ENV-DIR-NAMING: dz-test-* مع .drill مقبول');

// ٢) pi-test-* : الاسم الرسمي الجديد — مقبول تحت /tmp من غير علامة
const d3 = mk(path.join(tmp, 'pi-test-naming-' + process.pid), false);
ok(G.isDrillDir(d3) === true, 'TEST-ENV-DIR-NAMING: pi-test-* تحت /tmp مقبول من غير .drill');

// ٣) اسم مش في القايمة: لسه مرفوض (التوسيع بالاسم الرسمي مش أي اسم)
const d4 = mk(path.join(tmp, 'random-test-' + process.pid), true);
ok(G.isDrillDir(d4) === false, 'TEST-ENV-DIR-NAMING: اسم غير مسجّل لسه مرفوض حتى مع .drill');

// ٤) جوه شجرة الكود: مرفوض مهما كان الاسم
const d5 = mk(path.join(ROOT, 'pi-test-naming-' + process.pid), false);
ok(G.isDrillDir(d5) === false, 'TEST-ENV-DIR-NAMING: مجلد باسم رسمي جوه شجرة الكود مرفوض');

// ٥) جذر برود: مرفوض
ok(G.isDrillDir('/home/u203575446/ops-data') === false, 'TEST-ENV-DIR-NAMING: جذر برود مرفوض');

// ٦) assertBoot على مجلد pi-test- بيعدّي ويعلّم drill
let booted = false, threw = null;
try { G.assertBoot(d3, ROOT); booted = true; } catch (e) { threw = e; }
ok(booted === true && process.env.DIZIEL_DRILL === '1', 'TEST-ENV-DIR-NAMING: assertBoot على pi-test- بيقلع في وضع drill', threw && threw.message);

// ٧) الدليل الأقوى: التيست الحقيقي بيتشغّل من غير تعديل
let out = '';
try {
  out = cp.execFileSync(process.execPath, [path.join(ROOT, 'test', 'payments-idem.js')], {
    cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 90000,
    env: Object.assign({}, process.env, { DATA_DIR: '' }),
  });
} catch (e) { out = String((e.stdout || '') + (e.stderr || '')); }
ok(/PASS 9/.test(out), 'TEST-ENV-DIR-NAMING: test/payments-idem.js بيعدّي من غير أي تعديل (PASS 9)', out.split('\n').filter((l) => /PASS|ENV GUARD|Error/.test(l)).slice(0, 3));

[d1, d2, d3, d4, d5].forEach(clean);
console.log('\nTEST-ENV-DIR-NAMING: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exitCode = fail ? 1 : 0;
