'use strict';
// OPERATIONS-TRUCK-TYPE-NO-COLUMN — العمود موجود ولا ناقص؟
//   الأرقام من برود (١ يناير ٢٠٢٧): total=1 · no_type=1 — النقلة الوحيدة OP-2026-001 الـtruck_type فاضي.
//   الخلاصة: العمود موجود على المخطط (والمهاجرة بتضيفه لو ناقص)، والمشكلة بيانات ناقصة مش عمود ناقص.
//   node test/OPERATIONS-TRUCK-TYPE-NO-COLUMN.test.js
const fs = require('node:fs'), path = require('node:path');
let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('ok ' + l); } };

const DIR = require('./_drill').mk('opsttype-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

const D = require('../db');
const M = require('../meta');

const cols = D.db.prepare('PRAGMA table_info("operations")').all().map((r) => r.name);
ok(cols.includes('truck_type'), '١) العمود operations.truck_type موجود على المخطط', cols.filter((c) => /truck|type/.test(c)));
const f = (M.entities.operations.fields || []).find((x) => x.k === 'truck_type');
ok(!!f, '٢) والحقل معرّف في ميتا العمليات', f && { k: f.k, l: f.l });
ok(!!f && !f.req && !f.reqNew, '٣) وهو مش إجباري — عشان كده نقلة بقيمة فاضية بتتحفظ عادي (بيانات ناقصة مش منع)', f && { req: !!f.req, reqNew: !!f.reqNew });

// ٤) نقلة بقيمة فاضية بتتسجل وبتتقرا فاضية — من غير أي خطأ (ده اللي حصل على OP-2026-001)
const code = 'OP-TT-1';
const k = ['code', 'truck_type', 'status'].filter((c) => cols.includes(c));
D.db.prepare(`INSERT INTO operations (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...(k.map((x) => x === 'code' ? code : x === 'status' ? 'جديدة' : null)));
D.bump();
const row = D.db.prepare('SELECT code, truck_type FROM operations WHERE code=?').get(code);
ok(!!row && row.truck_type == null, '٤) نقلة بقيمة فاضية بتتحفظ عادي (مفيش منع على مستوى القاعدة)', row);
// ٥) والقيمة بتتقبل لما تتكتب — مفيش حاجة بتمسحها
D.db.prepare("UPDATE operations SET truck_type='تريلا فرش' WHERE code=?").run(code); D.bump();
const row2 = D.db.prepare('SELECT truck_type FROM operations WHERE code=?').get(code);
ok(!!row2 && row2.truck_type === 'تريلا فرش', '٥) والقيمة بتتكتب وبتتقرا زي ما هي', row2 && row2.truck_type);

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? 'FAILED ' + fails : 'PASS ' + passes);
process.exit(fails ? 1 : 0);
