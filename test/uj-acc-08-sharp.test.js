'use strict';
// test/uj-acc-08-sharp.test.js — UJ-ACC-08 (دليل أحدّ)
// البند: بوابة مستندات الإقفال (closedocs) جزء من الإقفال المالي — لازم تقفل افتراضيًا (block)
// زي بوابة التعاقد، مش تفضل تحذير. والإعداد الصريح لسه بيتحترم.
// الأب: 9935382e^ (HARD = { contractgate: 'block' } بس) · البناء: 9935382e.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-acc08-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const WG = require('../warngate');
ok(typeof WG.mode === 'function', 'warngate.mode موجود');
ok(WG.mode('closedocs') === 'block', 'بوابة مستندات الإقفال بتقفل افتراضيًا (block) من غير أي إعداد', WG.mode('closedocs'));
ok(WG.mode('contractgate') === 'block', 'بوابة التعاقد لسه block (مفيش تراجع)', WG.mode('contractgate'));

D.setSetting('closedocs_gate_mode', 'warn');
ok(WG.mode('closedocs') === 'warn', 'الإعداد الصريح بيتحترم (warn)', WG.mode('closedocs'));

console.log('\nUJ-ACC-08: ' + pass + ' passed, ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
