'use strict';
// ============================================================================
// WEIGHT-IMPLAUSIBLE-THRESHOLD — عتبة «الفرق غير المنطقي» بالكيلو
//
// قرار محمد ١ يناير ٢٠٢٧: compute.js:577 كان `Math.max(5, 0.5*load)` والعمود بالكيلو،
// فالعتبة الدنيا كانت ٥ **كجم** بدل ٥ طن ⇒ الكشف كان مخفّف ١٠٠٠ مرة. بقت ٥٠٠٠ كجم.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-wimpl-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const D = require('../db');
const K = require('../compute');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const now = new Date().toISOString();
ins('parties', { code: 'C-WI', name: 'عميل الوزن', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'TK-WI', head_plate: 'TK-WI', status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', is_test: 0 });
const mk = (code, load, unload) => ins('operations', { code, client: 'C-WI', truck: 'TK-WI', status: 'تم التسليم', load_weight: load, unload_weight: unload, start_date: now.slice(0, 10), delivery_date: now.slice(0, 10), is_test: 0 });
mk('OP-WI-1', 15000, 14980);   // فرق ٢٠ كجم
mk('OP-WI-2', 15000, 12000);   // فرق ٣٠٠٠ كجم (تحت النص)
mk('OP-WI-4', 2000, 0);        // حمل صغير ٢ طن وعجز ٢٠٠٠ كجم — العتبة الجديدة بتسمح بيه (أثر القرار)
mk('OP-WI-3', 11000, 5000);    // فرق ٦٠٠٠ كجم والنص = max(5000, 5500) = 5500 ⇒ فوق النص
D.bump();
const c = K.computeAll();
const get = (code) => (c.R.operations.find((o) => o.code === code) || {});

const a = get('OP-WI-1'), b = get('OP-WI-2'), d = get('OP-WI-3');
ok(a.weight_diff === 20, '١) فرق ٢٠ كجم محسوب صح', a.weight_diff);
ok(a.weight_implausible === false, '١) فرق ٢٠ كجم مش «غير منطقي»', a.weight_implausible);
ok(b.weight_diff === 3000 && b.weight_implausible === false, '٢) فرق ٣٠٠٠ كجم تحت النص (٧٥٠٠) ⇒ مش غير منطقي', { diff: b.weight_diff, imp: b.weight_implausible });
ok(d.weight_diff === 6000 && d.weight_implausible === true, '٣) فرق ٦٠٠٠ كجم فوق النص ⇒ غير منطقي', { diff: d.weight_diff, imp: d.weight_implausible });

const e = get('OP-WI-4');
ok(e.weight_diff === 2000 && e.weight_implausible === false, '٤) حمل ٢ طن بعجز ٢٠٠٠: العتبة ٥٠٠٠ بتمنع الوسم (أثر قرار محمد — مش عيب)', { diff: e.weight_diff, imp: e.weight_implausible });

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
