'use strict';
// ============================================================================
// test/nid-mask-parties-list.test.js — «الرقم القومي ظاهر كامل في القايمة لكل من عنده قراءة»
//   بند من «عيوب الشاشات». الفحص: طرف برقم قومي حقيقي، ثم قراءة القايمة بحسابين —
//   مبيعات (قراءة عادية) وأدمن — والتأكد إن الرقم مقنّع للأول وكامل للتاني.
//   التشغيل: node test/nid-mask-parties-list.test.js
// ============================================================================
const H = require('./_evharness').boot('nidmask' + Date.now());
const j = (r) => { try { return JSON.parse(r.body); } catch (e) { return {}; } };
const code = (x) => j(x).code || (j(x).row && j(x).row.code) || '';
const findRow = (list, c) => (Array.isArray(list) ? list.find((r) => String(r.code) === String(c)) : null);

(async () => {
  const admin = H.user('qa.nidmask.admin', 'admin'); const ckA = H.sess(admin);
  const emp = await H.call('POST', '/api/employees', { cookie: ckA, body: { name: 'سيلز قناع', role: 'سيلز', scope: 'كل الأقسام', phone: '01000004001' } });
  const empCode = code(emp);
  const NID = '29501011235999';
  const p = await H.call('POST', '/api/parties', { cookie: ckA, body: { name: 'عميل قناع', type: 'عميل شركة', commercial_reg: 'CR-M1', national_id: NID, phone: '01000004002', sales_emp: empCode } });
  const pc = code(p);
  H.ok(!!pc, '١) الطرف اتعمل برقم قومي', p.status + ' ' + String(p.body).slice(0, 120));

  const sales = H.user('qa.nidmask.sales', 'sales'); const ckS = H.sess(sales);
  const ra = await H.call('GET', '/api/parties', { cookie: ckA });
  const rs = await H.call('GET', '/api/parties', { cookie: ckS });
  const la = j(ra).parties || j(ra).rows || j(ra);
  const ls = j(rs).parties || j(rs).rows || j(rs);
  const rowA = findRow(la, pc), rowS = findRow(ls, pc);
  H.ok(!!rowA, '٢) الأدمن شايف الصف في القايمة', ra.status + ' ' + String(ra.body).slice(0, 120));
  H.ok(!!rowS, '٣) المبيعات شايفين الصف في القايمة', rs.status + ' ' + String(rs.body).slice(0, 120));

  const nidA = rowA ? String(rowA.national_id || '') : '';
  const nidS = rowS ? String(rowS.national_id || '') : '';
  H.ok(nidA.replace(/\D/g, '') === NID, '٤) الأدمن بيشوف الرقم كامل', nidA);
  H.ok(nidS !== '' && nidS !== NID && /\*/.test(nidS), '٥) المبيعات بيشوفوا الرقم مقنّع (مش كامل)', nidS || 'فاضي');

  console.log('\nNID-MASK-PARTIES: ' + H.pass + ' ✓ / ' + H.fail + ' ✗');
  process.exit(H.fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
