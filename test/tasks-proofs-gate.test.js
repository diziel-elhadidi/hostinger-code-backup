'use strict';
// اختبار بوابة الأدلة: الانتقال لـ«تم التنفيذ — بانتظار التوثيق» من غير دليل مسجل = مرفوض.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const TP = require('../taskproof');
let fails = 0; const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'proofs-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec("CREATE TABLE task_proofs (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER, task_code TEXT, kind TEXT, ref TEXT, note TEXT, by TEXT, at TEXT)");
const fake = { db };
const F7 = { req_text: 'مطلوب', sec_audience: 'داخلي', sec_sensitive: 'لا', sec_level: 'عادي', close_criteria: 'معيار', target_output: 'ناتج', target_receiver: 'محمد' };
const ex = Object.assign({ code: 'T-1', proof_url: 'https://x/y', proof_location: 'مجلد', plan_steps: 'خطة', sheet_item_no: '810', auto_key: 'plan:810' }, F7);
ok(!!TP.block(ex, { status: 'تم التنفيذ — بانتظار التوثيق' }, fake), 'انتقال لـ«تم التنفيذ» بلا دليل مسجل → مرفوض');
db.prepare("INSERT INTO task_proofs(task_id,task_code,kind,ref,note,by,at) VALUES(1,'T-1','commit','abc','دليل','x','2026-12-19')").run();
ok(!TP.block(ex, { status: 'تم التنفيذ — بانتظار التوثيق' }, fake), 'بعد تسجيل دليل → مسموح');
ok(!TP.block(Object.assign({ code: 'T-2', proof_url: 'https://x/y', proof_location: 'مجلد', sheet_item_no: '811', auto_key: 'plan:811' }, F7), { status: 'بانتظار الاعتماد' }, fake), '«بانتظار الاعتماد» مش محتاج دليل في الجدول');
try { db.close(); } catch (e) {}
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) {}
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
