'use strict';
// test/2954-dwell-alert.named.test.cjs — 2954 تنبيه تجاوز وقت الانتظار
//   المبدأ: مفيش حساب جديد للعطلة — الموديول بيقرا dwell.compute (المصدر الواحد)، والتنبيه واحد لكل بلوك.
//   الفيكستشر بيبني dwell_json حقيقي (علامات) ويسيب dwell.compute يحسب — مش بنحقن ساعات جاهزة.
const S = require('./_stubdb').install();
const D = require('../db');
const DW = require('../dwell');
const NT = require('../notify');
const A = require('../dwellalert');
const R = require('./_stubdb').runner();

D.db.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, name TEXT, role TEXT, party TEXT, active INTEGER DEFAULT 1)');
D.db.exec("INSERT INTO users(id,username,name,role,party,active) VALUES(11,'c11','عميل','client','CL-1',1),(21,'a21','وكيل','agent','AG-1',1),(12,'c12','عميل٢','client','CL-1',1),(31,'x31','غريب','client','CL-9',1)");
D.db.exec("CREATE TABLE operations (code TEXT PRIMARY KEY, status TEXT, client TEXT, agent TEXT, supplier TEXT, dwell_json TEXT, is_test INTEGER DEFAULT 0)");
D.setSetting('det_block_hours', 6);
D.setSetting('det_rate_amount', 500);

const T0 = Date.parse('2026-12-20T08:00:00+02:00');
const iso = (h) => new Date(T0 + h * 3600000).toISOString();
const marks = (loadH, unloadH) => {
  const m = { load_arrived: { at: iso(0), by: 21, role: 'agent' } };
  if (loadH != null) m.load_done = { at: iso(loadH), by: 21, role: 'agent' };
  if (unloadH != null) { m.unload_arrived = { at: iso(loadH), by: 21, role: 'agent' }; m.unload_done = { at: iso(unloadH), by: 21, role: 'agent' }; }
  return m;
};
const put = (code, status, mk) => D.db.prepare('INSERT OR REPLACE INTO operations(code,status,client,agent,supplier,dwell_json,is_test) VALUES(?,?,?,?,?,?,0)')
  .run(code, status, 'CL-1', 'AG-1', 'AG-1', JSON.stringify({ marks: mk }));
const row = (code) => D.db.prepare('SELECT * FROM operations WHERE code=?').get(code);

put('OP-A', 'جاري التنفيذ', marks(7, null));
put('OP-B', 'تم التسليم', marks(7, 9));

// ١) العطلة نفسها من dwell.compute — مش رقم محقون
const cA = DW.compute(row('OP-A'));
R.ok(cA && cA.hours && Number(cA.hours.load) >= 6.9, '2954 · dwell.compute بيحسب ٧ ساعات انتظار من العلامات', cA && cA.hours);

// ٢) تحت الحد (٥ ساعات) مفيش تنبيه
put('OP-C', 'جاري التنفيذ', marks(5, null));
R.ok(A.checkTrip(row('OP-C')).length === 0, '2954 · ٥ ساعات < ٦ ⇒ مفيش تنبيه');

// ٣) فوق الحد ⇒ تنبيه واحد بالجهة والبلوك
const a1 = A.checkTrip(row('OP-A'));
R.ok(a1.length === 1 && a1[0].side === 'load' && Number(a1[0].block_no) === 1, '2954 · ٧ ساعات ⇒ تنبيه واحد، جهة التحميل، بلوك ١', a1.map(x => ({ side: x.side, block: x.block_no })));

// ٤) التنبيه وصل للعميل والوكيل
R.ok(Number(a1[0].recipients) >= 2 && Number(a1[0].sent) >= 1, '2954 · التنبيه اتبعت لعميل+وكيل (٢ مستلم على الأقل)', { recipients: a1[0].recipients, sent: a1[0].sent });

// ٥) التكرار: نفس البلوك مايتكررش
R.ok(A.checkTrip(row('OP-A')).length === 0, '2954 · نفس البلوك مايتكررش (UNIQUE trip+side+block)');

// ٦) بلوك تاني بعد ١٣ ساعة ⇒ تنبيه جديد
put('OP-D', 'جاري التنفيذ', marks(13, null));
const d1 = A.checkTrip(row('OP-D'));
const d2 = A.checkTrip(row('OP-D'));
R.ok(d1.length === 1 && Number(d1[0].block_no) === 2, '2954 · ١٣ ساعة ⇒ تنبيه البلوك الحالي (٢) مش تكرار للأول', d1.map(x => x.block_no));
R.ok(d2.length === 0, '2954 · البلوكين مايتكرروش في الـsweep اللي بعده');

// ٧) النقلة المقفولة: العطلة اللي خلصت مالهاش تنبيه جديد
R.ok(A.checkTrip(row('OP-B')).length === 0, '2954 · النقلة المقفولة «تم التسليم» مالهاش تنبيه');

// ٨) الإشعار اتسجل فعلاً
const notes = (S.notes || []);
const sent = notes.filter(x => x && x.n && x.n.kind === 'dwell_alert');
R.ok(sent.length >= 1 && /انتظار/.test(String(sent[0].n.title || '')), '2954 · إشعار dwell_alert اتسجل بالعنوان الصح', sent.length ? { title: sent[0].n.title, tag: sent[0].n.tag, ids: sent[0].ids } : notes.length);

// ٩) الصفوف المخزّنة
const rows = A.list({});
R.ok(rows.length >= 2 && rows.every(r => r.trip && r.side && r.block_no != null), '2954 · الصفوف متخزنة بالبلوك والجهة', rows.length);

// ١٠) حماية الأدوار
R.ok(Array.isArray(A.ACTIVE) && A.ACTIVE.length > 0 && A.ACTIVE.indexOf('driver') === -1, '2954 · أدوار التنبيه مش فيها سواق', A.ACTIVE);

R.done('2954');
