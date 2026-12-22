'use strict';
// test/uj-perf-dead.test.js — UJ-PERF-DEAD: مسح ٢٤ تعريف ميت من public/app.js.
// الميت هنا = الاسم بيظهر مرة واحدة بس في الشجرة كلها (تعريفه) — مفيش نداء ولا إشارة
// في app.js ولا في private/ ولا في HTML ولا في أي سكربت تاني.
// بيفشل على الكود القديم (الأسماء موجودة) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const DEAD = ['browserLang', 'loadAllRows', 'ocISO', 'BK_WEAK', 'TRANSPORT_TYPES', 'TRUCK_DESCS',
  'apprBadge', 'bookBox', 'convertLead', 'cpScnModal', 'matchDialog', 'mdHl', 'parseCSV', 'playBtn',
  'portalPlacesPane', 'salesFlow', 'showHistory', 'signupSteps', 'stepsRoad', 'timelineBox',
  'transportPicker', 'truckSvg', 'waIconBtn', 'apkBtn'];
// أسماء اتفحصت وطلعت حية — ممنوع تتمسح
const ALIVE = ['voidWht', 'dzScan', 'pwScan', 'sndHello', 'liveMap', 'PAY_METHODS', 'SSR_FAQ'];

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const has = (n) => new RegExp('(?<![A-Za-z0-9_$])' + n + '(?![A-Za-z0-9_$])').test(APP);

for (const n of DEAD) ok(!has(n), 'اتشال: ' + n);
for (const n of ALIVE) ok(has(n), 'اتساب (حي): ' + n);

const chk = spawnSync(process.execPath, ['--check', path.join(ROOT, 'public', 'app.js')], { encoding: 'utf8' });
ok(chk.status === 0, 'app.js لسه سليم (node --check)', (chk.stderr || '').slice(0, 200));

// الملف لسه فيه المحرك والشاشات الأساسية
ok(/const L10N = \{/.test(APP) && /function route\(/.test(APP) && /const NAV_GROUPS/.test(APP), 'المحرك والراوتر والقايمة موجودين');

console.log('\nuj-perf-dead: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
