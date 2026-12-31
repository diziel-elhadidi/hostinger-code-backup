'use strict';
// ============================================================================
// UJ-SOP-8 — لوحة التشغيل اليومية
//   لوحة قراءة: صورة اليوم من نفس بيانات التشغيل (النقلات وحالاتها) + الاستثناءات
//   (نقلة جارية من غير عربية/سواق · نواقص مستندات · استغاثات مفتوحة · عجز مفتوح).
//
// التشغيل: node test/UJ-SOP-8.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const H = require('./_evharness').boot('ujsop8');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + l); };
const J = (s) => { try { return JSON.parse(String(s)); } catch (e) { return null; } };

(async () => {
  const t = H.D.now();
  const today = String(t).slice(0, 10);
  const yest = new Date(Date.parse(t) - 86400000).toISOString().slice(0, 10);
  H.ins('trucks', { code: 'TRK-D1', head_plate: 'ط ب ع 7788', type: 'تريلا', status: 'متاحة', created_at: t });
  H.ins('drivers', { code: 'DRV-D1', name: 'سواق يومي', status: 'نشط', created_at: t });
  const mk = (code, status, date, truck, driver) => H.ins('operations', { code, status, start_date: date, c_rate: 5000, c_cur: 'جنيه', approval: 'معتمد', truck: truck || null, driver: driver || null, created_at: t });
  mk('OD-1', 'في الطريق', today, 'TRK-D1', 'DRV-D1');   // جارية ومسندة
  mk('OD-2', 'جاري التنفيذ', today, null, null);          // جارية من غير عربية ولا سواق
  mk('OD-3', 'تم التسليم', today, 'TRK-D1', 'DRV-D1');   // خلصت
  mk('OD-4', 'في الطريق', yest, 'TRK-D1', 'DRV-D1');     // إمبارح — مش في لوحة النهارده
  H.D.bump();

  const admin = H.user('sop8.mgr', 'admin', {});
  const ck = H.sess(admin);

  console.log('== اللوحة بترد بأرقام اليوم ==');
  const r = await H.call('GET', '/api/opsdaily', { cookie: ck });
  ok(r.status === 200, 'اللوحة ردت ٢٠٠', r.status + ' ' + String(r.body).slice(0, 160));
  const d = J(r.body) || {};
  ok(d.date === today, 'تاريخ اللوحة هو النهارده', d.date + ' مقابل ' + today);
  ok(d.today && d.today.total === 3, '٣ نقلات النهارده (نقلة إمبارح مش محسوبة)', JSON.stringify(d.today));
  ok(d.today.moving === 2, 'اتنين جارية', String(d.today.moving));
  ok(d.today.delivered === 1, 'واحدة اتسلّمت', String(d.today.delivered));
  ok(d.counts && d.counts['في الطريق'] === 1 && d.counts['جاري التنفيذ'] === 1 && d.counts['تم التسليم'] === 1, 'العدّاد لكل حالة مطابق', JSON.stringify(d.counts));

  console.log('== الاستثناءات ==');
  ok(d.exceptions && d.exceptions.unassigned === 1, 'نقلة جارية من غير عربية/سواق = استثناء واحد', JSON.stringify(d.exceptions));
  ok(Array.isArray(d.attention) && d.attention.some((x) => x.code === 'OD-2'), 'النقلة الناقصة اسمها ظاهر في الاهتمام', JSON.stringify(d.attention));

  console.log('== يوم تاني بالفلتر ==');
  const ry = await H.call('GET', '/api/opsdaily?date=' + yest, { cookie: ck });
  const dy = J(ry.body) || {};
  ok(dy.date === yest && dy.today.total === 1, 'فلتر التاريخ بيرجّع نقلات اليوم ده بس', JSON.stringify(dy.today));

  console.log('== البوابة والصلاحيات ==');
  const noSess = await H.call('GET', '/api/opsdaily', {});
  ok(noSess.status === 401, 'من غير جلسة ⇒ 401', noSess.status);
  H.ins('parties', { code: 'CL-S8', name: 'عميل', type: 'عميل مباشر', status: 'نشط', created_at: t });
  const cuid = H.user('sop8.client', 'portal', { party: 'CL-S8' });
  const ck2 = H.sess(cuid);
  const forb = await H.call('GET', '/api/opsdaily', { cookie: ck2 });
  ok(forb.status === 403, 'حساب بوابة ⇒ ممنوع (لوحة داخلية)', forb.status);

  console.log('== الشاشة موجودة ومتوصلة ==');
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/async function pageDaily\(/.test(APP), 'في دالة شاشة للوحة (pageDaily)');
  ok(/api\('opsdaily'\)/.test(APP), 'الشاشة بتنادي /api/opsdaily');
  ok(/لوحة التشغيل اليومية/.test(APP), 'عنوان الشاشة «لوحة التشغيل اليومية»');

  console.log(fails ? 'UJ-SOP-8: ' + fails + ' فاشل' : 'UJ-SOP-8: كله ناجح · 0 فاشل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); process.exit(1); });
