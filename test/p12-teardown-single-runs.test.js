'use strict';
// p12-teardown-single-runs.test.js — بند الشيت TEARDOWN-SINGLE-RUNS (P12)
// البند: ١٠٠+ مجلد على القرص من تشغيل تيستات فردية — run-all بيعمل teardown للي بيعمله هو بس.
// القياس: بناخد صورة للمجلدات قبل، بنشغّل تيست واحد بيقوم دريل (في عملية لوحدها)، وبنشوف
// ساب وراه مجلد ولا لأ. التيست الفردي المفروض ينضّف وراه زي ما run-all بيعمل.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };
const HOME = os.homedir();
const snap = () => new Set(fs.readdirSync(HOME).filter((n) => /^\.dz-/.test(n)));
const before = snap();
const t0 = Date.now();
spawnSync(process.execPath, [path.join('test', 'p12-credit-cap-4-checks.test.js')], { cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 90000 });
const after = snap();
const added = [...after].filter((n) => !before.has(n));
console.log('   تيست فردي واحد (credit-cap) — مجلدات جديدة: ' + added.length + ' — الوقت ' + (Date.now() - t0) + 'ms' + (added.length ? ' → ' + added.slice(0, 3).join(', ') : ''));
ok(added.length === 0, '١) التيست الفردي اللي بينضّف بنفسه مابيسيبش مجلد (شاهد إن التنضيف ممكن)', added);
const total = after.size;
console.log('   إجمالي مجلدات .dz-* في الهوم: ' + total);
ok(total < 50, '٢) عدد مجلدات الدريل في الهوم تحت ٥٠ — العدد الحقيقي ' + total + ' (تراكم تشغيلات فردية)', total);

console.log('\np12-teardown-single-runs: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
