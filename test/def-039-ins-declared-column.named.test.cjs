'use strict';
// DEF-039 (٣١ ديسمبر ٢٠٢٦): إقرار التأمين على طلب النقل (FM-12) بيتكتب على أربعة أعمدة مش موجودة
// على offers في أي قاعدة مبنية من تعريف الكيان (ins_declared_by · ins_policy_no · ins_no_insurance_ack ·
// ins_declared_at) ⇒ «no such column» ⇒ POST /api/portal/requests بيرجع ٤٠٠ **بعد** ما الصف اتحفظ
// (طلب وهمي) وإقرار الإفصاح بيضيع. الفحص بينادي المسار الحقيقي ويقرا الصف من القاعدة.
const N = require('./_named')('FM-12/DEF-039');
const H = require('./_evharness').boot('def039');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const COL4 = ['ins_declared_by', 'ins_policy_no', 'ins_no_insurance_ack', 'ins_declared_at'];
const raw = () => new DatabaseSync(path.join(process.env.DATA_DIR, 'app.db'));
const PAPER = N.req('poldeliv').PAPER;

(async () => {
  // ١) السكيما: القاعدة اللي بتبنيها db.js من meta فيها الأربعة (كانت ناقصة كلها)
  const cols = H.cols('offers');
  for (const c of COL4) N.ok(cols.has(c), 'عمود offers.' + c + ' موجود في قاعدة مبنية من meta', 'الناقص: ' + COL4.filter((x) => !cols.has(x)).join(' · '));

  // ٢) عميل حقيقي: طرف + حساب بوابة + جلسة
  const t = H.D.now();
  H.ins('parties', { code: 'PT-DEF039', name: 'عميل إفصاح', type: 'عميل مباشر', status: 'نشط', client_class: 'فرد', approval: 'معتمد', created_at: t });
  // بوابة أوراق العميل (DOCS-GATE): عميل فرد مكتمل الأوراق — الفيكستشر بس، البوابة ما اتلمستش
  try { H.ins('attachments', { entity: 'parties', ref_code: 'PT-DEF039', kind: 'بطاقة الرقم القومي', name: 'fixture-nid.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد', created_at: new Date().toISOString() }); } catch (e) { }
  try { H.D.db.prepare("UPDATE parties SET credit_limit=500000, credit_days=30 WHERE code='PT-DEF039'").run(); } catch (e) { }
  const uid = H.user('def039-client', 'portal', { party: 'PT-DEF039' });
  const cookie = H.sess(uid);
  // الزرع لازم يكون حقيقي: الطرف والأوراق في الجدول قبل أي نداء، ومفيش طلب لسه —
  // كده الطلب اللي هيتلاقي بعد النداء لازم يكون هو اللي الـAPI عمله (مش أرض فاضية).
  const _pre = raw().prepare("SELECT (SELECT COUNT(*) FROM parties WHERE code='PT-DEF039') p, (SELECT COUNT(*) FROM attachments WHERE entity='parties' AND ref_code='PT-DEF039') a, (SELECT COUNT(*) FROM offers WHERE client='PT-DEF039') o").get();
  N.ok(_pre.p === 1 && _pre.a >= 1 && _pre.o === 0, 'الزرع حقيقي: الطرف والأوراق موجودين والطلب لسه مش موجود', JSON.stringify(_pre));

  const body = { from_place: 'القاهرة', to_place: 'أسيوط', from_lat: 30.0444, from_lng: 31.2357, to_lat: 27.1809, to_lng: 31.1837, tons: 4, calc: 'بالوزن (طن)', unit: 'طن', ins_type: 'insured', cargo_value: 250000, truck_type: 'جامبو', cargo: 'بضاعة', deliver_by: '2027-06-30', unload_papers: PAPER };

  // ٣) الحالة أ: «مؤمَّن من الناقل» + رقم الوثيقة
  const r1 = await H.call('POST', '/api/portal/requests', { cookie, body: Object.assign({}, body, { ins_declaration: { by: 'carrier', policy_no: 'POL-9911', ack: false } }) });
  N.ok(r1.status === 200, 'طلب بإقرار «مؤمَّن من الناقل» عدّى ٢٠٠ (كان ٤٠٠ no such column)', r1.status + ' ' + String(r1.body).slice(0, 240));
  const dbr = raw();
  const rows1 = dbr.prepare("SELECT code, ins_declared_by, ins_policy_no, ins_no_insurance_ack, ins_declared_at FROM offers WHERE client='PT-DEF039'").all();
  N.ok(rows1.length === 1, 'طلب واحد اتحفظ — مفيش طلب وهمي من محاولة مرفوضة', rows1.length);
  const o1 = rows1[0] || {};
  N.ok(o1.ins_declared_by === 'carrier', 'ins_declared_by = carrier على الطلب', o1.ins_declared_by);
  N.ok(String(o1.ins_policy_no) === 'POL-9911', 'رقم وثيقة الناقل متسجل', o1.ins_policy_no);
  N.ok(!!o1.ins_declared_at, 'وقت الإقرار متسجل', o1.ins_declared_at);

  // ٤) الحالة ب: «بدون تأمين» بإقرار مسؤولية
  const r2 = await H.call('POST', '/api/portal/requests', { cookie, body: Object.assign({}, body, { ins_declaration: { by: 'none', ack: true } }) });
  N.ok(r2.status === 200, 'طلب بإقرار «بدون تأمين» عدّى ٢٠٠', r2.status + ' ' + String(r2.body).slice(0, 240));
  const o2 = dbr.prepare("SELECT code, ins_declared_by, ins_no_insurance_ack FROM offers WHERE client='PT-DEF039' ORDER BY id DESC LIMIT 1").get() || {};
  N.ok(o2.ins_declared_by === 'none' && Number(o2.ins_no_insurance_ack) === 1, 'إقرار «بدون تأمين» متسجل (none + علم الإقرار)', JSON.stringify(o2));

  // ٥) المسار الداخلي: persistOnOffer بيرفض الإفصاح الناقص من غير ما يكتب
  const RS = N.req('reqsteps');
  N.ok(!!o2.code, 'الطلب التاني له كود', o2.code);
  const bad = RS.persistOnOffer(o2.code || 'OF-NONE', { by: 'carrier' });
  N.ok(bad && bad.ok === false, 'إفصاح ناقص (ناقل بلا رقم وثيقة) بيترفض', JSON.stringify(bad));
  const o3 = dbr.prepare('SELECT ins_declared_by, ins_policy_no FROM offers WHERE code=?').get(String(o2.code || '')) || {};
  N.ok(o3.ins_declared_by === 'none' && String(o3.ins_policy_no) === 'null', 'الرفض ماكتبش على الصف', JSON.stringify(o3));

  try { dbr.close(); } catch (e) { }
  N.done();
})();
