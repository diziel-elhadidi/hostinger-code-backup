'use strict';
// ============================================================================
// test/BOL-DEV-COMMENT-PRINTED.test.js — البند: BOL-DEV-COMMENT-PRINTED
//   الشرط: مفيش تعليق مطوّر بيتطبع على البوليصة (HTML المطبوع). أي نص تقني زي // أو /* */ أو
//   console.log أو TODO أو undefined/null حرفيًا في المستند = عيب مستند بيوصل للعميل.
//   الفحص على bol.printHtml لكل نسخة من نسخ البوليصة.
//   node test/BOL-DEV-COMMENT-PRINTED.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('boldev');
const T = H.harness('BOL-DEV-COMMENT-PRINTED');

B.ins('parties', { code: 'CD-DV', name: 'عميل مستند', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-DV', head_plate: 'م س ٩٩', type: 'تريلا', status: 'متاحة', head_exp: '2027-12-31' });
B.ins('drivers', { code: 'DR-DV', name: 'سواق مستند', phone: '01000000321', license_no: 'LIC-DV', license_exp: '2028-01-01', status: 'نشط' });
B.ins('offers', { code: 'ORD-DV', client: 'CD-DV', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'أسمنت', tons: 20, qty_plan: 20, status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28' });
B.ins('operations', { code: 'OP-DV', client: 'CD-DV', offer: 'ORD-DV', driver: 'DR-DV', truck: 'TR-DV', receiver_name: 'مخزن أسيوط', receiver_phone: '01000000001', status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 600, s_rate: 500, qty_plan: 20, qty_actual: 20, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' });

const BOL = require('../bol');
const bolNo = BOL.issue({ opCode: 'OP-DV', snapshot: BOL.buildSnapshot(B.D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-DV'), {}), isTest: false }, 'tester').bol_no;
const row = BOL.getByNo(bolNo) || BOL.get(bolNo);

const BAD = [
  [/(^|[^:])\/\/[^\s<]/, 'تعليق سطر //'],   // // مش http://
  [/console\.(log|warn|error)/, 'console.*'],
  [/TODO|FIXME|XXX/, 'TODO/FIXME'],
  [/>\s*undefined\s*</, 'undefined مطبوع'],
  [/>\s*null\s*</, 'null مطبوع'],
  [/\[object Object\]/, '[object Object]'],
  [/\bNaN\b/, 'NaN مطبوع'],
];
// منع إيجاب كاذب: المستند نفسه لازم يكون فيه محتوى فعلي (مش HTML فاضي بيعدّي الفحص)
{ const h0 = String(BOL.printHtml(row, 'client')); T.ok(h0.length > 2000 && /الأجرة|قيمة النقل/.test(h0) && /BOL-/.test(h0), 'BOL-DEV-COMMENT-PRINTED: المستند نفسه مليان (مش فحص على فاضي)', h0.length); }
for (const copy of ['client', 'carrier', 'receiver', 'agent', 'staff', 'internal']) {
  // بنشيل <style> لأن CSS فيه /* */ شرعي، والفحص على النص اللي بيوصل للقارئ
  const html = String(BOL.printHtml(row, copy)).replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '');
  const hits = BAD.filter(([re, label]) => re.test(html)).map(([, label]) => label);
  T.ok(hits.length === 0, 'BOL-DEV-COMMENT-PRINTED: نسخة «' + copy + '» نضيفة من نص المطوّر', hits.join(', '));
}
T.done();
