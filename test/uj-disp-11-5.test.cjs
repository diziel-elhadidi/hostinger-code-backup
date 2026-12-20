'use strict';
// UJ-DISP-11-5 — سرقة البضاعة: سجل نزاع + صور + مطالبة، ومحضر الشرطة أساس أي مطالبة.
const H = require('./_ujops');
const { D } = H.boot('disp115');
const M = require('../meta');
const DG = require('../disputeguide');
const IS = require('../incidentscen');
const t = H.harness();

const s = H.seed(D);

console.log('== النوع والإجراء ==');
t.ok('«سرقة بضاعة» نوع في قايمة النزاعات', D.getSettings().lists.incident_types.includes('سرقة بضاعة'));
t.ok('الترجمة الإنجليزية موجودة', /'سرقة بضاعة': \['CARGO_THEFT'/.test(H.read('i18n/lists-en.js')));
const pb = DG.playbookFor('سرقة بضاعة');
t.ok('إجراء مخصص للسرقة', pb.key === 'سرقة بضاعة', pb.key);
t.ok('بيبدأ بالبلاغ الفوري للشرطة', pb.steps[0].k === 'police');
t.ok('وفيه إبلاغ العميل وتقدير القيمة والمتابعة', ['customer', 'value', 'followup'].every((k) => pb.steps.some((x) => x.k === k)));

console.log('== مسار الدليل: صور + مطالبة + محضر ==');
const inc = H.code(D.insert('incidents', { date: '2026-12-20', type: 'سرقة بضاعة', severity: 'جسيم', status: 'مفتوح', title: 'سرقة ٤٠ كيس أسمنت', details: 'اتفتحت العربية في الطريق', operation: s.op }, 'test'));
let v = IS.view(inc);
t.ok('السجل مدعوم كسيناريو سرقة بضاعة', v.supported === true);
t.ok('قبل أي دليل: ناقص محضر ومطالبة وصور', v.missing.length === 3, JSON.stringify(v.missing));
let threw = null;
try { IS.save(inc, { stolen_qty: '40' }, { username: 'ops1', role: 'operations' }); } catch (e) { threw = e; }
t.ok('كمية من غير محضر مرفوضة', !!threw && /محضر/.test(threw.message), threw && threw.message);
v = IS.save(inc, { police_no: 'محضر ٧٧ / قسم طنطا', stolen_qty: '40', last_seen_at: '2026-12-20T04:00:00Z' }, { username: 'ops1', role: 'operations' });
t.ok('بعد المحضر: ناقص مطالبة وصور', v.missing.length === 2 && v.missing.some((x) => /مطالبة/.test(x)), JSON.stringify(v.missing));
D.db.prepare('UPDATE incidents SET claim=? WHERE code=?').run(18000, inc);
D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)")
  .run('incidents', inc, 'صورة', 'مكان السرقة', 'image/jpeg', 1024, 'x.jpg', D.now(), 'ops1');
v = IS.view(inc);
t.ok('بعد المطالبة والصورة: السجل مكتمل', v.complete === true, JSON.stringify(v.missing));
t.ok('قيمة المطالبة ظاهرة على السجل', v.claim === 18000);
t.ok('عدد الصور ظاهر', v.photos === 1);

console.log('== المطالبة مربوطة بسجل النزاع نفسه ==');
t.ok('خانة قيمة المطالبة على سجل النزاع', !!M.entities.incidents.fields.find((f) => f.k === 'claim'));
t.ok('مرفقات النزاع مسموحة في السجل', (M.ATTACH_ENTITIES || []).includes('incidents'));

t.done();
