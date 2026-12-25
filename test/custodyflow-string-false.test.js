'use strict';
// test/custodyflow-string-false.test.js — CUSTODYFLOW-STRING-FALSE
//
// البند: «مقارنة نصية بترجع false في مسار الحيازة».
// العيب: custodyflow.gate() كانت بتقرا العهدة بمقارنة حرفية واحدة:
//   String(o.has_custody) === 'نعم'
// فأي قيمة تانية للحقل (1 / true / yes — اللي التطبيقات والبوابة بيبعتوها)
// كانت بترجّع false ⇒ النقلة تتحسب «مفيش عهدة» ⇒ بوابة التحرك من التحميل كلها تتخطى.
// وباقي الملفات (custodyack.js:27 · driver.js:34) بتقبل نفس القيم، فكان في تعارض.
//
// بيفشل على الكود القديم (has_custody='1' ⇒ required=false) وبينجح بعد التوحيد.
const H = require('./_evharness').boot('custstr');
const CF = require('../custodyflow');

const mk = (code, has) => { H.ins('operations', { code, status: 'جاري التنفيذ', has_custody: has }); return code; };

const a = mk('OP-STR-1', '1');
const b = mk('OP-STR-2', 'true');
const c = mk('OP-STR-3', 'نعم');
const d = mk('OP-STR-4', 'لا');
const e = mk('OP-STR-5', '');

const ga = CF.gate(a), gb = CF.gate(b), gc = CF.gate(c), gd = CF.gate(d), ge = CF.gate(e);

H.ok(ga.required === true, "١) has_custody='1' بيعني عهدة (مش false)", JSON.stringify(ga).slice(0, 120));
H.ok(gb.required === true, "٢) has_custody='true' بيعني عهدة", JSON.stringify(gb).slice(0, 120));
H.ok(gc.required === true, '٣) has_custody=نعم بيعني عهدة (زي الأول)', JSON.stringify(gc).slice(0, 120));
H.ok(gd.required === false, '٤) has_custody=لا يعني مفيش عهدة', JSON.stringify(gd).slice(0, 120));
H.ok(ge.required === false, '٥) الحقل الفاضي يعني مفيش عهدة', JSON.stringify(ge).slice(0, 120));
H.ok(ga.ok === false && ga.code !== 'no_custody', '٦) النقلة اللي عليها عهدة بتتقفل على البوابة لحد الإقرارات', JSON.stringify(ga).slice(0, 160));

H.done();
