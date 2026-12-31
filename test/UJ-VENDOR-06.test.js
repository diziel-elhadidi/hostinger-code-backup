'use strict';
// ============================================================================
// UJ-VENDOR-06 — التسجيل كمورد من الإدارة: الأدمن بيسجّل طرف نوعه «مورد»
//   بتصنيفه (عام/فرد) من نفس مسار الأطراف، والتصنيف إجباري عند الإنشاء.
//   node test/UJ-VENDOR-06.test.js
// ============================================================================
const H = require('./_evharness').boot('ujvendor06');
const D = H.D;
const ADMIN = H.sess(H.user('v6_admin', 'admin', {}));
const PASS = []; const FAIL = [];
const ok = (c, l, x) => { if (c) { PASS.push(l); console.log('✓ ' + l + (x ? ' — ' + x : '')); } else { FAIL.push(l); console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const S = (r) => r.status + ' ' + String(r.body || '').slice(0, 140).replace(/\n/g, ' ');

(async () => {
  const noCls = await H.call('POST', '/api/parties', { cookie: ADMIN, body: { name: 'مورد بلا تصنيف', type: 'مورد', status: 'نشط', phone: '01000000701' } });
  ok(noCls.status === 400 && /تصنيف/.test(String(noCls.body || '')), 'مورد جديد من غير تصنيف = ٤٠٠', S(noCls));

  const okv = await H.call('POST', '/api/parties', { cookie: ADMIN, body: { name: 'مورد عام إثبات', type: 'مورد', supplier_class: 'عام', status: 'نشط', approval: 'معتمد', phone: '01000000702', national_id: '29001010000077' } });
  ok(okv.status === 200, 'مورد بتصنيف «عام» اتسجل', S(okv));
  const code = (okv.json && (okv.json.code || (okv.json.row && okv.json.row.code))) || null;
  const row = code ? D.db.prepare('SELECT type, supplier_class, status FROM parties WHERE code=?').get(code) : null;
  ok(row && row.type === 'مورد' && row.supplier_class === 'عام', 'الصف نوعه «مورد» وتصنيفه «عام»', JSON.stringify(row));

  const list = await H.call('GET', '/api/parties', { cookie: ADMIN });
  ok(String(list.body || '').includes(String(code || '')), 'المورد ظاهر في قايمة الأطراف', 'code=' + code);

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
