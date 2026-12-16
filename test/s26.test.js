'use strict';
// S26: مفيش فحص عام قديم لتكرار اللوحة في server.js؛ identity.check هو الحاكم الوحيد (409 على نفس المشغّل بس)
const fs = require('fs'), path = require('path'); const ID = require('../identity');
const fail = [];
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
if (/لوحة الرأس موجودة بالفعل/.test(src)) fail.push('server.js لسه فيه الفحص العام القديم');
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const comp = { R: { trucks: [{ code: 'TR-1', head_plate: 'ن ق ل 1001', supplier: 'S1' }], parties: [], users: [], drivers: [], operations: [] } };
const run = (full) => { try { ID.check('trucks', full, null, comp, bad); return null; } catch (e) { return e; } };
const other = run({ head_plate: 'ن ق ل 1001', supplier: 'S2' }); if (other) fail.push('مشغّل تاني اترفض: ' + other.message);
const same = run({ head_plate: 'ن ق ل 1001', supplier: 'S1' }); if (!same || same.status !== 409) fail.push('نفس المشغّل لازم 409: ' + (same && (same.status + ' ' + same.message)));
if (fail.length) { console.error('FAIL', fail.join('\n')); process.exit(1); } console.log('OK s26 3 checks');
