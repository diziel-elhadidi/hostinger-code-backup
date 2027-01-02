'use strict';
// ============================================================================
// DQ-TRIGGER-DEL-AUDIT-OP-STAGE-EVENTS (٤٠٢)
// ----------------------------------------------------------------------------
// مشغّل الحذف على op_stage_events كان بيترمي «no such column: OLD.op» وبيخلّي
// **كل حذف** على الجدول يقع. السبب إن التريجرات بتتزرع بـCREATE TRIGGER IF NOT
// EXISTS مرة واحدة، فأي نسخة قديمة مكسورة على القاعدة بتفضل للأبد — النسخة الصح
// في schema.sql مش بتوصل.
//
// اللي التيست بيثبته:
//  ١) تريجر مكسور موجود فعلًا على القاعدة ⇒ أي حذف على الجدول بيرمي (العيب نفسه).
//  ٢) بعد إصلاح الكائنات (ops/schema-objects.applyMissing) ⇒ الحذف بيمشي، والصف
//     بيتسجل في deleted_rows (التدقيق مابيتكسرش)، وتعريف التريجر مبقالوش أي إشارة
//     للعمود الغلط.
//   node test/DQ-TRIGGER-402.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-trg402-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const SO = require('../ops/schema-objects');
const trigSql = () => { const r = D.db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND name='del_audit_op_stage_events'").get(); return r ? String(r.sql || '') : ''; };
const addRow = () => D.db.prepare("INSERT INTO op_stage_events(op,stage,event_at,recorded_at) VALUES('OP-TRG',5,'2027-01-01T00:00:00Z','2027-01-01T00:00:00Z')").run();

// ١) نزرع نسخة قديمة مكسورة (بتشاور على عمود مش موجود) زي اللي على القاعدة
D.db.exec('DROP TRIGGER IF EXISTS del_audit_op_stage_events');
D.db.exec("CREATE TRIGGER del_audit_op_stage_events AFTER DELETE ON op_stage_events BEGIN INSERT INTO deleted_rows(at,tbl,code,row_json,src) VALUES('x','op_stage_events',OLD.op_code,'{}','sql'); END");
ok(/OLD\.op_code/.test(trigSql()), '١) التريجر المكسور مزروع على القاعدة (بيشاور على OLD.op_code)', trigSql().slice(0, 90));
addRow();
let threw = '';
try { D.db.prepare("DELETE FROM op_stage_events WHERE op='OP-TRG'").run(); } catch (e) { threw = String(e.message || e); }
ok(/no such column/i.test(threw), '١-ب) الحذف بيرمي «no such column» — العيب الأصلي اتحاكى', threw);

// ٢) الإصلاح: إعادة تطبيق كائنات schema.sql
const res = SO.applyMissing(D.db);
addRow();
let after = '';
try { D.db.prepare("DELETE FROM op_stage_events WHERE op='OP-TRG'").run(); } catch (e) { after = String(e.message || e); }
ok(!after, '٢) بعد الإصلاح الحذف بيمشي من غير رمي', after);
ok(!/OLD\.op_code/.test(trigSql()) && /OLD\."op"/.test(trigSql()), '٢-ب) تعريف التريجر بقى النسخة الصح (OLD."op")', trigSql().slice(0, 120));
const aud = D.db.prepare("SELECT COUNT(*) c FROM deleted_rows WHERE tbl='op_stage_events'").get();
ok(+aud.c >= 1, '٢-ج) الحذف اتسجل في deleted_rows — التدقيق شغال', aud.c);
ok(res && Array.isArray(res.created) && res.created.some((x) => /del_audit_op_stage_events/.test(x)), '٢-د) الإصلاح بيرجّع إن التريجر اتعاد بناؤه', res && res.created);

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
if (fail) process.exitCode = 1;
