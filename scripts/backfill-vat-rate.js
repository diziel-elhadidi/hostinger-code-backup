'use strict';
process.env.DATA_DIR = process.env.DATA_DIR || (process.env.HOME + '/domains/test.diziel.app/ops-data');
const D = require(process.env.HOME + '/domains/test.diziel.app/nodejs/db.js');
const apply = process.argv.includes('--apply');
const rate = (() => { try { const v = +D.getSettings().vat_rate; return isFinite(v) ? v : 0; } catch (e) { return 0; } })();
const rows = D.db.prepare("SELECT code FROM operations WHERE c_vat_rate IS NULL OR c_vat_rate='' ").all();
console.log('نسبة الإعداد الحالية:', rate);
console.log('نقلات بنسبة فاضية:', rows.length);
if (!apply) { console.log('عدّ بس — مفيش كتابة. (--apply للتنفيذ)'); process.exit(0); }
let n = 0; D.tx(() => { for (const r of rows) { D.db.prepare('UPDATE operations SET c_vat_rate=? WHERE code=?').run(rate, r.code); n++; } });
D.bump();
console.log('اتكتب:', n);
