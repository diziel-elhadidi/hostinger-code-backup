'use strict';
// ============================================================================
// test/BOL-SCREEN-FORBIDDEN-FOR-PORTAL.test.js — البند: BOL-SCREEN-FORBIDDEN-FOR-PORTAL
//   الشرط: جلسة عميل (portal) مايفتحش شاشات البوليصة الداخلية (مركز التحكم · بوابة الإصدار ·
//   الإصدار) — 403 صريح، والستاف بيفتح. العميل يشوف بوليصته من مسار البوابة المخصص
//   (/api/portal/bols/<no>/print) مش من شاشات الستاف.
//   node test/BOL-SCREEN-FORBIDDEN-FOR-PORTAL.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('bolportal');
const T = H.harness('BOL-SCREEN-FORBIDDEN-FOR-PORTAL');

B.ins('parties', { code: 'CD-SC', name: 'عميل شاشة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
B.ins('trucks', { code: 'TR-SC', head_plate: 'ش ش ٣٣', type: 'تريلا', status: 'متاحة' });
B.ins('operations', { code: 'OP-SC', client: 'CD-SC', truck: 'TR-SC', receiver_name: 'مخزن', receiver_phone: '01000000001', status: 'جاري التنفيذ', start_date: '2026-12-29', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' });

const PTOK = B.sess(B.user('cd-sc', 'portal', { party: 'CD-SC' }));
const PCK = 'sid=' + PTOK + '; csid=' + PTOK;
const STOK = B.sess(B.user('ops-sc', 'operations', {}));
const SCK = 'sid=' + STOK + '; csid=' + STOK;

const ROUTES = [
  ['GET', '/api/bol/control/OP-SC', 'مركز تحكم الشحنة'],
  ['GET', '/api/bol/gate?op=OP-SC', 'بوابة الإصدار'],
  ['POST', '/api/bol/issue', 'إصدار البوليصة'],
];

(async () => {
  for (const [m, u, name] of ROUTES) {
    const r = await B.call(m, u, { cookie: PCK, body: m === 'POST' ? { op_code: 'OP-SC' } : undefined });
    T.ok(r.status === 403, 'BOL-SCREEN-FORBIDDEN-FOR-PORTAL: جلسة العميل على «' + name + '» ⇒ ٤٠٣', r.status + ' ' + String(r.body).slice(0, 100));
  }
  // الستاف مش محجوب (٤٠٣ مش هو الرد)
  for (const [m, u, name] of ROUTES) {
    const r = await B.call(m, u, { cookie: SCK, body: m === 'POST' ? { op_code: 'OP-SC' } : undefined });
    T.ok(r.status !== 403, 'BOL-SCREEN-FORBIDDEN-FOR-PORTAL: التشغيل مش محجوب على «' + name + '»', r.status);
  }
  // ومفيش بوليصة اتصدرت من محاولة العميل
  const c = B.D.db.prepare("SELECT COUNT(*) c FROM bols WHERE op_code='OP-SC'").get().c;
  T.ok(c === 0, 'BOL-SCREEN-FORBIDDEN-FOR-PORTAL: محاولة العميل ماأصدرتش بوليصة', String(c));
  T.done();
})();
