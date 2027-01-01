'use strict';
// CANCELLED-TRIP-NOT-FILTERED — النقلة الملغاة كانت بتظهر شغل حقيقي في تصدير شحنات العميل (dbol.apiExport)
//   node test/CANCELLED-TRIP-NOT-FILTERED-dbol.test.js
const fs = require('node:fs'), path = require('node:path');
let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('ok ' + l); } };

const DIR = require('./_drill').mk('canceldbol-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

const D = require('../db');
const DB = require('../dbol');
const OF = require('../opsfilter');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const h = cols(t); const k = Object.keys(o).filter((x) => h.has(x)); return Number(D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid); };

const C = 'CL-CAN1';
ins('offers', { code: 'OF-C1', client: C, status: 'تم الاتفاق', date: '2027-01-05', from_place: 'أ', to_place: 'ب', cargo: 'رمل', is_test: 0 });
ins('offers', { code: 'OF-C2', client: C, status: 'ملغي', date: '2027-01-06', from_place: 'أ', to_place: 'ج', cargo: 'رمل', is_test: 0 });
ins('operations', { code: 'OP-CAN-A', offer: 'OF-C1', status: 'منفذة', start_date: '2027-01-05', truck: 'TK-1', driver: 'DR-1', is_test: 0 });
ins('operations', { code: 'OP-CAN-B', offer: 'OF-C2', status: 'ملغاة', start_date: '2027-01-06', truck: 'TK-2', driver: 'DR-2', is_test: 0 });
D.bump();

const out = DB.apiExport(C);
ok(out && Array.isArray(out.shipments), '١) التصدير بيرجع شحنات', out && typeof out);
const codes = (out.shipments || []).map((s) => s.op_code);
ok(codes.includes('OP-CAN-A'), '٢) النقلة الشغالة موجودة', codes);
ok(!codes.includes('OP-CAN-B'), '٣) النقلة الملغاة مش موجودة في تصدير شحنات العميل', codes);
ok(out.count === 1, '٤) والعدّاد ١ مش ٢', out.count);

// ٥) عميل كل نقلاته ملغاة ⇒ صفر شحنات (مش شحنة وهمية)
const C2 = 'CL-CAN2';
ins('offers', { code: 'OF-C3', client: C2, status: 'ملغي', date: '2027-01-07', from_place: 'أ', to_place: 'د', cargo: 'رمل', is_test: 0 });
ins('operations', { code: 'OP-CAN-C', offer: 'OF-C3', status: 'ملغاة', start_date: '2027-01-07', is_test: 0 });
D.bump();
const out2 = DB.apiExport(C2);
ok(out2 && out2.count === 0, '٥) عميل نقلاته كلها ملغاة ⇒ صفر', out2 && out2.count);

ok(OF.isCancelled({ status: 'ملغاة' }) === true, '٦) فلتر الإلغاء نفسه شغال', null);

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? 'FAILED ' + fails : 'PASS ' + passes);
process.exit(fails ? 1 : 0);
