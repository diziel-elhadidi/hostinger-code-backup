'use strict';
// test/uj-disp-01-2-severity.test.cjs — بند UJ-DISP-01-2 «الدرجة» (النزاعات والحوادث).
// المطلوب من رحلة المستخدم: قائمة «بسيط · متوسط · جسيم»، الدرجة بلون على الشاشة، وبتفرق في المتابعة.
const H = require('./_ujops');
const { D } = H.boot('disp012');
const t = H.harness();
const M = require('../meta');
const TP = require('../archive/tripproblems');   // ٢ يناير ٢٠٢٧: tripproblems.js اتأرشف (صفر require في الإنتاج) — التيست بيفضل يقيسه

const lists = M.FIXED || M.DEFAULT_LISTS || {};
const sev = lists.incident_severity || (M.DEFAULT_LISTS || {}).incident_severity;
const ent = M.entities.incidents;
const f = ((ent && ent.fields) || []).find((x) => x.k === 'severity') || {};
const b = f.badge || {};

t.ok(Array.isArray(sev), 'قائمة الدرجات معرّفة في مصدر واحد (ميتا)', JSON.stringify(sev));
t.ok(JSON.stringify(sev) === JSON.stringify(['بسيط', 'متوسط', 'جسيم']), 'الدرجات التلاتة بالترتيب: بسيط · متوسط · جسيم', JSON.stringify(sev));
t.ok(!!f.k, 'حقل «الدرجة» موجود على سجل النزاع');
t.ok(f.opts === 'incident_severity', 'الحقل بيقرا القائمة نفسها (مصدر واحد)', String(f.opts));
t.ok(f.filter === 'select', 'الدرجة فلتر في قائمة السجلات (بتفرق في الترتيب/المتابعة)', String(f.filter));
t.ok(!!(b['بسيط'] && b['متوسط'] && b['جسيم']), 'كل درجة ليها لون شارة على الشاشة', JSON.stringify(b));
t.ok(b['بسيط'] !== b['جسيم'], 'لون «بسيط» مختلف عن «جسيم» — الدرجة بتبان مش نص بس', JSON.stringify(b));

// «بتفرق في المتابعة»: الجسيم بيطلع عاجل على كارت العملية
D.db.prepare("INSERT INTO incidents(code,date,type,severity,status,title,operation) VALUES('IC-T1','2026-12-20','حادث','جسيم','مفتوح','حادث تصادم','OP-SEV-1')").run();
D.db.prepare("INSERT INTO incidents(code,date,type,severity,status,title,operation) VALUES('IC-T2','2026-12-20','شكوى','بسيط','مفتوح','خربوش','OP-SEV-2')").run();
const rows = TP.decorate([{ code: 'OP-SEV-1', status: 'جاري التنفيذ' }, { code: 'OP-SEV-2', status: 'جاري التنفيذ' }]);
const p1 = rows[0].problem || {}, p2 = rows[1].problem || {};
t.ok(p1.urgent === true, 'بلاغ بدرجة «جسيم» بيطلع عاجل في المتابعة', JSON.stringify(p1).slice(0, 200));
t.ok(p2.urgent !== true, 'بلاغ بدرجة «بسيط» ما بيطلعش عاجل', JSON.stringify(p2).slice(0, 200));
t.done();
