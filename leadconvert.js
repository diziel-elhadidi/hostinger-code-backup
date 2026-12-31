'use strict';
// ============================================================================
// leadconvert.js — UJ-AQC-4 (2026-12-21): تحويل العميل المحتمل إلى عميل.
// كان جوه server.js كدالة داخلية، فمفيش أي اختبار يقدر يشغّله. اتنقل هنا زي ما هو
// بالحرف (نفس الترتيب ونفس الخطوات) وserver.js بينادي عليه — السلوك متغيرش، بقى قابل للاختبار.
//   - الطرف الجديد بنفس بيانات الفرصة + موظف السيلز، وبيعدي على نفس تحقق الهوية (ID).
//   - العروض وعروض الأسعار والتعليقات وسجل التواصل بتتنقل للعميل، والفرصة بتبقى «تم الفوز».
// ============================================================================
const D = require('./db');
const K = require('./compute');
const AP = require('./approve');
const ID = require('./identity');

function toClient(ex, type, u, bad) {
  const badF = bad || ((m) => Object.assign(new Error(m), { status: 400 }));
  // نفس شروط المسار، وبتتنفّذ هنا كمان عند الكتابة نفسها: مفيش طرف بنوع مش عميل، ومفيش تحويل مرتين
  if (!['عميل مباشر', 'عميل باطن'].includes(String(type || ''))) throw badF('اختر نوع العميل (مباشر أو باطن)');
  if (ex && ex.client) throw badF('تم تحويله بالفعل إلى ' + ex.client);
  return D.tx(() => {
    const np = { name: ex.name, type: type, phone: ex.phone, contact: ex.contact, address: ex.address, reg_date: K.todayISO(), status: 'نشط', sales_emp: ex.sales_emp, notes: ex.notes };
    AP.stampNew('parties', np, u); ID.canonize('parties', np); ID.check('parties', np, null, K.computeAll(), badF, { skip: { leads: ex.code } });
    const c = D.insert('parties', np, u.username);
    D.update('leads', ex.code, { client: c, stage: 'تم الفوز' }, u.username);
    D.db.prepare('UPDATE sales_quotes SET client=? WHERE lead=? AND client IS NULL').run(c, ex.code);   // عروض الأسعار (المبيعات) بتنتقل للعميل الجديد
    const offs = D.db.prepare('UPDATE offers SET client=? WHERE lead=? AND client IS NULL').run(c, ex.code).changes;   // عروض الفرصة بتتنقل للعميل الجديد
    D.db.prepare("UPDATE comments SET ref_e='parties', ref_code=? WHERE ref_e='leads' AND ref_code=?").run(c, ex.code);
    const moved = D.db.prepare('UPDATE interactions SET party=?, lead=NULL WHERE lead=?').run(c, ex.code).changes; D.bump(); D.audit(u.username, 'lead_convert', 'leads', ex.code, { client: c, interactions_moved: moved, offers_moved: offs });
    return c;
  });
}

module.exports = { toClient };
