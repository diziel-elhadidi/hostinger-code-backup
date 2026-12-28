'use strict';
// test/g4-UJ-CLOSE-09.test.js — العميل يقفل نقلته من البوابة، بنفس دوال الإقفال الموجودة.
const path = require('node:path');
const { ROOT, ok, done, src, tempDb } = require('./_g4');
const { D } = tempDb('ujclose09');
const PF = require(path.join(ROOT, 'pflow'));
D.db.prepare('INSERT INTO offers(code,client,status) VALUES(?,?,?)').run('OF-9', 'CL-1', 'تم الاتفاق');
D.db.prepare('INSERT INTO operations(code,offer,truck,status) VALUES(?,?,?,?)').run('OP-9', 'OF-9', 'T-9', 'تم التسليم');
const op = D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-9');
D.db.prepare("UPDATE operations SET proof_doc_id=?, proof_by_role=?, proof_at=? WHERE code=?").run(9, 'driver', D.now(), 'OP-9');

// (١) الإقفال محتاج إثبات تسليم
const opNoPod = D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-9');
D.db.prepare('UPDATE operations SET proof_doc_id=NULL WHERE code=?').run('OP-9');
const r0 = PF.close(opNoPod, 'client', 'client1');
D.db.prepare('UPDATE operations SET proof_doc_id=9 WHERE code=?').run('OP-9');
ok(r0 && r0.need_pod === true, 'UJ-CLOSE-09 · الإقفال محتاج إثبات تسليم الأول', r0);

// (٢) بإثبات: الإقفال بيمشي وبيتسجل باسم العميل
const r1 = PF.close(op, 'client', 'client1', 'doc-9', 'استلمت الشحنة');
ok(r1 && r1.ok === true, 'UJ-CLOSE-09 · العميل بيقفل نقلته', r1);
const row = D.db.prepare('SELECT closed_by, closed_at FROM operations WHERE code=?').get('OP-9');
ok(row && /^client:client1/.test(String(row.closed_by)), 'UJ-CLOSE-09 · الإقفال مسجل باسم العميل', row && row.closed_by);
ok(!!(row && row.closed_at), 'UJ-CLOSE-09 · وقت الإقفال متسجل');
// (٣) طرف تاني ما يقفلش نقلة مقفولة (نفس حماية الإقفال المزدوج)
const r2 = PF.close(op, 'supplier', 'own1', 'doc-9');
ok(r2 && r2.locked === true, 'UJ-CLOSE-09 · الإقفال المزدوج مرفوض', r2);

// (٤) المسار موجود في البوابة للعميل، وبينادي نفس الدالة
const P = src('portal.js');
ok(/p\[3\] === 'close' && kind === 'client'/.test(P), 'UJ-CLOSE-09 · مسار إقفال العميل موجود في portal.js');
ok(/PF\.close\(o, 'client', u\.username/.test(P), 'UJ-CLOSE-09 · المسار بينادي pflow.close بنفس التوقيع');
done('UJ-CLOSE-09');
