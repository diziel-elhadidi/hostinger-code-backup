'use strict';
// UJ-DISP-11-11 — حجز العربية (مرور أو جمارك): النوع قابل للتسجيل، وأيام الحجز هي اللي بتمدد ميعاد التسليم.
const H = require('./_ujops');
const { D } = H.boot('disp1111');
const DG = require('../disputeguide');
const IS = require('../incidentscen');
const t = H.harness();

const s = H.seed(D);

console.log('== النوع والإجراء ==');
t.ok('«حجز العربية (مرور أو جمارك)» نوع في قايمة النزاعات', D.getSettings().lists.incident_types.includes('حجز العربية (مرور أو جمارك)'));
t.ok('الترجمة الإنجليزية موجودة', /'حجز العربية \(مرور أو جمارك\)': \['TRUCK_DETENTION'/.test(H.read('i18n/lists-en.js')));
const pb = DG.playbookFor('حجز العربية (مرور أو جمارك)');
t.ok('إجراء مخصص', pb.key === 'حجز العربية (مرور أو جمارك)', pb.key);
t.ok('فيه معرفة سبب الحجز ولمّ الورق وفك الحجز', ['papers', 'legal_docs', 'release'].every((k) => pb.steps.some((x) => x.k === k)));
t.ok('خطوة فك الحجز بتتكلم عن عدد الأيام والإعفاء من التأخير', pb.steps.some((x) => x.k === 'release' && /أيام/.test(x.d) && /معفي/.test(x.d)));

console.log('== مسار الدليل ==');
const inc = H.code(D.insert('incidents', { date: '2026-12-20', type: 'حجز العربية (مرور أو جمارك)', severity: 'متوسط', status: 'مفتوح', title: 'العربية محجوزة في المرور', details: 'مخالفة حمولة — العربية موقوفة', operation: s.op }, 'test'));
let v = IS.view(inc);
t.ok('السجل مدعوم كسيناريو حجز', v.supported === true);
t.ok('النقلة مربوطة', (v.checklist.find((c) => c.key === 'operation') || {}).ok === true);
let threw = null;
try { IS.save(inc, { det_days: '3' }, { username: 'ops1', role: 'operations' }); } catch (e) { threw = e; }
t.ok('أيام من غير جهة حاجزة مرفوضة', !!threw && /الجهة/.test(threw.message), threw && threw.message);
threw = null;
try { IS.save(inc, { authority: 'المرور', det_days: '-2' }, { username: 'ops1', role: 'operations' }); } catch (e) { threw = e; }
t.ok('أيام سالبة مرفوضة', !!threw && /صفر أو أكبر/.test(threw.message), threw && threw.message);
v = IS.save(inc, { authority: 'المرور — إدارة المرور بالجيزة', det_days: '3' }, { username: 'ops1', role: 'operations' });
t.ok('بعد التسجيل: السجل مكتمل', v.complete === true, JSON.stringify(v.missing));
t.ok('أيام الحجز متسجلة في عمود مستقل', +D.db.prepare('SELECT sc_det_days FROM incidents WHERE code=?').get(inc).sc_det_days === 3);
t.ok('الجهة الحاجزة متسجلة', /المرور/.test(D.db.prepare('SELECT sc_det_authority FROM incidents WHERE code=?').get(inc).sc_det_authority));

console.log('== الأثر على النقلة مقترح مش منفذ ==');
t.ok('الملحق بيرجّع مقترح تمديد ميعاد التسليم', !!v.proposal && /تمديد/.test(v.proposal.ar), JSON.stringify(v.proposal));
const before = D.db.prepare('SELECT delivery_date FROM operations WHERE code=?').get(s.op).delivery_date;
v = IS.save(inc, { authority: 'المرور — إدارة المرور بالجيزة', det_days: '3', released_at: '2026-12-23' }, { username: 'ops1', role: 'operations' });
const after = D.db.prepare('SELECT delivery_date FROM operations WHERE code=?').get(s.op).delivery_date;
t.ok('الكود ما بيغيّرش ميعاد التسليم لوحده (قرار تشغيل مكتوب)', before === after, before + ' → ' + after);
t.ok('تاريخ فك الحجز بيتسجل', v.data.released_at === '2026-12-23');

t.done();
