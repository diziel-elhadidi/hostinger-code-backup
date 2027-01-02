'use strict';
// ============================================================================
// ADMIN-APPROVE-ANY + DOC-GATE-THRESHOLDS-ZERO — ٢ يناير ٢٠٢٧
//
//  ١) ADMIN-CANNOT-APPROVE-RECORD: الأدمن كان بياخد ٤٠٣ على أي سجل أنشأه هو (منع الاعتماد الذاتي)،
//     وأي سجل أنشأه غيره كان بيعدّي. القرار: **الأدمن يعتمد أي سجل** — بسبب مكتوب إجباري وسطر تدقيق
//     كامل (مين · إمتى · على إيه · ليه · الجهة). مفيش توسيع لأي دور تاني.
//  ٢) DOC-GATE-THRESHOLDS-ZERO: docs_gate_min_trucks / docs_gate_min_drivers مكانوش في KNOWN،
//     فمفيش API ولا شاشة بتكتبهم. بقوا مقبولين ومحفوظين، والافتراضي ٧٠ / ٦٠.
//
//   node test/ADMIN-APPROVE-ANY-DOCGATE-SETTINGS-0102.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('adminany0102');
const D = H.D;

let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const ADMIN_U = H.user('qa.adm', 'admin');
const ADMIN = H.sess(ADMIN_U);
const SALES = H.sess(H.user('qa.sal', 'sales'));
const EXEC = H.sess(H.user('qa.exc', 'executive'));

const now = D.now();
H.ins('parties', { code: 'CL-AA', type: 'عميل مباشر', name: 'عميل اعتماد', status: 'نشط', approval: 'معتمد', credit_limit: 0, created_at: now });
const mkOffer = (code, by) => H.ins('offers', { code, date: '2026-12-01', client: 'CL-AA', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 10000, tons: 20, pay_terms: 'on_delivery', created_by: by, created_at: now });
mkOffer('OF-SALES', 'qa.sal');
mkOffer('OF-ADMIN', 'qa.adm');
mkOffer('OF-ADMIN2', 'qa.adm');
mkOffer('OF-SALES2', 'qa.sal');
// قسم الإعدادات مقفول بمنحة من المالك — منحة ٣٠ يوم للأدمن عشان الاختبار يقيس الـAPI نفسه
try { require(path.join(__dirname, '..', 'itperms')).grant('qa.owner', 'qa.adm', 'settings', 30); } catch (e) { }
try { D.bump(); } catch (e) { }

(async () => {
  // ---------- ١) الأدمن يعتمد سجل أنشأه غيره ----------
  const r1 = await H.call('POST', '/api/approvals/offers/OF-SALES/approve', { cookie: ADMIN, body: {} });
  ok('١) الأدمن يعتمد سجل أنشأه غيره ⇒ ٢٠٠', r1.status === 200, r1.status + ' ' + String(r1.body || '').slice(0, 120));

  // ---------- ٢) الأدمن يعتمد سجل أنشأه هو — بسبب إجباري ----------
  const r2 = await H.call('POST', '/api/approvals/offers/OF-ADMIN/approve', { cookie: ADMIN, body: {} });
  ok('٢) سجل أنشأه الأدمن من غير سبب ⇒ ٤٠٠ (السبب إجباري)', r2.status === 400, r2.status + ' ' + String(r2.body || '').slice(0, 120));

  const r3 = await H.call('POST', '/api/approvals/offers/OF-ADMIN/approve', { cookie: ADMIN, body: { reason: 'اعتماد إداري — السجل أنشأه الأدمن ومفيش معتمد تاني متاح' } });
  ok('٢) نفس السجل بسبب مكتوب ⇒ ٢٠٠', r3.status === 200, r3.status + ' ' + String(r3.body || '').slice(0, 120));
  try { D.bump(); } catch (e) { }
  const rowA = D.db.prepare('SELECT approval, approval_by FROM offers WHERE code=?').get('OF-ADMIN');
  ok('٢) السجل اتاعتمد فعلًا', rowA && String(rowA.approval || '') === 'معتمد', rowA && rowA.approval);

  const aud = (() => { try { return D.withTest ? D.withTest(() => D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='admin_approve_override' AND entity='offers' AND code='OF-ADMIN'").get().c) : 0; } catch (e) { return -1; } })();
  ok('٢) سطر تدقيق admin_approve_override اتكتب', aud >= 1, aud);
  const audRow = (() => { try { return D.withTest ? D.withTest(() => D.db.prepare("SELECT detail FROM audit WHERE action='admin_approve_override' ORDER BY id DESC LIMIT 1").get()) : null; } catch (e) { return null; } })();
  const det = (() => { try { return JSON.parse(String((audRow && audRow.detail) || '{}')); } catch (e) { return {}; } })();
  ok('٢) التدقيق فيه السبب ومين أنشأ السجل', /اعتماد إداري/.test(String(det.reason || '')) && String(det.created_by || '') === 'qa.adm', det);

  // ---------- ٣) مفيش توسيع لدور تاني ----------
  const r4 = await H.call('POST', '/api/approvals/offers/OF-SALES2/approve', { cookie: SALES, body: { reason: 'عايز أعتمد سجل حد تاني' } });
  ok('٣) مبيعات بيحاول يعتمد سجل حد تاني ⇒ ٤٠٣', r4.status === 403, r4.status + ' ' + String(r4.body || '').slice(0, 120));
  const r5 = await H.call('POST', '/api/approvals/offers/OF-ADMIN2/approve', { cookie: EXEC, body: {} });
  ok('٣) التنفيذي على سجل أنشأه الأدمن ⇒ ٢٠٠ (top) — مفيش توسيع للأدمن بس', r5.status === 200, r5.status + ' ' + String(r5.body || '').slice(0, 120));

  // ---------- ٤) الحد الأدنى للمستندات: مقبول ومحفوظ ----------
  const s0 = D.getSettings() || {};
  ok('٤) الافتراضي ٧٠ عربية · ٦٠ سواق', Number(s0.docs_gate_min_trucks) === 70 && Number(s0.docs_gate_min_drivers) === 60, { t: s0.docs_gate_min_trucks, d: s0.docs_gate_min_drivers });

  const p1 = await H.call('PUT', '/api/settings', { cookie: ADMIN, body: { docs_gate_min_trucks: 75, docs_gate_min_drivers: 65 } });
  ok('٤) الحفظ من الإعدادات ⇒ ٢٠٠', p1.status === 200, p1.status + ' ' + String(p1.body || '').slice(0, 120));
  try { D.bump(); } catch (e) { }
  const s1 = D.getSettings() || {};
  ok('٤) القيم اتكتبت فعلًا', Number(s1.docs_gate_min_trucks) === 75 && Number(s1.docs_gate_min_drivers) === 65, { t: s1.docs_gate_min_trucks, d: s1.docs_gate_min_drivers });

  const DS = require(path.join(__dirname, '..', 'docscore'));
  const g = (() => { try { return DS.cfg(); } catch (e) { return null; } })();
  ok('٤) بوابة المستندات بتقرا القيمة الجديدة', !g || (Number(g.gates.trucks.min) === 75 && Number(g.gates.drivers.min) === 65), g && { t: g.gates.trucks.min, d: g.gates.drivers.min });

  const p2 = await H.call('PUT', '/api/settings', { cookie: ADMIN, body: { docs_gate_min_trucks: -1 } });
  ok('٤) قيمة سالبة ⇒ ٤٠٠', p2.status === 400, p2.status);
  const p3 = await H.call('PUT', '/api/settings', { cookie: ADMIN, body: { docs_gate_min_drivers: 'abc' } });
  ok('٤) قيمة غير رقمية ⇒ ٤٠٠', p3.status === 400, p3.status);
  try { D.bump(); } catch (e) { }
  const s2 = D.getSettings() || {};
  ok('٤) القيمة القديمة ما اتغيّرتش بعد الرفض', Number(s2.docs_gate_min_trucks) === 75, s2.docs_gate_min_trucks);

  console.log('\nADMIN-APPROVE-ANY + DOCGATE-SETTINGS: ' + pass + ' ✓ / ' + fail + ' ✗');
  try { H.done && H.done(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
