'use strict';
// test/g4-UJ-PRV-2.test.js — إقرار السرية كنوع خامس في legal.js، بسجل قبول بنسخته.
const path = require('node:path');
const { ROOT, ok, done, tempDb } = require('./_g4');
const { D } = tempDb('ujprv2');
const L = require(path.join(ROOT, 'legal'));
ok(L.KINDS && L.KINDS.confidentiality_ack === 'إقرار السرية', 'UJ-PRV-2 · «إقرار السرية» نوع خامس في legal.js', L.KINDS && L.KINDS.confidentiality_ack);
ok(Object.keys(L.KINDS).length === 5, 'UJ-PRV-2 · الأنواع بقت ٥', Object.keys(L.KINDS));

// نص منشور إجباري على الستاف + سجل قبول بنسخته
D.db.prepare('INSERT INTO legal_docs(kind,audience,title,title_ar,title_en,body,body_ar,body_en,version,status,required,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
  .run('confidentiality_ack', 'staff', 'إقرار السرية', 'إقرار السرية', 'Confidentiality', 'أتعهد بالحفاظ على سرية بيانات العملاء.', 'أتعهد بالحفاظ على سرية بيانات العملاء.', 'I will keep client data confidential.', 'v1', 'published', 1, D.now());
const req = L.requiredFor('staff');
ok(req.some(d => d.kind === 'confidentiality_ack'), 'UJ-PRV-2 · الإقرار بيظهر كمطلوب على الستاف', req.map(d => d.kind));
const doc = req.find(d => d.kind === 'confidentiality_ack');
const u = { id: 42, username: 'emp1', role: 'sales' };
L.record(u, [doc], '1.2.3.4', 'web');
const acc = D.db.prepare('SELECT kind, version FROM legal_accept WHERE user_id=?').all(42);
ok(acc.length === 1 && acc[0].kind === 'confidentiality_ack', 'UJ-PRV-2 · القبول اتسجل', acc);
ok(acc[0] && acc[0].version === 'v1', 'UJ-PRV-2 · القبول مسجل بنسخة النص', acc[0] && acc[0].version);
L.record(u, [doc], '1.2.3.4', 'web');
const acc2 = D.db.prepare('SELECT COUNT(*) n FROM legal_accept WHERE user_id=?').get(42);
ok(acc2.n === 1, 'UJ-PRV-2 · مفيش تكرار لنفس النص', acc2);
done('UJ-PRV-2');
