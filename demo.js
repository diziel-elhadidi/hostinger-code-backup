'use strict';
// بيانات عرض تجريبية: موسومة is_test=1 وملاحظاتها فيها العلامة، فالتقارير المالية تستثنيها وتُمسح بزر. لا أرقام تليفون حقيقية ولا أسرار ولا إشعارات لأحد.
const D = require('./db');
const MARK = 'تجريبي — بيانات عرض ديزل';
const T = (o) => Object.assign({ notes: MARK, approval: 'معتمد', approval_by: 'مدير النظام', approval_at: D.now().slice(0, 10), source: 'موظف', is_test: 1 }, o);
const hasT = (e) => D.db.prepare(`PRAGMA table_info("${e}")`).all().some(r => r.name === 'is_test');
const TESTW = 'CAST(COALESCE(is_test,0) AS REAL)<>0';   // is_test بيتخزن '1.0' نص في بعض القواعد — المقارنة بـ=1 كانت بتخلي المسح ما يمسحش حاجة
// ١ يناير ٢٠٢٧ (FND-01): صفوف العرض موسومة is_test=1، و`db.prepare` بيضيف فلتر `is_test=0` على أي قراءة
//   إلا جوه سياق عرض (`D.withTest`). فلما الشاشة بتقرا عدّادها من غير السياق ده، بتشوف صفر دايمًا —
//   فكان الزرع «بينجح» والعدّاد بيقول مفيش حاجة، والحارس اللي بيمنع الزرع المكرر مكانش بيشتغل.
//   الإصلاح: القراءة والمسح بيتعملوا **جوه** سياق العرض، والفلتر نفسه زي ما هو (العزل مقصود).
const inShow = (fn) => { try { return D.withTest(fn); } catch (e) { return fn(); } };
const demoRows = (e) => inShow(() => D.db.prepare(`SELECT code FROM "${e}" WHERE ${hasT(e) ? TESTW + ' AND ' : ''}notes=?`).all(MARK).map(r => r.code));
const ENT = ['operations', 'offers', 'trucks', 'trailers', 'drivers', 'parties', 'ledger'];
function count() { const o = {}; for (const e of ENT) { try { o[e] = demoRows(e).length; } catch { o[e] = 0; } } return o; }
function seed(user) {
  const c = count(); if (c.operations || c.parties) return { ok: false, error: 'بيانات العرض موجودة بالفعل. امسحها أولًا إن أردت إعادة زرعها.', counts: c };
  const U = user || 'النظام';
  //   الأعمدة بتتقرا من PRAGMA وقت التشغيل، وأي حقل مش موجود على الجدول بيتسجّل في `dropped`
  //   وبيتقال في اللوج — مفيش شيل بالسكوت.
  const _cols = (e) => { const rows = D.db.prepare('PRAGMA table_info("' + String(e).replace(/"/g, '') + '")').all(); if (!rows.length) throw new Error('DEMO-SEED: الجدول «' + e + '» مش موجود'); return new Set(rows.map((r) => r.name)); };
  const dropped = [];
  const ins = (e, o) => {
    const c = _cols(e); const keep = {}; const miss = [];
    for (const [k, v] of Object.entries(o)) { if (c.has(k)) keep[k] = v; else miss.push(k); }
    if (miss.length) dropped.push({ entity: e, fields: miss });
    return D.insert(e, keep, U);
  };
  const out = {};
  D.tx(() => {
    const cl = [ins('parties', T({ name: 'عميل تجريبي (عرض) أ', type: 'عميل مباشر', phone: '01000000101', address: 'القاهرة — تجريبي', status: 'نشط' })), ins('parties', T({ name: 'عميل تجريبي (عرض) ب', type: 'عميل مباشر', phone: '01000000102', address: 'الإسكندرية — تجريبي', status: 'نشط' }))];
    const sp = [ins('parties', T({ name: 'مورد تجريبي (عرض) أ', type: 'مورد', phone: '01000000111', address: 'الجيزة — تجريبي', status: 'نشط' })), ins('parties', T({ name: 'مورد تجريبي (عرض) ب', type: 'مورد', phone: '01000000112', address: '6 أكتوبر — تجريبي', status: 'نشط' }))];
    const dr = [1, 2, 3].map(i => ins('drivers', T({ name: 'سائق تجريبي (عرض) ' + i, phone: '0100000012' + i, license_no: 'DEMO-DL-00' + i, license_class: 'مهنية أولى', status: 'نشط', address: 'القاهرة — تجريبي' })));
    const tl = [1, 2, 3].map(i => ins('trailers', T({ plate: 'عرض تجريبي ' + (7000 + i), type: 'ستارة', status: 'متاحة', supplier: sp[i % 2], tons: 12, axles: 3, chassis: 'DEMO-TRL-00' + i, year: 2020 })));
    const tk = [1, 2, 3].map(i => ins('trucks', T({ head_plate: 'عرض تجريبي ' + (8000 + i), trailer: tl[i - 1], type: 'تريلا ستارة', status: i === 3 ? 'متاحة' : 'في عملية', tons: 30, supplier: sp[i % 2] })));
    const ofr = [0, 1, 2].map(i => ins('offers', T({ date: D.now().slice(0, 10), client: cl[i % 2], from_place: 'القاهرة', to_place: ['أسيوط', 'الإسكندرية', 'أسوان'][i], cargo: 'بضاعة تجريبية', tons: 10, trucks_needed: 1, calc: 'بالنقلة (مبلغ مقطوع)', price: 12000 + i * 1000, need_waybill: 'لا', has_custody: 'لا', status: 'تم الاتفاق' })));
    const sts = ['جاري التنفيذ', 'جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم', 'تم التسليم', 'مقفلة مالياً', 'ملغاة'];
    out.ops = sts.map((st, i) => { const k = i % 3, today = D.now().slice(0, 10), done = ['تم التسليم', 'مقفلة مالياً'].includes(st);
      return ins('operations', T({ offer: ofr[k], start_date: today, driver: dr[k], truck: tk[k], trailer_code: tl[k], calc: 'بالنقلة (مبلغ مقطوع)', c_rate: 12000 + k * 1000, c_class: 'شركة', c_vat_rate: 0.14, s_rate: 10000 + k * 1000, status: st, delivery_date: done ? today : null, client_ok: done ? 'موافق' : null, client_ok_at: done ? D.now() : null, settled: st === 'مقفلة مالياً' ? 'نعم' : null, cancel_reason: st === 'ملغاة' ? 'عملية عرض تجريبية ملغاة' : null, has_custody: 'لا', need_waybill: 'لا', waybill_status: 'غير مطلوبة', supplier_snap: sp[k % 2] })); });
    // قيود حسابات تجريبية على العمليات المسلّمة: فاتورة عميل + فاتورة مورد + تحصيل للمقفلة (موسومة تجريبي، لا تدخل الضرائب ولا تصدير المحاسب)
    const today2 = D.now().slice(0, 10); let nl = 0;
    sts.forEach((st, i) => { if (!['تم التسليم', 'مقفلة مالياً'].includes(st)) return; const k = i % 3, op = out.ops[i], c = 12000 + k * 1000, sup = 10000 + k * 1000, L = (o) => { ins('ledger', T(Object.assign({ date: today2, operation: op }, o))); nl++; };
      L({ type: 'فاتورة عميل', party: cl[k % 2], net: c, vat: Math.round(c * 0.14) }); L({ type: 'فاتورة مورد', party: sp[k % 2], net: sup, vat: 0 });
      if (st === 'مقفلة مالياً') { L({ type: 'تحصيل من عميل', party: cl[k % 2], net: Math.round(c * 1.14), method: 'تحويل بنكي', ref_no: 'DEMO-PAY-001' }); L({ type: 'سداد لمورد', party: sp[k % 2], net: sup, method: 'تحويل بنكي', ref_no: 'DEMO-PAY-002' }); } });
    out.nl = nl;
    out.n = { parties: 4, drivers: 3, trailers: 3, trucks: 3, offers: 3, operations: sts.length, ledger: nl };
  });
  D.bump(); D.audit(U, 'demo_seed', 'settings', '', out.n);
  if (dropped.length) { try { console.log('[demo-seed] حقول مش موجودة على الجداول (اتسابت بره الإدراج): ' + JSON.stringify(dropped)); } catch (e) { } }
  return { ok: true, counts: count(), dropped };
}
function purge(user) {
  const ops = demoRows('operations'), blocked = [];
  for (const e of ['ledger', 'expenses', 'custody', 'rent_bills']) { try { const cols = D.db.prepare(`PRAGMA table_info("${e}")`).all().map(r => r.name); if (cols.includes('operation') && ops.length) { const n = D.db.prepare(`SELECT COUNT(*) n FROM "${e}" WHERE operation IN (${ops.map(() => '?').join(',')}) AND CAST(COALESCE(is_test,0) AS REAL)=0`).get(...ops).n; if (n) blocked.push(e + ':' + n); } } catch {} }
  if (blocked.length) return { ok: false, error: 'توجد سجلات حقيقية مرتبطة بعمليات العرض (' + blocked.join('، ') + '). ما اتمسحش حاجة.' };
  const del = {}; D.tx(() => { for (const e of ENT) { try { del[e] = inShow(() => D.db.prepare(`DELETE FROM "${e}" WHERE ${hasT(e) ? TESTW + ' AND ' : ''}notes=?`).run(MARK).changes); } catch { del[e] = 0; } } });
  D.bump(); D.audit(user || 'النظام', 'demo_purge', 'settings', '', del); return { ok: true, deleted: del };
}
module.exports = { seed, purge, count, MARK };
