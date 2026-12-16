'use strict';
// S14: تفرّد اللوحة على مستوى المشغّل (own = supplier|owner1|owner2). اختبار نقي على identity.check — مالوش قاعدة بيانات.
const ID = require('../identity');
class E extends Error { constructor(c, m) { super(m); this.status = c; } }
const bad = (m) => new E(400, m);
const T = { pass: 0, fail: [] };
const ok = (n, c, x) => { if (c) T.pass++; else T.fail.push(n + (x !== undefined ? ' :: ' + x : '')); };
const comp = { R: { trucks: [
  { code: 'TR-1', head_plate: 'ن ق ل 4521', supplier: 'S1', owner1: 'O1' },
  { code: 'TR-2', head_plate: 'أ ب ج 100', supplier: null, owner1: null },
] } };
const run = (full, existing) => { try { ID.check('trucks', full, existing || null, comp, bad); return null; } catch (e) { return e; } };

let e = run({ head_plate: 'ن ق ل 4521', supplier: 'S1' });
ok('نفس اللوحة نفس المشغّل (supplier) = 409', e && e.status === 409, e && e.status);
ok('الرسالة بتقول «نفس المشغّل»', e && /نفس المشغّل/.test(e.message), e && e.message);
e = run({ head_plate: 'ن ق ل 4521', supplier: 'S2', owner1: 'O2' });
ok('نفس اللوحة مشغّل تاني = تعدّي', e === null, e && e.message);
e = run({ head_plate: 'ن-ق-ل-٤٥٢١', supplier: 'S1' });
ok('اللوحة بصيغة مختلفة (شرط وأرقام عربية) = 409', e && e.status === 409, e && e.message);
e = run({ head_plate: 'نقل4521', supplier: 'S9', owner1: 'O1' });
ok('مشغّل مشترك عن طريق owner1 = 409', e && e.status === 409, e && e.message);
e = run({ head_plate: 'ا ب ج 100' });
ok('عربية من غير مشغّل قصاد عربية من غير مشغّل = 409 (fail closed)', e && e.status === 409, e && e.message);
e = run({ head_plate: 'ا ب ج 100', supplier: 'S1' });
ok('عربية بمشغّل قصاد عربية من غير مشغّل = تعدّي', e === null, e && e.message);
e = run({ head_plate: 'ن ق ل 4521', supplier: 'S1' }, { code: 'TR-1', head_plate: 'ن ق ل 4521', supplier: 'S1', owner1: 'O1' });
ok('تعديل نفس العربية بنفس اللوحة = تعدّي', e === null, e && e.message);
ok('الشاسيه لسه عالمي (قاعدة تانية ما اتغيّرتش)', ID.RULES.trucks.some(r => r.fields.includes('chassis') && !r.perOp));
const dup = ID.duplicates({ R: { trucks: [{ code: 'A', head_plate: 'ب ب ب 1', supplier: 'S1' }, { code: 'B', head_plate: 'ب ب ب 1', supplier: 'S2' }, { code: 'C', head_plate: 'ب ب ب 1', supplier: 'S2' }], trailers: [], parties: [], drivers: [], employees: [], leads: [] } }).filter(d => d.what === 'لوحة القاطرة');
ok('تقرير التكرار بالمشغّل: S2 بس متكرر', dup.length === 1 && dup[0].rows.length === 2, JSON.stringify(dup));

if (T.fail.length) { console.error('FAIL', T.fail.length, '\n' + T.fail.join('\n')); process.exit(1); }
console.log('OK s14plate', T.pass, 'cases');
