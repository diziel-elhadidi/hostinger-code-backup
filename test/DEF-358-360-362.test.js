'use strict';
// DEF-358 · DEF-360 · DEF-362 — (أوامر main ٣١ ديسمبر ٢٠٢٦)
//   358: إشعار لوحة الأحمال كان بيسكت لما NT.party ترجع فاضية ⇒ صف في notifyfail + تنبيه لمكتب التشغيل.
//   360: شرط التصريح كان ميّت (يقارن «مطلوب» بقايمة مفيهاش القيمة) ⇒ أي تصريح غير «لا تصاريح» لازم نوع+رقم+صلاحية سارية.
//   362: مادة ممنوعة في نص البضاعة ⇒ مراجعة التشغيل، مش رفض تلقائي.
// node test/DEF-358-360-362.test.js
const H = require('./_evharness').boot('d358-362');
const D = H.D;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const msgOf = (r) => { const j = J(r); return (j && (j.error || j.message || j.msg || j.code)) || String(r.body || '').slice(0, 200); };
const raw = (sql, ...v) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db')); try { d.prepare(sql).run(...v); } finally { d.close(); } };

const BASE = { truck_type: 'جامبو', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', tons: 3, from_lat: 30.04, from_lng: 31.23, to_lat: 31.2, to_lng: 29.91, unload_papers: 'تسليم واتساب', ins_type: 'uninsured', cargo_value: 100000, deliver_by: '2027-01-15', calc: 'بالوزن (طن)', unit: 'طن' };

(async () => {
try {
  const opsUser = H.ins('users', { username: 'd358_ops', name: 'تشغيل', role: 'operations', salt: 's', hash: 'h', active: 1, email: 'ops@example.test', email_verified: 1 });
  const opsCk = H.sess(opsUser);

  // ================= DEF-358 =================
  H.ins('parties', { code: 'OWN-WITH', name: 'مالك بحساب', type: 'مالك', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'OWN-NONE', name: 'مالك بلا حساب', type: 'مالك', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TR-358A', head_plate: 'ط ص 3581', type: 'جامبو', status: 'متاحة', approval: 'معتمد', owner1: 'OWN-WITH', tons: 25, head_exp: '2027-12-31', insurance_exp: '2027-12-31', is_test: 0 });
  const ownUid = H.ins('users', { username: 'own_with', name: 'مالك', role: 'portal', salt: 's', hash: 'h', active: 1, party: 'OWN-WITH', email: 'o@example.test', email_verified: 1, perms: JSON.stringify({ owner: true }) });
  const runClaim = async (party) => {
    H.ins('load_posts', { code: 'LP-' + party, from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضائع', tons: 20, trucks_needed: 1, status: 'منشور', client: 'OWN-WITH' });
    H.ins('load_claims', { code: 'LC-' + party, load: 'LP-' + party, party, truck: 'TR-358A', status: 'بانتظار الموافقة', created_at: D.now() });
    return H.call('POST', '/api/load-board/claims/' + encodeURIComponent('LC-' + party) + '/approve', { cookie: opsCk, body: {} });
  };
  const notesFor = (uid) => D.db.prepare('SELECT count(*) c FROM notifications WHERE user_id=?').get(uid).c;
  const before1 = notesFor(ownUid);
  let r = await runClaim('OWN-WITH');
  ok(r.status === 200, '١) اعتماد طلب أخذ حمل لمالك عنده حساب بوابة', r.status + ' ' + msgOf(r));
  ok(notesFor(ownUid) > before1, '٢) المالك اللي عنده حساب وصله إشعار', notesFor(ownUid) - before1);
  const failBefore = D.db.prepare('SELECT count(*) c FROM notify_failures').get().c;
  const opsNotesBefore = notesFor(opsUser);
  r = await runClaim('OWN-NONE');
  ok(r.status === 200, '٣) اعتماد طلب لمالك بلا حساب بوابة', r.status + ' ' + msgOf(r));
  const nf = D.db.prepare("SELECT module, ref, recipients, error FROM notify_failures WHERE module='loadboard.party' ORDER BY id DESC LIMIT 1").get();
  ok(!!nf && String(nf.ref) === 'OWN-NONE', '٤) السكوت اتحول لصف في notifyfail بالطرف', JSON.stringify(nf));
  ok(!!nf && /no_portal_user/.test(String(nf.error)) && Number(nf.recipients) === 0, '٥) السبب مكتوب: no_portal_user ومستلمين ٠', nf && nf.error);
  ok(D.db.prepare('SELECT count(*) c FROM notify_failures').get().c > failBefore, '٦) صف الفشل اتكتب فعلًا', 'count');
  ok(notesFor(opsUser) > opsNotesBefore, '٧) مكتب التشغيل اتنبه (إشعار)', notesFor(opsUser) - opsNotesBefore);

  // ================= DEF-360 =================
  H.ins('parties', { code: 'C-360', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 5000000 });
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية']) H.ins('attachments', { entity: 'parties', ref_code: 'C-360', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now(), created_by: 'qa', review: 'معتمد', review_at: D.now(), status: 'معتمد' });
  const ck = H.sess(H.user('c360', 'portal', { party: 'C-360', perms: JSON.stringify({ owner: true }) }));
  const order = async (extra) => H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BASE, extra) });

  r = await order({ permit_req: 'مطلوب تصريح نقل', permit_exp: '2028-01-01' });
  ok(r.status === 400 && /رقم التصريح/.test(msgOf(r)), '٨) تصريح مطلوب بلا رقم ⇒ رفض بيسمّي «رقم التصريح»', r.status + ' ' + msgOf(r));
  r = await order({ permit_req: 'مطلوب تصريح نقل', permit_type: 'نقل', permit_no: 'P-1' });
  ok(r.status === 400 && /صلاحية التصريح/.test(msgOf(r)), '٩) بلا صلاحية ⇒ رفض بيسمّي «صلاحية التصريح»', r.status + ' ' + msgOf(r));
  r = await order({ permit_req: 'مطلوب تصريح نقل', permit_type: 'نقل', permit_no: 'P-2', permit_exp: '2020-01-01' });
  ok(r.status === 400 && /منتهية/.test(msgOf(r)), '١٠) تصريح منتهي (٢٠٢٠) ⇒ رفض', r.status + ' ' + msgOf(r));
  r = await order({ permit_req: 'مطلوب تصريح ميناء', permit_type: 'ميناء', permit_no: 'P-3', permit_exp: '2028-06-30' });
  ok(r.status === 200, '١١) تصريح كامل وساري ⇒ الطلب بيتعمل', r.status + ' ' + msgOf(r));
  r = await order({ permit_req: 'لا تصاريح' });
  ok(r.status === 200, '١٢) «لا تصاريح» ⇒ مفيش شروط تصريح', r.status + ' ' + msgOf(r));

  // ================= DEF-362 =================
  const cargoNotes = notesFor(opsUser);
  r = await order({ cargo: 'متفجرات' });
  const code = (J(r) || {}).code || '';
  ok(r.status === 200, '١٣) بضاعة «متفجرات» ⇒ الطلب **مش** مرفوض', r.status + ' ' + msgOf(r));
  const row = code ? D.withTest(() => D.db.prepare('SELECT cargo, notes, cargo_review_reason FROM offers WHERE code=?').get(code)) : null;
  ok(!!row && /متفجرات/.test(String(row.cargo_review_reason || '')), '١٤) الطلب متعلّم بسبب المراجعة', row && row.cargo_review_reason);
  ok(!!row && String(row.notes || '').indexOf('مراجعة بضاعة') === 0, '١٥) الملاحظات بتبدأ بعلامة مراجعة البضاعة', row && String(row.notes).slice(0, 80));
  ok(notesFor(opsUser) > cargoNotes, '١٦) التشغيل وصله إشعار مراجعة البضاعة', notesFor(opsUser) - cargoNotes);
  ok(!!D.db.prepare("SELECT 1 FROM audit WHERE action='offer_cargo_review' ORDER BY id DESC LIMIT 1").get(), '١٧) المراجعة متسجلة في التدقيق');
  r = await order({ cargo: 'بضائع عامة' });
  const okCode = (J(r) || {}).code || '';
  const okRow = okCode ? D.withTest(() => D.db.prepare('SELECT cargo_review_reason FROM offers WHERE code=?').get(okCode)) : null;
  ok(r.status === 200 && okRow && !okRow.cargo_review_reason, '١٨) بضاعة عادية ⇒ مفيش علامة مراجعة', JSON.stringify(okRow));
} catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e).toString().slice(0, 400)); }
console.log('\nDEF-358-360-362: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done({ pass, fail }, { pass, fail });
process.exitCode = fail ? 1 : 0;
})();
