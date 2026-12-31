'use strict';
// TEST-FILTER-ALL: سكربت زرع — بيقرا ويكتب بيانات تجريبية بطبيعته
// ============================================================================
// scripts/seedops.js — UJ-SEED-01: زرع بيانات تشغيل (١٠٠ رحلة على ٦٠ عربية).
//
// ليه: الشاشات والتقارير التشغيلية (الالتزام بالمواعيد، استخدام العربيات، الغرامات، الوقود)
// مش بتظهر أرقامها الحقيقية على قاعدة فاضية. demo.js بيزرع ٣ عربيات و٨ نقلات بس.
//
// القواعد:
//   • كل صف موسوم is_test=1 وملاحظاته فيها العلامة — التقارير المالية بتستثنيه، وزر «امسح بيانات العرض» بيمسحه.
//   • مفيش تعديل ولا حذف لأي صف موجود: بنضيف بس.
//   • إعادة التشغيل آمنة: لو العلامة موجودة بيقول كده وبيسيب الداتا زي ما هي (--force يمسح اللي زرعه هو الأول).
//   • مفيش أرقام موبايل حقيقية ولا إشعارات.
//
// التشغيل:
//   DATA_DIR=... node scripts/seedops.js --check
//   DATA_DIR=... node scripts/seedops.js --trips=100 --trucks=60
//   DATA_DIR=... node scripts/seedops.js --purge
// ============================================================================
const D = require('../db');

const MARK = 'تجريبي — زرع تشغيل (رحلة/عربية)';
const OPS = 100, TRUCKS = 60;
const T = (o) => Object.assign({ notes: MARK, approval: 'معتمد', approval_by: 'مدير النظام', approval_at: D.now().slice(0, 10), source: 'موظف', is_test: 1 }, o);
const hasT = (e) => { try { return D.db.prepare(`PRAGMA table_info("${e}")`).all().some((r) => r.name === 'is_test'); } catch (e) { return false; } };
const TESTW = 'CAST(COALESCE(is_test,0) AS REAL)<>0';   // is_test بيتخزن '1.0' نص في بعض القواعد — المقارنة بـ=1 بتفشل
const marked = (e) => { try { return D.db.prepare(`SELECT ${hasT(e) ? 'code' : 'id AS code'} FROM "${e}" WHERE ${hasT(e) ? TESTW + ' AND ' : ''}notes=?`).all(MARK); } catch (e) { return []; } };
const ENT = ['operations', 'offers', 'trucks', 'trailers', 'drivers', 'parties'];
function count() { const o = {}; for (const e of ENT) o[e] = marked(e).length; return o; }
const day = (offset) => { const d = new Date(Date.now() - offset * 864e5); return d.toISOString().slice(0, 10); };

// الخطة: الأعداد والتوزيع — دالة نقية بتتست لوحدها
function plan(trips, trucks) {
  const nOps = Math.max(1, +trips || OPS), nTrucks = Math.max(1, +trucks || TRUCKS);
  const statuses = ['مقفلة مالياً', 'تم التسليم', 'تم التسليم', 'في الطريق', 'تم التحميل', 'جاري التنفيذ'];
  const rows = [];
  for (let i = 0; i < nOps; i++) {
    const st = statuses[i % statuses.length];
    const done = st === 'تم التسليم' || st === 'مقفلة مالياً';
    const start = day(60 - Math.floor(i * 60 / nOps));            // موزّعة على آخر ٦٠ يوم
    const late = i % 7 === 0;                                     // ~١٤٪ متأخرة عشان تقرير الغرامة يبان
    const promised = day(60 - Math.floor(i * 60 / nOps) - 4);
    rows.push({
      i, truckIndex: i % nTrucks, status: st, done,
      start_date: start,
      delivery_date: done ? (late ? day(1) : start) : null,
      promised,
      c_rate: 12000 + (i % 5) * 1000, s_rate: 10000 + (i % 5) * 800, tons: 10 + (i % 4) * 5,
    });
  }
  return { trips: nOps, trucks: nTrucks, rows };
}

function seed(opts) {
  const o = opts || {};
  const U = o.user || 'النظام', ins = (e, row) => D.insert(e, row, U);
  const p = plan(o.trips, o.trucks);
  const have = count();
  if (have.operations && !o.force) return { ok: false, error: 'بيانات زرع التشغيل موجودة بالفعل (' + have.operations + ' رحلة). استعمل --force لإعادة الزرع أو --purge للمسح.', counts: have };
  if (have.operations && o.force) purge(U);
  const out = { n: {}, codes: { trucks: [], ops: [] } };
  D.tx(() => {
    const clients = [1, 2, 3].map((i) => ins('parties', T({ name: 'عميل زرع تشغيل ' + i, type: 'عميل مباشر', phone: '0100000020' + i, address: 'القاهرة — تجريبي', status: 'نشط' })));
    const suppliers = [1, 2, 3].map((i) => ins('parties', T({ name: 'مورد زرع تشغيل ' + i, type: 'مورد', phone: '0100000021' + i, address: 'الجيزة — تجريبي', status: 'نشط' })));
    const drivers = [1, 2, 3, 4, 5, 6].map((i) => ins('drivers', T({ name: 'سائق زرع تشغيل ' + i, phone: '0100000022' + i, license_no: 'SEED-DL-' + i, license_class: 'مهنية أولى', status: 'نشط', supplier: suppliers[i % 3] })));
    const trucks = [];
    for (let t = 0; t < p.trucks; t++) {
      const code = ins('trucks', T({ head_plate: 'زرع تشغيل ' + (9000 + t), type: ['تريلا ستارة', 'تريلا مفتوحة', 'قلاب', 'براد'][t % 4], status: t % 9 === 0 ? 'متاحة' : 'في عملية', tons: 20 + (t % 5) * 5, supplier: suppliers[t % 3] }));   // UJ-SEED-01 (٣١ ديسمبر ٢٠٢٦): السواق حقل على النقلة (meta.js:513) مش على العربية — العمود «driver» مش موجود على trucks فالزرع كان بيرمي DINSERT-UNKNOWN-COLUMN ويسكت
      trucks.push(code);
    }
    out.codes.trucks = trucks;
    for (const r of p.rows) {
      const cl = clients[r.i % 3], sp = suppliers[r.i % 3];
      const ofr = ins('offers', T({ date: r.start_date, client: cl, from_place: ['القاهرة', 'الإسكندرية', 'أسيوط'][r.i % 3], to_place: ['أسوان', 'المنيا', 'مرسى مطروح'][r.i % 3], cargo: 'بضاعة زرع تشغيل', tons: r.tons, trucks_needed: 1, calc: 'بالنقلة (مبلغ مقطوع)', price: r.c_rate, deliver_by: r.promised, need_waybill: 'لا', has_custody: 'لا', status: 'تم الاتفاق' }));
      const op = ins('operations', T({
        offer: ofr, start_date: r.start_date, delivery_date: r.delivery_date, driver: drivers[r.i % 6], truck: trucks[r.truckIndex],
        calc: 'بالنقلة (مبلغ مقطوع)', c_rate: r.c_rate, c_class: 'شركة', c_vat_rate: 0.14, s_rate: r.s_rate, tons: r.tons,
        status: r.status, client_ok: r.done ? 'موافق' : null, client_ok_at: r.done ? D.now() : null,
        settled: r.status === 'مقفلة مالياً' ? 'نعم' : null, has_custody: 'لا', need_waybill: 'لا', waybill_status: 'غير مطلوبة', supplier_snap: sp,
      }));
      out.codes.ops.push(op);
    }
    out.n = { parties: 6, drivers: drivers.length, trucks: trucks.length, offers: p.rows.length, operations: p.rows.length };
  });
  D.bump(); D.audit(U, 'seed_ops', 'operations', '', out.n);
  return { ok: true, counts: count(), n: out.n };
}

function purge(user) {
  const del = {};
  D.tx(() => { for (const e of ENT) { try { del[e] = D.db.prepare(`DELETE FROM "${e}" WHERE ${hasT(e) ? TESTW + ' AND ' : ''}notes=?`).run(MARK).changes; } catch (e2) { del[e] = 0; } } });
  D.bump(); D.audit(user || 'النظام', 'seed_ops_purge', 'operations', '', del);
  return { ok: true, deleted: del };
}

module.exports = { seed, purge, count, plan, MARK, OPS, TRUCKS };

if (require.main === module) {
  const arg = (k, d) => { const m = process.argv.find((a) => a.startsWith('--' + k + '=')); return m ? m.split('=')[1] : d; };
  const check = process.argv.includes('--check'), doPurge = process.argv.includes('--purge'), force = process.argv.includes('--force');
  const cur = count();
  console.log('— الحالي —', JSON.stringify(cur));
  if (check) { const p = plan(arg('trips', OPS), arg('trucks', TRUCKS)); console.log('— الخطة —', p.trips + ' رحلة على ' + p.trucks + ' عربية'); process.exit(0); }
  const r = doPurge ? purge('سكربت الزرع') : seed({ trips: arg('trips', OPS), trucks: arg('trucks', TRUCKS), force, user: 'سكربت الزرع' });
  console.log(JSON.stringify(r));
  process.exit(r.ok === false ? 1 : 0);
}
