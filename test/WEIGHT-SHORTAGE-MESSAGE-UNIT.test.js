'use strict';
// ============================================================================
// WEIGHT-SHORTAGE-MESSAGE-UNIT — رسالة عجز الوزن بالوحدة الصح (كيلوجرام)
//
// العيب (١ يناير ٢٠٢٧): weightdeficit.js كان بيقول «عجز وزن 20 طن» لعجز 20 **كجم**.
// operations.load_weight بالكيلو: صف التيست OP-2027-002 فيه load_weight=15000 وunload_weight=14980
// وtons=14.98، وportal.js:793 بيسمّي نفس القيمة weight_kg، وweighmatch بيكتبها من صافي تذاكر
// الميزان بالكيلو. فالرسالة كانت بتضخّم الرقم ١٠٠٠ مرة.
//
// الحارس: العجز الصغير يتكتب «كجم»، والكبير يتحوّل «طن»، والرقم الصح في الحالتين.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-wdef-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const D = require('../db');
const WD = require('../weightdeficit');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const now = new Date().toISOString();
// بنمسك نص الإشعار من الدالة نفسها (الجدول ممكن ميكونش فيه مستلمين في قاعدة فاضية)
const NT = require('../notify');
let captured = '';
const _origNotify = NT.notify;
NT.notify = (ids, n) => { captured = String((n && n.body) || ''); return _origNotify ? _origNotify(ids, n) : null; };
const bodyOf = () => captured;

// عجز ٢٠ كجم على نقلة ١٥ طن (نفس أرقام صف التيست الحقيقي)
ins('operations', { code: 'OP-WD-1', status: 'تم التسليم', client: 'C-WD', load_weight: 15000, unload_weight: 14980, weigh_tol: 0.005, created_at: now });
D.bump();
const r1 = WD.check('OP-WD-1', 'test');
const b1 = bodyOf();
ok(r1 && r1.alert === true && r1.diff === 20, '١) العجز اتقرا ٢٠ (كجم) مش ٢٠ ألف', { alert: r1 && r1.alert, diff: r1 && r1.diff });
ok(/20 كجم/.test(b1), '١) الرسالة بتقول ٢٠ كجم', b1);
ok(!/20 طن/.test(b1), '١) ومش بتقول ٢٠ طن (الغلط القديم)', b1);
ok(/المسموح \d+ كجم/.test(b1) && !/المسموح \d+ طن/.test(b1), '١) المسموح مكتوب بالكيلو كمان', b1);

// عجز كبير: ٣٠٠٠ كجم ⇒ ٣ طن
ins('operations', { code: 'OP-WD-2', status: 'تم التسليم', client: 'C-WD', load_weight: 20000, unload_weight: 17000, weigh_tol: 0.005, created_at: now });
D.bump();
const r2 = WD.check('OP-WD-2', 'test');
const b2 = bodyOf();
ok(r2 && r2.alert === true && r2.diff === 3000, '٢) العجز الكبير اتقرا ٣٠٠٠', r2 && r2.diff);
ok(/3 طن/.test(b2), '٢) العجز الكبير بيتكتب بالطن (٣ طن)', b2);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
