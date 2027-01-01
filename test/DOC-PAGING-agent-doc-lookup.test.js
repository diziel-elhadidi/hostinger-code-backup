'use strict';
// ============================================================================
// DOC-PAGING — توكن الوكيل مايفوّتش مستندات: الفلترة بالنطاق لازم تسبق الـLIMIT
//   node test/DOC-PAGING-agent-doc-lookup.test.js
//
// العيب: البحث بالاسم في /api/docs-api/doc/:name كان بيجيب أحدث ١٠ مستندات
// (LIMIT 10) وبعدها يفلتر بأقسام التوكن. فلو فيه ١٠ مستندات أحدث خارج نطاق
// التوكن، المستند اللي جوه النطاق «بيختفي» ويرجع 404. الصح: النطاق في الـSQL.
// ============================================================================
const H = require('./_evharness').boot('docpaging');
const D = H.D;
const ok = H.ok;
const row = (sql, ...a) => D.db.prepare(sql).get(...a);

(async () => {
try {
  const admin = H.user('dpadmin', 'admin');
  const adminCk = H.sess(admin);

  // توكن وكيل على قسم الفواتير بس
  const mk = await H.call('POST', '/api/documents/tokens', { cookie: adminCk, body: { name: 'وكيل الفواتير', sections: ['invoices'] } });
  const raw = mk.json && (mk.json.token || mk.json.raw || (mk.json.doc && mk.json.doc.token));
  ok(mk.status === 200 && !!raw, '١) توكن وكيل اتعمل على قسم «الفواتير» بس', mk.status + ' ' + JSON.stringify(mk.json || {}).slice(0, 160));
  if (!raw) { H.done(); return; }

  // ١٠ مستندات أحدث خارج النطاق + ٢ أقدم داخل النطاق بنفس الجزء من الاسم
  const ins = (name, section) => H.ins('documents', { code: 'DOC-' + Math.random().toString(36).slice(2, 8).toUpperCase(), name, section, kind: 'pdf', size: 100, stored: 'x.pdf', mime: 'application/pdf', uploaded_at: new Date().toISOString(), deleted_at: null });
  const inA = ins('فاتورة-نقل-قديمة-أ.pdf', 'invoices');
  const inB = ins('فاتورة-نقل-قديمة-ب.pdf', 'invoices');
  for (let i = 1; i <= 10; i++) ins('فاتورة-نقل-قديمة-أ-' + i + '.pdf', 'other');
  // نتأكد إن اللي جوه النطاق أقدم من العشرة (يعني خارج أول ١٠)
  const newest = D.db.prepare("SELECT id FROM documents WHERE name LIKE '%فاتورة-نقل%' ORDER BY id DESC LIMIT 10").all().map((r) => r.id);
  ok(!newest.includes(inA) && !newest.includes(inB), '٢) المستندان اللي جوه النطاق أقدم من أحدث ١٠ (الشرط اللي بيفجّر العيب)', newest.join(','));

  const auth = { authorization: 'Bearer ' + raw };
  const hit = await H.call('GET', '/api/docs-api/doc/' + encodeURIComponent('فاتورة-نقل-قديمة-أ'), { headers: auth });
  ok(hit.status === 200 && String(hit.json.id || '') === String(inA), '٣) الوكيل بيوصل للمستند اللي جوه نطاقه بالاسم (مش 404)', hit.status + ' ' + JSON.stringify(hit.json || {}).slice(0, 140));

  const outside = await H.call('GET', '/api/docs-api/doc/' + encodeURIComponent('فاتورة-نقل-1'), { headers: auth });
  ok(outside.status === 404 || outside.status === 403, '٤) المستند بره النطاق مايتفتحش (٤٠٣/٤٠٤)', outside.status);
} catch (e) {
  ok(false, 'استثناء غير متوقع', e && e.stack || e);
}
H.done();
})();
