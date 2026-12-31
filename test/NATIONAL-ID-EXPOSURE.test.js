'use strict';
// NATIONAL-ID-EXPOSURE — بند: «الرقم القومي بيظهر كامل في ردود الـAPI بدل ما يتقنّع».
// المطلوب: أي رد API لجلسة تشغيل/مكتب مايحملش رقم قومي كامل (١٤ رقم) — يتقنّع لآخر ٤.
const N = require('./_named')('NATIONAL-ID-EXPOSURE');
const H = require('./_evharness').boot('nidexp');
(async () => {
  const ck = H.sess(H.user('qa-ops-nid', 'operations'));
  const nid = '30001161882707';
  const d = N.codeOf(H.D.insert('drivers', { name: 'سواق رقم قومي', phone: '01000003400', status: 'معتمد', approval: 'معتمد', national_id: nid, license_exp: '2028-12-31', is_test: 0 }, 'test'));
  const { DatabaseSync } = require('node:sqlite');
  const raw = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db'));
  try { raw.prepare('UPDATE drivers SET is_test=0 WHERE code=?').run(d); } finally { raw.close(); }
  const paths = ['/api/drivers?limit=50', '/api/drivers/' + encodeURIComponent(d), '/api/meta'];
  const leaks = [];
  for (const p of paths) {
    const r = await H.call('GET', p, { cookie: ck });
    if (String(r.body || '').includes(nid)) leaks.push(p);
  }
  N.ok(leaks.length === 0, 'الرقم القومي الكامل مش ظاهر في ردود الـAPI', leaks.join(' · '));
  N.done();
})();
