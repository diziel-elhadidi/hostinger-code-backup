'use strict';
// ============================================================================
// DRIVER-SWAP-MESSAGE-ACTIONABLE — رسالة رفض الإسناد لازم تدّي مخرج موجود في الشاشة
//
// العيب (١ يناير ٢٠٢٧): إعادة إسناد سواق على نقلة جارية بتترفض برسالة «اختار عربية تانية»
// وفورم النقلة مفيهوش حقل عربية. الرسالة كانت بتطلب فعل مش متاح.
// الحارس: الرسالة بتسمّي العربية وبتقول المسار الصح (ملف العربية في شاشة الأسطول).
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-licmsg-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const D = require('../db');
const LG = require('../licgate');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
ins('parties', { code: 'C-LG', name: 'عميل الرخصة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'TR-2938', head_plate: 'TR-2938', status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', is_test: 0 });
D.bump();

let err = null;
try { LG.assert({ code: 'OP-LG-1', truck: 'TR-2938', client: 'C-LG' }); } catch (e) { err = e; }
ok(!!err, '١) نقلة بعربية من غير تأمين بتترفض', err && err.message);
const m = String((err && err.message) || '');
ok(/TR-2938/.test(m), '٢) الرسالة بتسمّي العربية', m.slice(0, 200));
ok(!/اختار ناقل\/عربية تانية/.test(m), '٢) ومش بتطلب حقل مش موجود في الفورم', m.slice(0, 200));
ok(/شاشة الأسطول/.test(m), '٢) وبتقول المسار الصح (ملف العربية في شاشة الأسطول)', m.slice(0, 240));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
