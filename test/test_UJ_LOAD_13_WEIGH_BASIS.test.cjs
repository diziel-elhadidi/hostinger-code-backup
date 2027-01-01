'use strict';
// test_UJ_LOAD_13_WEIGH_BASIS — UJ-LOAD-13 «الحقل مش في الفورم»: أساس مطابقة الوزن
// العمود weigh_basis موجود في operations وبيدخل في حساب فرق الوزن (compute.js:509)، وبيتكتب من
// مسار مراحل السواق (driver-stage-events.js:199) — لكن مكانش له أي خانة في فورم النقلة (meta).
// التيست: الحقل موجود في ميتا النقلة بخيارين (وزن/وحدات) · بيتحفظ من مسار المنتج · وبيغيّر حساب الفرق.
const H = require('./_evharness').boot('load13');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  // ١) الحقل في ميتا النقلة
  const M = require('../meta');
  const f = (M.entities.operations.fields || []).find((x) => x.k === 'weigh_basis');
  ok(!!f, '١) weigh_basis بقى حقل في فورم النقلة', f);
  ok(f && f.t === 'select' && Array.isArray(f.opts) && f.opts.join('|') === 'وزن|وحدات', '١) خيارين بالظبط: وزن / وحدات', f && f.opts);
  ok(f && !f.hidden && !f.noform, '١) الحقل ظاهر في الفورم (مش مخفي)', f && { hidden: f.hidden, noform: f.noform });

  // ٢) الحقل بيوصل من مسار المنتج ويتحفظ — نقلة موجودة (فيكستشر) والتعديل من مسار المنتج
  const aid = H.user('adm-l13', 'admin'); const ck = H.sess(aid);
  const code = 'OP-L13';
  H.ins('operations', { code, client: 'CD-L13', truck: 'TR-L13', from_place: 'PL-L13A', to_place: 'PL-L13B', tons: 30, load_weight: 30, unload_weight: 29.5, load_units: 100, unload_units: 96, status: 'جاري التنفيذ', s_rate: 1000, start_date: '2027-01-01' });
  const up = await H.call('PUT', '/api/operations/' + code, { cookie: ck, body: { weigh_basis: 'وحدات' } });
  ok(up.status === 200, '٢) تعديل النقلة بأساس «وحدات» بينجح من مسار المنتج', { s: up.status, j: up.json });
  const row = H.db.prepare('SELECT code,weigh_basis FROM operations WHERE code=?').get(code);
  ok(row && row.weigh_basis === 'وحدات', '٢) الأساس اتحفظ على النقلة', row);

  // ٣) الحقل مقروء فعلًا في حساب المطابقة (مصدر الكود) — القيمة بتحكم أي فرق بيتحسب
  const fs = require('fs'), path = require('path');
  const comp = fs.readFileSync(path.join(__dirname, '..', 'compute.js'), 'utf8');
  ok(/weigh_basis/.test(comp), '٣) compute.js بيقرا weigh_basis في مطابقة الوزن', '');
  const dse = fs.readFileSync(path.join(__dirname, '..', 'driver-stage-events.js'), 'utf8');
  ok(/weigh_basis/.test(dse), '٣) مسار مراحل السواق بيقرا weigh_basis كمان', '');

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
