'use strict';
// test/move-gate-sharp.test.js — MOVE-GATE (دليل أحدّ)
// الحسم: نقلة «ملغاة» = مقفولة في الفحص (زي payoutgate)، والحارس بيمرّرها برسالتها
// («النقلة ملغاة — مفيش تحرك عليها») مش برسالة «ناقص ديبوزيت».
// الأب: f9798dc^ (الفحص بيرجّع ok:true لملغاة) · البناء: f9798dc.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-movegate-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db');
D.setSetting('move_pay_gate_mode', 'block');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

let PG = null; try { PG = require('../paygate'); } catch (e) { PG = null; }
ok(!!PG, 'paygate موجود');
if (!PG) { console.log('\nMOVE-GATE: ' + pass + ' passed, ' + fail + ' failed'); process.exit(1); }

const comp = { maps: { ops: new Map([
  ['OP-CAN', { code: 'OP-CAN', status: 'ملغاة', client_price: 10000, c_class: 'فرد', c_cur: 'جنيه' }],
  ['OP-LIVE', { code: 'OP-LIVE', status: 'تم التحميل', client_price: 10000, c_class: 'فرد', c_cur: 'جنيه' }],
]) } };

const r = PG.checkMove('OP-CAN', comp);
ok(r && r.ok === false, 'checkMove على نقلة ملغاة = مقفول (ok:false)', r);
ok(r && r.why === 'CANCELED', 'سبب القفل CANCELED مش «ناقص ديبوزيت»', r && r.why);

const g = PG.guardMove('OP-CAN', { username: 'ops_sharp', name: 'تشغيل' }, null, comp);
ok(g && g.ok === true && g.why === 'CANCELED', 'guardMove بيمرّر الملغاة (مفيش تحرك أصلًا) بلا منع', g);
ok(/ملغاة/.test(String((g && g.note) || '')), 'الحارس بيرجّع رسالة «ملغاة» مش رسالة ديبوزيت', g && g.note);

const live = PG.checkMove('OP-LIVE', comp);
ok(live && live.ok === false && live.why !== 'CANCELED', 'نقلة شغالة ناقصة العربون لسه مقفولة بسبب الديبوزيت', live && live.why);

console.log('\nMOVE-GATE: ' + pass + ' passed, ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
