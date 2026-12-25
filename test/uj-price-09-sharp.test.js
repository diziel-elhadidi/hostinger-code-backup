'use strict';
// test/uj-price-09-sharp.test.js — UJ-PRICE-09 (دليل أحدّ)
// البند: مطابقة نوع الشاحنة متسامحة — الطلب بيتكتب بكلام طبيعي («تريلا») وقايمة الأسطول مفصّلة
// («تريلا ستارة»). الأب كان بيطابق بالنص بالحرف فالمورد المؤهل كان بيطلع صفر.
// الأب: fcc7e56a^ (norm(t.type) === reqType) · البناء: fcc7e56a (typeMatch + trucks_type_unknown + truck_types).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-price09-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };

ins('parties', { code: 'SP-P9', name: 'مورد تريلا', type: 'مورد', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('trucks', { code: 'TR-P9A', supplier: 'SP-P9', type: 'تريلا ستارة', tons: 30, status: 'متاحة', approval: 'معتمد', license_status: 'سارية', is_test: 0 });
ins('trucks', { code: 'TR-P9B', supplier: 'SP-P9', type: '', tons: 30, status: 'متاحة', approval: 'معتمد', license_status: 'سارية', is_test: 0 });
ins('parties', { code: 'CL-P9', name: 'عميل طلب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
ins('offers', { code: 'OF-P9', date: '2026-12-20', client: 'CL-P9', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 20, truck_type: 'تريلا', approval: 'معتمد', is_test: 0 });
D.bump();

let Q = null; try { Q = require('../quotes'); } catch (e) { Q = null; }
ok(!!Q && typeof Q.candidates === 'function', 'quotes.candidates موجود');
if (!Q || typeof Q.candidates !== 'function') { console.log('\nUJ-PRICE-09: ' + pass + ' passed, ' + fail + ' failed'); process.exit(1); }

const u = { username: 'p9_ops', name: 'تشغيل', role: 'operations' };
const res = Q.candidates('OF-P9', u, bad, nf);
const sp = (res.suppliers || []).find((s) => s.code === 'SP-P9') || {};
ok(sp.type_trucks >= 1, 'المورد مؤهل بنوع الشاحنة رغم اختلاف النص («تريلا» ≈ «تريلا ستارة»)', sp.type_trucks);
ok(sp.matched_trucks_type >= 1, 'العربية المتاحة دخلت القايمة المؤهلة', sp.matched_trucks_type);
ok(sp.trucks_type_unknown === 1, 'العربية اللي نوعها غير مسجّل بتتعدّ مش بتتشال (trucks_type_unknown)', sp.trucks_type_unknown);
ok(Array.isArray(sp.truck_types) && sp.truck_types.indexOf('تريلا ستارة') >= 0, 'أنواع عربيات المورد راجعة للعرض', sp.truck_types);
ok(Number(res.publishable_typed) >= 1, 'المورد يظهر في «المؤهلون بالنوع»', res.publishable_typed);

console.log('\nUJ-PRICE-09: ' + pass + ' passed, ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
