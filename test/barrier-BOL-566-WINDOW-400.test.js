'use strict';
// ============================================================================
// test/barrier-BOL-566-WINDOW-400.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «إصدار بوليصة ٥٦٦ بيفشل بنافذة 400» — POST /api/bol/issue بيرجّع 400
//   و error فيه كود إنجليزي جاف ('PRINT_GATE') من غير أي سبب مقروء، فالواجهة بتعرض
//   نافذة 400 فاضية والمستخدم مش عارف ينقص إيه.
//   الفحص بينادي الراوت الحقيقي على السيرفر الحقيقي ويقرا الرد نفسه.
//   node test/barrier-BOL-566-WINDOW-400.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('bol566window');
const T = H.harness('BOL-566-WINDOW-400');
const cookie = 'sid=' + B.sess(B.user('admin566', 'admin'));

// نقلة كاملة الأركان عمدًا من غير إعدادات الشركة ولا إقرار نموذج الشروط — البوابة لازم تقفل
B.ins('parties', { code: 'CL-566', name: 'عميل ٥٦٦', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-566', head_plate: 'ط ب ج ٥٦٦', type: 'تريلا', status: 'متاحة' });
B.ins('offers', { code: 'OF-566', client: 'CL-566', from_place: 'القاهرة', to_place: 'أسوان', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
B.ins('operations', { code: 'OP-566', offer: 'OF-566', truck: 'TR-566', status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا', is_test: 1 });

(async () => {
  const r = await B.call('POST', '/api/bol/issue', { cookie, body: { op_code: 'OP-566' } });
  const j = r.json || {};
  T.ok(r.status === 400, 'البوابة قافلة الإصدار: 400', r.status + ' ' + String(r.body).slice(0, 160));
  T.ok(j.code === 'PRINT_GATE', 'الكود المكني PRINT_GATE فضل موجود في code', j.code);
  const rs = Array.isArray(j.reasons) ? j.reasons : [];
  T.ok(rs.length > 0, 'الرد فيه أسباب القفل', rs.length);
  T.ok(typeof j.error === 'string' && j.error !== 'PRINT_GATE', 'error بقى نص مقروء مش كود جاف', j.error);
  T.ok(typeof j.error === 'string' && /شرط ناقص/.test(j.error), 'النص بيقول كام شرط ناقص', j.error);
  T.ok(typeof j.error === 'string' && rs.length > 0 && j.error.includes(String(rs[0])), 'أول سبب مقفول مكتوب في النص اللي الواجهة بتعرضه', j.error);
  T.ok(typeof j.error_en === 'string' && /Print gate closed/.test(j.error_en) && new RegExp('\\b' + rs.length + '\\b').test(j.error_en), 'نص إنجليزي بنفس العدد', j.error_en);
  T.ok(j.message === j.error, 'message مطابق للنص المقروء (لأي عميل بيقرا message)', j.message);
  T.ok(j.can_override === true, 'admin عنده مسار تجاوز مسجّل', j.can_override);

  // نفس النقلة بعد تجاوز مسجّل: الإصدار يمشي (يعني التغيير مش قافل المسار)
  const r2 = await B.call('POST', '/api/bol/issue', { cookie, body: { op_code: 'OP-566', bol_override: 'إصدار تجربة لحاجز النافذة' } });
  T.ok(r2.status === 200 && r2.json && r2.json.bol_no, 'الإصدار بالتجاوز المسجّل نجح', r2.status + ' ' + String(r2.body).slice(0, 160));
  T.ok(r2.json && Array.isArray(r2.json.waived) && r2.json.waived.length > 0, 'الرد بيقول الشروط اللي اتجاوزت', r2.json && r2.json.waived && r2.json.waived.length);
  T.done();
})();
