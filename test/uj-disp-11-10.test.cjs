'use strict';
// UJ-DISP-11-10 — غش في الوزن أو المستندات: تحقق الصور + مطابقة الميزان + الكمية المتفق عليها.
const H = require('./_ujops');
const { D } = H.boot('disp1110');
const DG = require('../disputeguide');
const IS = require('../incidentscen');
const WM = require('../weighmatch');
const t = H.harness();

const s = H.seed(D);

console.log('== النوع والإجراء ==');
t.ok('«غش في الوزن أو المستندات» نوع في قايمة النزاعات', D.getSettings().lists.incident_types.includes('غش في الوزن أو المستندات'));
t.ok('الترجمة الإنجليزية موجودة', /'غش في الوزن أو المستندات': \['WEIGHT_OR_DOCUMENT_FRAUD'/.test(H.read('i18n/lists-en.js')));
const pb = DG.playbookFor('غش في الوزن أو المستندات');
t.ok('إجراء مخصص', pb.key === 'غش في الوزن أو المستندات', pb.key);
t.ok('أول خطوة: وقف التسوية قبل أي صرف', pb.steps[0].k === 'hold');
t.ok('وفيه وزن تاني وفحص مستندات ومقارنة أرقام', ['weigh', 'docs', 'compare'].every((k) => pb.steps.some((x) => x.k === k)));

console.log('== الكمية المتفق عليها من الطلب ==');
const inc = H.code(D.insert('incidents', { date: '2026-12-20', type: 'غش في الوزن أو المستندات', severity: 'جسيم', status: 'مفتوح', title: 'فرق ٣ طن بين التحميل والتفريغ', details: 'العميل بيقول الكمية أقل', operation: s.op }, 'test'));
let v = IS.view(inc);
t.ok('الكمية المتفق عليها بتتاخد من الطلب (٣٠ طن)', v.agreed_qty === 30, String(v.agreed_qty));
t.ok('قبل تسجيل الوزن: شرط الوزن ناقص', (v.checklist.find((c) => c.key === 'weights') || {}).ok === false);
let threw = null;
try { IS.save(inc, { scale_reading: '27' }, { username: 'ops1', role: 'operations' }); } catch (e) { threw = e; }
t.ok('من غير الكمية المتفق عليها مرفوض', !!threw && /الكمية المتفق عليها/.test(threw.message), threw && threw.message);
v = IS.save(inc, { agreed_qty: '30', scale_reading: '27', doc_diff: 'البوليصة ٣٠ طن — الميزان ٢٧' }, { username: 'ops1', role: 'operations' });
t.ok('بعد التسجيل: ناقص وزن التحميل والتفريغ على النقلة', v.missing.some((x) => /وزن/.test(x)), JSON.stringify(v.missing));

console.log('== مطابقة الميزان على النقلة ==');
D.db.prepare('UPDATE operations SET load_weight=?, unload_weight=? WHERE code=?').run(30, 27, s.op);
v = IS.view(inc);
const w = v.weights || {};
t.ok('وزن التحميل والتفريغ بقوا مقروءين من النقلة', w.load === 30 && w.unload === 27, JSON.stringify(w));
t.ok('الفرق محسوب', Number(w.diff) === 3, JSON.stringify(w));
t.ok('شرط الوزن بقى متحقق', (v.checklist.find((c) => c.key === 'weights') || {}).ok === true);
t.ok('نسبة السماح مقروءة من نفس المصدر (weighmatch)', (() => { try { return typeof WM.tolOf === 'function'; } catch (e) { return false; } })());

t.done();
