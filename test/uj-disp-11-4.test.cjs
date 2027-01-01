'use strict';
// UJ-DISP-11-4 — وفاة (سواق أو حد في الطريق أو الحمولة): النوع قابل للتسجيل، وليه إجراء استجابة ومسار دليل.
// قبل البند: الإجراء مكتوب في disputeguide لكن «وفاة» مكانش نوع في incident_types — يعني مينفعش يتسجل.
const H = require('./_ujops');
const { D } = H.boot('disp114');
const M = require('../meta');
const DG = require('../disputeguide');
const IS = require('../incidentscen');
const t = H.harness();

const s = H.seed(D);

console.log('== النوع موجود ==');
const types = D.getSettings().lists.incident_types;
t.ok('«وفاة» نوع في قايمة أنواع النزاعات', types.includes('وفاة'), JSON.stringify(types));
t.ok('«وفاة» في الافتراضي كمان (قاعدة جديدة)', (M.DEFAULT_LISTS.incident_types || []).includes('وفاة'));
t.ok('الترجمة الإنجليزية للنوع موجودة', /'وفاة': \['DEATH'/.test(H.read('i18n/lists-en.js')));

console.log('== إجراء الاستجابة ==');
const pb = DG.playbookFor('وفاة');
const keys = pb.steps.map((x) => x.k);
t.ok('الوفاة ليها إجراء مخصص مش «أخرى»', pb.key === 'وفاة', pb.key);
t.ok('الإجراء بيبدأ بالإسعاف والنجدة', keys.includes('emergency'));
t.ok('وفيه وقف النقلة', keys.includes('hold'));
t.ok('وفيه سلسلة الإبلاغ والتواصل مع الأهل', keys.includes('ops_chain') && keys.includes('family'));
t.ok('وفيه خطوة مطالبة ومستندات (من الذيل المشترك)', keys.includes('claim_file'));
t.ok('كل خطوة ليها وقت ومين بيعملها والدليل', pb.steps.every((x) => x.t && x.who && x.ev && x.phase));

console.log('== مسار الدليل ==');
const inc = H.code(D.insert('incidents', { date: '2026-12-20', type: 'وفاة', severity: 'جسيم', status: 'مفتوح', title: 'وفاة سواق على الطريق', details: 'واقعة على طريق القاهرة — الإسكندرية', operation: s.op }, 'test'));
let v = IS.view(inc);
t.ok('السجل مدعوم في مسار السيناريو', v.supported === true && v.scenario.ar === 'وفاة (سواق أو حد في الطريق أو الحمولة)');
let threw = null;
try { IS.save(inc, {}, { username: 'ops1', role: 'operations' }); } catch (e) { threw = e; }
t.ok('السجل مش بيكتمل من غير محضر واسم المتوفى', !!threw && /محضر/.test(threw.message), threw && threw.message);
threw = null;
try { IS.save(inc, { police_no: 'محضر ١٢٣ / قسم العجوزة' }, { username: 'ops1', role: 'operations' }); } catch (e) { threw = e; }
t.ok('محضر من غير المتوفى مرفوض', !!threw && /المتوفى/.test(threw.message), threw && threw.message);
v = IS.save(inc, { police_no: 'محضر ١٢٣ / قسم العجوزة', person: 'السواق', authority: 'النجدة' }, { username: 'ops1', role: 'operations' });
t.ok('بعد المحضر وبيان المتوفى: السجل مكتمل', v.complete === true, JSON.stringify(v.missing));
t.ok('رقم المحضر متسجل على السجل', D.db.prepare('SELECT sc_police_no FROM incidents WHERE code=?').get(inc).sc_police_no === 'محضر ١٢٣ / قسم العجوزة');

console.log('== قرار محمد: تنبيه لأعلى درجة، مفيش إيقاف تلقائي ==');
v = IS.view(inc);
t.ok('التنبيه اتفتح بدرجة «حرج»', !!v.alert && v.alert.severity === 'حرج', JSON.stringify(v.alert));
t.ok('نص التنبيه بيقول «محتاج قرار»', /محتاج قرار/.test(v.alert.title || ''), v.alert.title);
t.ok('التنبيه معاه ترجمة إنجليزية', /decision required/.test(v.alert.title_en || ''));
t.ok('قبل ما حد يشوفه: seen = false و needs_decision = true', v.alert.seen === false && v.alert.needs_decision === true);
const st0 = D.db.prepare('SELECT status, delivery_date FROM operations WHERE code=?').get(s.op);
t.ok('مفيش hold تلقائي على النقلة', v.auto_hold === false);
t.ok('حالة النقلة وميعاد التسليم ما اتغيروش', !!st0 && st0.status === 'جاري التنفيذ' && st0.delivery_date === null, JSON.stringify(st0));
let acked = IS.ackAlert(inc, { username: 'ops_mgr1', role: 'ops_mgr' });
t.ok('حد من الإدارة سجّل إنه شاف التنبيه', acked.ack_by === 'ops_mgr1' && !!acked.ack_at);
t.ok('الملحق بقى بيقول seen', IS.view(inc).alert.seen === true);
let bad = null;
try { IS.decideHold(inc, { decision: 'نوقف كل حاجة', note: 'تجربة' }, { username: 'ops_mgr1', role: 'ops_mgr' }); } catch (e) { bad = e; }
// MSA-0101 (١ يناير ٢٠٢٧): «لازم» بقت «يجب أن» في تحويل الفصحى — التيست كان مربوط بالنص القديم.
  t.ok('قرار مش من القايمة مرفوض', !!bad && /القرار يجب أن يكون/.test(bad.message), bad && bad.message);
bad = null;
try { IS.decideHold(inc, { decision: 'إيقاف النقلة', note: '' }, { username: 'ops_mgr1', role: 'ops_mgr' }); } catch (e) { bad = e; }
t.ok('قرار من غير سبب مرفوض', !!bad && /سبب القرار/.test(bad.message), bad && bad.message);
const dec = IS.decideHold(inc, { decision: 'إيقاف النقلة', note: 'قرار الإدارة: وقف لحد ما المحضر يخلص' }, { username: 'admin1', role: 'admin' });
t.ok('القرار اليدوي بيتسجل باسم صاحبه ووقته', dec.decision === 'إيقاف النقلة' && dec.decision_by === 'admin1' && !!dec.decision_at);
t.ok('والسبب متسجل مع القرار', /المحضر/.test(dec.decision_note || ''));
const st1 = D.db.prepare('SELECT status FROM operations WHERE code=?').get(s.op);
t.ok('القرار ما بيغيّرش حالة النقلة لوحده', st1.status === 'جاري التنفيذ');

console.log('== الشاشة ==');
t.ok('مسارات السيناريو موصولة بالسيرفر', /incidentscen'\)\.route\(ctx\)/.test(H.read('server.js')));
t.ok('مسار تسجيل مشاهدة التنبيه وقرار الإيقاف موجودين', /alert-ack/.test(H.read('incidentscen.js')) && /hold-decision/.test(H.read('incidentscen.js')));
t.ok('كتالوج السيناريوهات فيه النوع بعنوانه الإنجليزي', IS.catalog().some((x) => x.type === 'وفاة' && x.en));

t.done();
