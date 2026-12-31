'use strict';
// NATIONAL-ID-EXPOSURE — مسارات بوابة الإسناد ما تسرّبش الرقم القومي كامل؛ نفس تقنيع /api/drivers.
// القياس الحي (٣٠/١٢ ٤:٥١م): assign-gate/check وassign-gate/report كانوا بيرجّعوا الرقم كامل لكل الـ١٦٢ سواق.
// القاعدة: التقنيع من دالة واحدة (nidguard) — كامل للأدمن/HR بس، آخر ٤ أرقام لأي حد تاني.
const DIR = require('./_drill').mk('nidexp-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('nidexp');
const NG = require('../nidguard');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } else console.log('✓ ' + m); };
const NIDS = { 'DR-001': '29501011234567', 'DR-002': '29802201267891', 'DR-003': '30105011294562' };   // أكواد محافظات صحيحة (الرقم القومي بيتفحص)
const runOf14 = (s) => (String(s || '').match(/(?<!\d)\d{14}(?!\d)/g) || []);

(async () => {
  try {
    for (const code of Object.keys(NIDS)) {
      H.ins('drivers', { code, name: 'سواق ' + code, status: 'نشط', national_id: NIDS[code], license_exp: '2027-12-31', phone: '01000000000' });
    }
    const ops = H.user('ops-nid', 'operations');
    const ck = H.sess(ops);
    const adm = H.user('admin-nid', 'admin');
    const ack = H.sess(adm);

    // ١) assign-gate/check — سائق واحد
    const c1 = await H.call('GET', '/api/assign-gate/check?driver=DR-001', { cookie: ck });
    ok(c1.status === 200, '١) assign-gate/check بيرد ٢٠٠', c1.status);
    const s1 = JSON.stringify(c1.json || {});
    ok(runOf14(s1).length === 0, '٢) assign-gate/check ما بيرجّعش أي رقم قومي كامل', runOf14(s1).join(','));
    ok(s1.includes(NIDS['DR-001'].slice(-4)) && !s1.includes(NIDS['DR-001']), '٣) آخر ٤ أرقام ظاهرة والباقي مقنّع', (c1.json && c1.json.nid && c1.json.nid.nid) || s1.slice(0, 120));

    // ٢) assign-gate/report — كل السواق
    const c2 = await H.call('GET', '/api/assign-gate/report?blocked=1', { cookie: ck });
    ok(c2.status === 200, '٤) assign-gate/report بيرد ٢٠٠', c2.status);
    const s2 = JSON.stringify(c2.json || {});
    ok(runOf14(s2).length === 0, '٥) التقرير ما بيرجّعش ولا رقم قومي كامل', runOf14(s2).slice(0, 3).join(','));
    const rows = (c2.json && (c2.json.rows || c2.json.list)) || [];
    ok(rows.length === 3, '٦) التقرير فيه الـ٣ سواقين', rows.length);
    const allMasked = rows.every((r) => { const v = String((r.nid && r.nid.nid) || ''); return !v || NG.isMasked(v); });
    ok(allMasked, '٧) كل صف في التقرير رقمه مقنّع', rows.map((r) => (r.nid && r.nid.nid) || '-').join(' | '));

    // ٣) drvgate/check — المسار التالت اللي بيرجّع السواق
    const c3 = await H.call('GET', '/api/drvgate/check?driver=DR-001', { cookie: ck });
    ok(c3.status === 200, '٨) drvgate/check بيرد ٢٠٠', c3.status);
    ok(runOf14(JSON.stringify(c3.json || {})).length === 0, '٩) drvgate/check ما بيرجّعش رقم كامل', JSON.stringify(c3.json).slice(0, 200));

    // ٤) /api/drivers نفسه — المرجع اللي المفروض يكون مقنّع (نفس الدالة)
    const c4 = await H.call('GET', '/api/drivers/DR-001', { cookie: ck });
    ok(c4.status === 200, '١٠) /api/drivers/DR-001 بيرد ٢٠٠', c4.status);
    const s4 = JSON.stringify(c4.json || {});
    ok(runOf14(s4).length === 0, '١١) /api/drivers مقنّع برضه (المرجع)', runOf14(s4).join(','));

    // ٥) الأدمن لسه بيشوف الكامل (مفيش كسر لصلاحية HR/الأدمن)
    const c5 = await H.call('GET', '/api/assign-gate/check?driver=DR-002', { cookie: ack });
    ok(c5.status === 200 && runOf14(JSON.stringify(c5.json || {})).includes(NIDS['DR-002']), '١٢) الأدمن بيشوف الرقم كامل', JSON.stringify(c5.json && c5.json.nid));

    // ٦) فحص شامل: أي مسار سواق تاني ما يسرّبش — نمشي على ردود فيها كلمة nid
    const scan = [c1, c2, c3, c4].map((r) => JSON.stringify(r.json || '')).join(' ');
    ok(runOf14(scan).length === 0, '١٣) الأربع ردود مجتمعة مفيهاش أي رقم قومي كامل', runOf14(scan).join(','));
  } catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
  try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
  if (bad) process.exitCode = 1;
})();
