'use strict';
// test/truck-photos-gate.test.js — UJ-OWNER-13-4: مفتاح «صور العربية إجبارية» بقى بيتحفظ من الشاشة (UJ-SET-01)،
// والبوابة اللي approve.js بيناديها بتمنع الاعتماد لما الصور ناقصة والمفتاح مفتوح.
const path = require('node:path'); const fs = require('node:fs');
const DIR = process.env.TPG_DIR || path.join(require('node:os').homedir(), '.dz-test-truckphotos');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const TP = require('../truckphotos');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x  ' + l + (x ? ' — ' + x : '')); } };
const code = 'QA-TRK-GATE';
try { D.db.prepare("INSERT INTO trucks(code,head_plate,status) VALUES(?,?,?)").run(code, 'ق ط 1234', 'جديد'); } catch (e) { try { D.db.prepare("INSERT INTO trucks(code) VALUES(?)").run(code); } catch (e2) {} }
ok(TP.enforce() === false, 'المفتاح مقفول افتراضيًا');
let g = TP.approvalGate('trucks', code);
ok(g.ok === false && g.missing_keys.length === 5, 'من غير صور: البوابة بترفض و٥ صور ناقصة', JSON.stringify(g.missing_keys));
ok(g.enforce === false, 'من غير المفتاح: enforce=false');
D.setSetting('truck_photos_required', true);
ok(TP.enforce() === true, 'بعد الحفظ: المفتاح مفتوح (enforce=true)');
g = TP.approvalGate('trucks', code);
ok(g.ok === false && g.enforce === true && /صور/.test(g.why), 'المفتاح مفتوح + صور ناقصة → رفض برسالة صور', g.why);
console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
