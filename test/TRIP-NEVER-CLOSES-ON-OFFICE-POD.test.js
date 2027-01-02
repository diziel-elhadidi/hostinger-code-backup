'use strict';
// ============================================================================
// TRIP-NEVER-CLOSES-ON-OFFICE-POD
// ----------------------------------------------------------------------------
// النقلة اللي إثبات تسليمها (POD) مرفوع من المكتب عمرها ما كانت تتقفل، وبالتالي
// عمرها ما تتفوتر:
//   • البوابة بتبعت pod_doc_id (portal.js:3333/3355) وpflow.close بيتجاهله.
//   • رفع POD من المكتب (/api/attachments نوع POD) بيكتب مرفق بس ⇒ proof_doc_id فاضل null.
//   • الإقفال بيرفض «need_pod» رغم إن المستند موجود ⇒ closed_at فاضل ⇒
//     invoices.js:841 بيرفض بـINVOICE_TRIP_NOT_CLOSED.
//
// الإصلاح: لو proof_doc_id فاضي والمستند الجاي موجود ومربوط بنفس النقلة، نتبنّاه ونقفل.
// مسار pflow.pod زي ما هو، ومستند نقلة تانية مرفوض.
//
// التيست بيشتغل على الدالة الحقيقية pflow.close بقاعدة حقيقية:
//  ١) POD من المكتب ⇒ النقلة تتقفل، proof_doc_id = المرفق، closed_at مش فاضي.
//  ٢) POD من البوابة (pflow.pod) ⇒ زي ما هو (proof_doc_id + closed_at من pod نفسه).
//  ٣) من غير إثبات ومن غير مستند ⇒ need_pod زي الأول.
//  ٤) مستند تابع لنقلة تانية ⇒ need_pod (مفيش إقفال بمرفق مش بتاع النقلة).
//  ٥) بعد الإقفال: closed_at موجود ⇒ شرط الفاتورة (invoices.js) مستوفي.
//   node test/TRIP-NEVER-CLOSES-ON-OFFICE-POD.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-podclose-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const today = new Date().toISOString().slice(0, 10);
const PF = require('../pflow');

const trip = (code) => {
  ins('parties', { code: 'P-' + code, name: 'عميل ' + code, type: 'عميل مباشر', client_class: '', status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('trucks', { code: 'TK-' + code, head_plate: 'TK-' + code, status: 'متاحة', tons: 40, type: 'قلاب', approval: 'معتمد', is_test: 0 });
  ins('drivers', { code: 'DR-' + code, name: 'سواق ' + code, status: 'نشط', approval: 'معتمد', is_test: 0 });
  ins('operations', { code, client: 'P-' + code, truck: 'TK-' + code, driver: 'DR-' + code, status: 'تم التسليم', approval: 'معتمد', client_ok: 'نعم', owner_ok: 'نعم', driver_ok: 'نعم', start_date: today, delivery_date: today, created_at: new Date().toISOString(), is_test: 0 });
  return D.db.prepare('SELECT * FROM operations WHERE code=?').get(code);
};
const officePod = (code, kind) => Number(ins('attachments', { entity: 'operations', ref_code: code, kind: kind || 'إثبات تسليم (POD)', name: 'pod.jpg', mime: 'image/jpeg', size: 1200, stored: 'pod-' + code + '.jpg', created_at: new Date().toISOString(), created_by: 'ops', is_test: 0 }).lastInsertRowid);
const row = (code) => D.db.prepare('SELECT proof_doc_id, closed_at, closed_by, proof_source FROM operations WHERE code=?').get(code);

// ١) POD مرفوع من المكتب ⇒ الإقفال بيمشي
{
  const o = trip('OP-POD1');
  const doc = officePod('OP-POD1');
  const before = row('OP-POD1');
  ok(!before.proof_doc_id && !before.closed_at, '١-أ) قبل الإقفال: proof_doc_id وclosed_at فاضيين (حالة العيب)', before);
  const r = PF.close(o, 'client', 'client_user', doc, 'إقفال العميل بعد POD المكتب');
  ok(r && r.ok === true, '١) الإقفال نجح بـPOD المكتب (كان need_pod)', r);
  const after = row('OP-POD1');
  ok(Number(after.proof_doc_id) === doc, '١-ب) proof_doc_id بقى رقم المرفق', after.proof_doc_id);
  ok(!!after.closed_at, '١-ج) closed_at اتكتب', after.closed_at);
  ok(String(after.closed_by || '').startsWith('client'), '١-د) closed_by = اللي قفل', after.closed_by);
  ok(r.adopted === true, '١-هـ) الرد بيقول إن المستند اتبنّى (adopted)', r.adopted);
}

// ٢) مسار البوابة (pflow.pod) زي ما هو
{
  const o = trip('OP-POD2');
  const storeUpload = (name, data) => ({ name: name || 'pod.jpg', mime: 'image/jpeg', size: 900, stored: 'p2-' + Math.random().toString(36).slice(2) + '.jpg' });
  const pr = PF.pod(o, 'client', 'client_user', { name: 'pod.jpg', data: 'x', note: 'رفع من البوابة' }, storeUpload);
  ok(pr && pr.ok === true, '٢) pflow.pod لسه شغال زي ما هو', pr);
  const after = row('OP-POD2');
  ok(Number(after.proof_doc_id) > 0 && !!after.closed_at, '٢-ب) pod كتب proof_doc_id وclosed_at', after);
  ok(after.proof_source === 'partner-web', '٢-ج) مصدر الإثبات لسه partner-web (المسار الأصلي ما اتغيّرش)', after.proof_source);
}

// ٣) من غير إثبات ومن غير مستند
{
  const o = trip('OP-POD3');
  const r = PF.close(o, 'client', 'client_user', null, 'محاولة من غير إثبات');
  ok(r && r.ok === false && r.need_pod === true, '٣) من غير إثبات: need_pod زي الأول', r);
  ok(!row('OP-POD3').closed_at, '٣-ب) والنقلة ما اتقفلتش', row('OP-POD3'));
}

// ٤) مستند نقلة تانية ⇒ مرفوض (مفيش إقفال بمرفق مش بتاع النقلة)
{
  const o = trip('OP-POD4');
  trip('OP-POD4B');
  const otherDoc = officePod('OP-POD4B');
  const r = PF.close(o, 'client', 'client_user', otherDoc, 'محاولة بمستند نقلة تانية');
  ok(r && r.ok === false && r.need_pod === true, '٤) مستند نقلة تانية ⇒ need_pod (مش بنقفل بمرفق غيرنا)', r);
  ok(!row('OP-POD4').closed_at && !row('OP-POD4').proof_doc_id, '٤-ب) والنقلة ما اتقفلتش ولا اتبنى عليها المستند الغريب', row('OP-POD4'));
}

// ٥) شرط الفاتورة: بعد الإقفال closed_at موجود
{
  const r5 = row('OP-POD1');
  ok(!!r5.closed_at && String(r5.closed_at).length >= 10, '٥) closed_at موجود ⇒ شرط الفاتورة (invoices.js) مستوفي', r5.closed_at);
}

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
if (fail) process.exitCode = 1;
