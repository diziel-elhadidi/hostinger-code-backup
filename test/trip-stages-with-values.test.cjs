'use strict';
// بند TRIP-STAGES-WITH-VALUES — قيمة لكل مرحلة + تقدير النولون وقيمة البضاعة.
//   الشريط: جاري التنفيذ · تم التحميل · في الطريق · تم التسليم
//   المراحل: استلام العهدة · استلام البضاعة · تسليم البضاعة
//   node test/trip-stages-with-values.test.cjs
const { DatabaseSync } = require('node:sqlite');
const { create, STAGES, STRIP } = require('../stagevalues.js');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓ ' + name); }
  else { fail++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); }
};
const throws = (fn, name, status) => {
  try { fn(); fail++; console.log('✗ ' + name + ' — مفيش رفض'); }
  catch (e) {
    if (status && e.status !== status) { fail++; console.log('✗ ' + name + ' — رفض بكود ' + e.status + ' مش ' + status + ': ' + e.message); return; }
    pass++; console.log('✓ ' + name + ' (' + e.message + ')');
  }
};

function boot() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE operations (code TEXT PRIMARY KEY, status TEXT, price REAL, client TEXT)');
  db.exec("INSERT INTO operations (code,status,price,client) VALUES ('OP-1','تم التحميل',15000,'C1'),('OP-2','تم التسليم',9000,'C1'),('OP-3','جاري التنفيذ',null,'C1')");
  const audited = [];
  const clock = { t: '2026-12-28T10:00:00Z' };
  const sv = create({ db, now: () => clock.t, audit: (by, action, entity, id, detail) => audited.push({ by, action, entity, id, detail }) });
  sv.ensure();
  return { db, sv, audited, clock };
}

// 1) الجدول والأعمدة
{
  const { db, sv } = boot();
  sv.ensure(); // تاني مرة — لازم تبقى آمنة
  const cols = new Set(db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name));
  ok(cols.has('goods_value') && cols.has('freight_estimate') && cols.has('goods_value_cur'), 'أعمدة القيم اتضافت على النقلة');
  const t = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='trip_stage_values'").get();
  ok(!!t, 'جدول قيم المراحل موجود');
  ok(STAGES.length === 3 && STRIP.length === 4, '٣ مراحل و٤ حالات على الشريط', STAGES.join(' · '));
}

// 2) قيمة البضاعة وتقدير النولون
{
  const { sv, audited } = boot();
  const v = sv.declare('OP-1', { goods_value: 250000, freight_estimate: 15000, cur: 'EGP' }, 'ops1');
  ok(v.goods_value === 250000, 'قيمة البضاعة محفوظة', String(v.goods_value));
  ok(v.freight_estimate === 15000, 'تقدير النولون محفوظ', String(v.freight_estimate));
  ok(v.goods_value_by === 'ops1' && !!v.goods_value_at, 'مين وإمتى مسجلين', v.goods_value_by + ' / ' + v.goods_value_at);
  const a = audited.find((x) => x.action === 'trip_values_declare');
  ok(a && a.detail.after.goods_value === 250000 && a.detail.before.goods_value === null, 'التدقيق فيه قبل وبعد');
}

// 3) تصريح جزئي: قيمة بضاعة من غير نولون (والعكس)
{
  const { sv } = boot();
  const v = sv.declare('OP-1', { goods_value: 100000 }, 'ops1');
  ok(v.goods_value === 100000 && v.freight_estimate === null, 'قيمة بضاعة لوحدها');
  const v2 = sv.declare('OP-1', { freight_estimate: 12000 }, 'ops1');
  ok(v2.goods_value === 100000 && v2.freight_estimate === 12000, 'النولون اتضاف والقيمة القديمة مااتغيرتش', v2.goods_value + '/' + v2.freight_estimate);
}

// 4) رفض القيم الغلط
{
  const { sv } = boot();
  throws(() => sv.declare('OP-1', {}, 'ops1'), 'تصريح من غير أي قيمة مرفوض', 400);
  throws(() => sv.declare('OP-1', { goods_value: -5 }, 'ops1'), 'قيمة بضاعة سالبة مرفوضة', 400);
  throws(() => sv.declare('OP-1', { goods_value: 'كلام' }, 'ops1'), 'قيمة بضاعة مش رقم مرفوضة', 400);
  throws(() => sv.declare('OP-1', { freight_estimate: -1 }, 'ops1'), 'تقدير نولون سالب مرفوض', 400);
  throws(() => sv.declare('OP-9', { goods_value: 10 }, 'ops1'), 'نقلة مش موجودة ٤٠٤', 404);
  throws(() => sv.declare('', { goods_value: 10 }, 'ops1'), 'رقم النقلة مطلوب', 400);
}

// 5) قيمة لكل مرحلة
{
  const { sv, audited } = boot();
  sv.setStage('OP-1', 'استلام العهدة', { value: 250000, note: 'عهدة بضاعة كاملة' }, 'driver1');
  sv.setStage('OP-1', 'استلام البضاعة', { value: 250000 }, 'agent1');
  const v = sv.setStage('OP-1', 'تسليم البضاعة', { value: 250000 }, 'client1');
  ok(v.stages['استلام العهدة'].value === 250000, 'قيمة مرحلة العهدة', String(v.stages['استلام العهدة'].value));
  ok(v.stages['تسليم البضاعة'].by === 'client1', 'اللي سجّل التسليم مسجل');
  ok(v.stage_total === 750000, 'مجموع المراحل = ٧٥٠٠٠٠', String(v.stage_total));
  ok(v.complete === true, 'المراحل التلاتة كاملة');
  ok(v.stage_vs_price === 750000 - 15000, 'الفرق عن سعر النقلة محسوب للعرض', String(v.stage_vs_price));
  ok(audited.filter((x) => x.action === 'trip_stage_value_set').length === 3, 'كل مرحلة اتسجلت في التدقيق');
}

// 6) تعديل قيمة مرحلة — بيتسجل بالتغيير
{
  const { sv, audited } = boot();
  sv.setStage('OP-1', 'استلام البضاعة', { value: 200000 }, 'agent1');
  const v = sv.setStage('OP-1', 'استلام البضاعة', { value: 240000 }, 'agent1');
  ok(v.stages['استلام البضاعة'].value === 240000, 'التعديل اتحفظ', String(v.stages['استلام البضاعة'].value));
  const ch = audited.filter((x) => x.action === 'trip_stage_value_change');
  ok(ch.length === 1 && ch[0].detail.before === 200000 && ch[0].detail.after === 240000, 'التدقيق فيه قبل وبعد', JSON.stringify(ch[0] && ch[0].detail));
  ok(v.stages['استلام البضاعة'] && Object.keys(v.stages).length === 3, 'مرحلة واحدة لكل اسم — مفيش تكرار');
}

// 7) رفض المراحل الغلط
{
  const { sv } = boot();
  throws(() => sv.setStage('OP-1', 'تحميل', { value: 10 }, 'x'), 'اسم مرحلة مش معروف مرفوض', 400);
  throws(() => sv.setStage('OP-1', 'استلام العهدة', {}, 'x'), 'مرحلة من غير قيمة مرفوضة', 400);
  throws(() => sv.setStage('OP-1', 'استلام العهدة', { value: -10 }, 'x'), 'قيمة مرحلة سالبة مرفوضة', 400);
  throws(() => sv.setStage('OP-1', 'استلام العهدة', { value: 'abc' }, 'x'), 'قيمة مرحلة مش رقم مرفوضة', 400);
  throws(() => sv.setStage('OP-9', 'استلام العهدة', { value: 10 }, 'x'), 'نقلة مش موجودة ٤٠٤', 404);
}

// 8) القفل بعد التسليم
{
  const { sv } = boot();
  throws(() => sv.declare('OP-2', { goods_value: 5000 }, 'ops1'), 'تعديل قيمة بضاعة بعد التسليم مرفوض', 409);
  throws(() => sv.setStage('OP-2', 'تسليم البضاعة', { value: 5000 }, 'ops1'), 'قيمة مرحلة بعد التسليم مرفوضة', 409);
  const v = sv.get('OP-2');
  ok(v.locked === true, 'النقلة المسلّمة معلّمة مقفولة');
}

// 9) الشريط بالقيم — تراكمي على الحالات
{
  const { sv } = boot();
  sv.declare('OP-1', { goods_value: 250000, freight_estimate: 15000 }, 'ops1');
  sv.setStage('OP-1', 'استلام العهدة', { value: 250000 }, 'driver1');
  sv.setStage('OP-1', 'استلام البضاعة', { value: 250000 }, 'agent1');
  const s = sv.strip('OP-1');
  ok(s.states.length === 4, '٤ حالات على الشريط', String(s.states.length));
  ok(s.states[0].values.length === 0, 'جاري التنفيذ: مفيش قيم لسه');
  ok(s.states[1].values.length === 2 && s.states[1].total === 500000, 'تم التحميل: العهدة + البضاعة', String(s.states[1].total));
  ok(s.states[2].values.length === 2, 'في الطريق: نفس القيم محمولة');
  ok(s.states[3].values.length === 2, 'تم التسليم: لسه مفيش قيمة تسليم مسجلة', String(s.states[3].values.length));
  ok(s.states[1].current === true, 'الحالة الحالية معلّمة', String(s.status));
  ok(s.states[0].passed === true && s.states[3].passed === false, 'اللي فات واللي جاي معلّمين');
  ok(s.goods_value === 250000 && s.freight_estimate === 15000, 'قيم النقلة على الشريط');
  ok(s.complete === false, 'الشريط لسه ناقص مرحلة');
}

// 10) بعد تسجيل التسليم — الشريط بيكتمل
{
  const { sv } = boot();
  sv.setStage('OP-1', 'استلام العهدة', { value: 100 }, 'a');
  sv.setStage('OP-1', 'استلام البضاعة', { value: 200 }, 'a');
  sv.setStage('OP-1', 'تسليم البضاعة', { value: 300 }, 'a');
  const s = sv.strip('OP-1');
  ok(s.complete === true && s.states[3].values.length === 3, 'التسليم بيكمّل الشريط', String(s.states[3].values.length));
  ok(s.states[3].total === 600, 'مجموع الحالة الأخيرة = كل المراحل', String(s.states[3].total));
}

// 11) سعر النقلة مش موجود — الفرق بيتعرض null مش صفر
{
  const { sv } = boot();
  sv.setStage('OP-3', 'استلام العهدة', { value: 500 }, 'a');
  const v = sv.get('OP-3');
  ok(v.price === null && v.stage_vs_price === null, 'مفيش سعر: مفيش فرق وهمي');
  ok(v.stage_total === 500, 'المجموع بيتحسب برضه', String(v.stage_total));
}

// 12) القيمة صفر مسموحة (بضاعة بدون قيمة معلنة)، والفاصلة العشرية بتتقرب
{
  const { sv } = boot();
  sv.setStage('OP-1', 'استلام العهدة', { value: 0 }, 'a');
  const v = sv.setStage('OP-1', 'استلام البضاعة', { value: 1234.567 }, 'a');
  ok(v.stages['استلام العهدة'].value === 0, 'صفر قيمة مقبولة');
  ok(v.stages['استلام البضاعة'].value === 1234.57, 'التقريب لقرشين', String(v.stages['استلام البضاعة'].value));
}

// 13) سعر النقلة من العمود الحقيقي: client_price لما price مش موجود
{
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE operations (code TEXT PRIMARY KEY, status TEXT, client_price REAL)');
  db.exec("INSERT INTO operations (code,status,client_price) VALUES ('OP-9','تم التحميل',15000)");
  const sv = create({ db, now: () => '2026-12-28T10:00:00Z', audit: () => {} });
  sv.ensure();
  sv.setStage('OP-9', 'استلام العهدة', { value: 10000 }, 'a');
  sv.setStage('OP-9', 'استلام البضاعة', { value: 8000 }, 'a');
  const v = sv.get('OP-9');
  ok(v.price === 15000, 'السعر اتقرا من client_price', String(v.price));
  ok(v.stage_vs_price === 3000, 'الفرق ٣٠٠٠ = ١٨٠٠٠ − ١٥٠٠٠', String(v.stage_vs_price));
}


// 14) الراوتات: مسار العميل/الوكيل ومسار الستاف
{
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE operations (code TEXT PRIMARY KEY, status TEXT, price REAL, client TEXT, offer TEXT, truck TEXT)');
  db.exec('CREATE TABLE offers (code TEXT PRIMARY KEY, client TEXT)');
  db.exec('CREATE TABLE trucks (code TEXT PRIMARY KEY, agent TEXT)');
  db.exec("INSERT INTO offers (code,client) VALUES ('OF-1','C1')");
  db.exec("INSERT INTO trucks (code,agent) VALUES ('TR-1','A1')");
  db.exec("INSERT INTO operations (code,status,price,client,offer,truck) VALUES ('OP-1','تم التحميل',15000,'C1','OF-1','TR-1')");
  const sv = create({ db, now: () => '2026-12-28T10:00:00Z', audit: () => {} });
  sv.ensure();
  let got = null;
  const ctx = (party, b) => ({ res: {}, party, b: b || {}, u: { username: party }, send: (r, code, body) => { got = { code, body }; return true; },
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; }, nf: (m) => { const e = new Error(m); e.status = 404; throw e; } });

  got = null;
  ok(sv.serve(['api', 'trip', 'OP-1', 'stages'], 'GET', ctx('C1')) === true && got.body.states.length === 4, 'العميل يقرا شريط نقلة بتاعته');
  ok(sv.canSee('A1', 'OP-1') === true, 'وكيل العربية شايف');
  throws(() => sv.serve(['api', 'trip', 'OP-1', 'stages'], 'GET', ctx('C2')), 'طرف بره النقلة مرفوض', 403);
  throws(() => sv.serve(['api', 'trip', 'OP-9', 'stages'], 'GET', ctx('C1')), 'نقلة مش موجودة مرفوض', 403);

  got = null;
  ok(sv.serve(['api', 'trip', 'OP-1', 'stage-value'], 'POST', ctx('C1', { stage: 'تسليم البضاعة', value: 250000 })) === true, 'العميل يسجل قيمة التسليم');
  ok(got.body.stages['تسليم البضاعة'].value === 250000, 'القيمة اتحفظت من الراوت', String(got.body.stages['تسليم البضاعة'].value));

  const st = (isStaff, b) => ({ res: {}, u: { username: 'ops1' }, isStaff, b: b || {}, send: (r, code, body) => { got = { code, body }; return true; } });
  throws(() => sv.serveStaff(['trips', 'OP-1', 'stages'], 'GET', st(false)), 'غير الستاف مايستخدمش مسار الستاف', 403);
  got = null;
  ok(sv.serveStaff(['trips', 'OP-1', 'stages'], 'GET', st(true)) === true && got.body.states.length === 4, 'الستاف يقرا الشريط');
  got = null;
  ok(sv.serveStaff(['trips', 'OP-1', 'values'], 'POST', st(true, { goods_value: 300000, freight_estimate: 15000 })) === true, 'الستاف يصرح قيمة البضاعة والنولون');
  ok(got.body.goods_value === 300000 && got.body.freight_estimate === 15000, 'القيم اتحفظت من الراوت', got.body.goods_value + '/' + got.body.freight_estimate);
  got = null;
  ok(sv.serveStaff(['trips', 'OP-1', 'stage-value'], 'POST', st(true, { stage: 'استلام العهدة', value: 300000 })) === true, 'الستاف يسجل قيمة مرحلة');
  ok(sv.serve(['api', 'trip', 'OP-1', 'other'], 'GET', ctx('C1')) === false, 'راوت مش معروف بيرجع false');
  ok(sv.serveStaff(['trips', 'OP-1', 'other'], 'GET', st(true)) === false, 'راوت ستاف مش معروف بيرجع false');
}

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
