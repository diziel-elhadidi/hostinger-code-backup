'use strict';
// ── سبب تعديل التيست (M-268 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99 · كوميت 1d0681a91) ──
//   اتغير إيه: نفس تعديل client-docs-267 (نسخة تانية من نفس التيست): فحص ٤ بقى التلاتة + فحص ٣ب.
//   ليه: نفس قرار ٢٤ ديسمبر (M-186 · M-219).
//   القياس المستقل: زي client-docs-267.
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// ============================================================================
// أمر-٢٦٧ — بوابة أوراق العميل: نوع العميل (فرد/شركة) + اعتماد الموظف قبل الإسناد
//   مستوى الوحدة على reqquote (نفس الدالة اللي المسارين بينادوها).
//   قرار محمد ٢٤ ديسمبر (M-186 · M-219): ورق الشركة = السجل التجاري + البطاقة الضريبية + بطاقة المسؤول
//   (idverify.requirements). سطر ٢٦ ديسمبر «مش البطاقة الشخصية» اتلغى.
//   ملاحظة بيئة: النداء الحقيقي على portal.route مش ممكن هنا — تحميل portal في هذه
//   الشجرة بيفشل عند تجهيز استعلامات القاعدة (marksfilter)، والـloopback مقفول.
//   node test/client-docs-267.test.js
// ============================================================================
const path0 = require('node:path'); const fs0 = require('node:fs'); const os0 = require('node:os');
const DIR0 = path0.join(os0.tmpdir(), 'dz-test-cdg-' + process.pid);
fs0.mkdirSync(DIR0, { recursive: true }); fs0.writeFileSync(path0.join(DIR0, '.drill'), '');
process.env.DATA_DIR = DIR0;
const D = require('../db');
const RQ = require('../reqquote');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ CLIENT-DOCS-GATE-PARTIAL: ' + l + (x !== undefined ? ' — ' + x : '')); } };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

// قاعدة التيست المعزولة بتتبني من قالب قديم — نتأكد إن العمود موجود قبل الاختبار
try { D.db.exec('ALTER TABLE parties ADD COLUMN client_class TEXT'); } catch (e) {}

const made = [];
function mkClient(cls) {
  const phone = '0100000' + String(6000 + Math.floor(Math.random() * 900));
  const PT = D.insert('parties', { name: 'QAJ عميل ٢٦٧', type: 'عميل مباشر', phone, approval: 'معتمد' }, 'qa267');
  const code = typeof PT === 'string' ? PT : PT.code;
  D.db.prepare("UPDATE parties SET status='نشط', client_class=?, is_test=1 WHERE code=?").run(cls || '', code);
  made.push(code);
  return code;
}
function addDoc(code, kind, review) {
  D.db.prepare("INSERT INTO attachments (entity,ref_code,kind,name,stored,created_at,created_by,review,review_by,review_at,is_test) VALUES('parties',?,?,?,?,?,?,?,?,?,1)")
    .run(code, kind, 'ملف', '/tmp/d.pdf', D.now(), 'qa267', review || null, review ? 'qa-ops' : null, review ? D.now() : null);
}
const delDocs = (code) => D.db.prepare("DELETE FROM attachments WHERE entity='parties' AND ref_code=?").run(code);
const gate = (code) => { try { RQ.assertClientDocs({ p: { code } }, bad); return null; } catch (e) { return e; } };
const appr = (code) => { try { RQ.assertClientDocsApproved(code, bad); return null; } catch (e) { return e; } };

try {
  const c = mkClient('');
  // ---------- ١) نوع مش مسجّل ⇒ رفض ----------
  let e = gate(c);
  ok(!!e && /نوع الحساب/.test(e.message), '١) نوع الحساب مش مسجّل ⇒ رفض', String(e && e.message).slice(0, 100));

  // ---------- ٢) شركة بالسجل لوحده ⇒ رفض ----------
  D.db.prepare("UPDATE parties SET client_class='شركة' WHERE code=?").run(c);
  delDocs(c); addDoc(c, 'السجل التجاري');
  e = gate(c);
  ok(!!e && /البطاقة الضريبية/.test(e.message), '٢) شركة بالسجل بس ⇒ رفض', String(e && e.message).slice(0, 110));

  // ---------- ٣) شركة بالبطاقة لوحدها ⇒ رفض ----------
  delDocs(c); addDoc(c, 'البطاقة الضريبية');
  e = gate(c);
  ok(!!e && /السجل التجاري/.test(e.message), '٣) شركة بالبطاقة بس ⇒ رفض', String(e && e.message).slice(0, 110));

  // ---------- ٣ب) شركة بالسجل + الضريبية من غير بطاقة المسؤول ⇒ رفض (قرار محمد ٢٤ ديسمبر · M-219) ----------
  delDocs(c); addDoc(c, 'السجل التجاري'); addDoc(c, 'البطاقة الضريبية');
  e = gate(c);
  ok(!!e && /بطاقة الرقم القومي/.test(e.message), '٣ب) شركة من غير بطاقة المسؤول ⇒ رفض', String(e && e.message).slice(0, 110));

  // ---------- ٤) شركة بالتلاتة ⇒ عدّى الطلب، لكن الإسناد لسه ممنوع ----------
  delDocs(c); addDoc(c, 'السجل التجاري'); addDoc(c, 'البطاقة الضريبية'); addDoc(c, 'بطاقة الرقم القومي للمسؤول');
  ok(gate(c) === null, '٤) شركة بالسجل + الضريبية + بطاقة المسؤول ⇒ الطلب عدّى');
  const d4 = RQ.clientDocs(c);
  ok(d4.ok === true && d4.unapproved.length === 3, '٤) الورق مكتمل بس مش معتمد', JSON.stringify(d4.unapproved));
  e = appr(c);
  ok(!!e && /اعتماد موظف/.test(e.message), '٤) الإسناد مرفوض قبل اعتماد الموظف', String(e && e.message).slice(0, 110));

  // ---------- ٥) بعد اعتماد الموظف ⇒ الإسناد مسموح ----------
  D.db.prepare("UPDATE attachments SET review='معتمد', review_by='qa-ops', review_at=? WHERE entity='parties' AND ref_code=?").run(D.now(), c);
  ok(appr(c) === null, '٥) بعد الاعتماد ⇒ بوابة الإسناد اتفتحت');
  const d5 = RQ.clientDocs(c);
  ok(d5.unapproved.length === 0, '٥) مفيش مستند مستني اعتماد', JSON.stringify(d5.unapproved));
  ok(!!D.db.prepare("SELECT review_by, review_at FROM attachments WHERE entity='parties' AND ref_code=? AND review='معتمد'").get(c), '٥) الاعتماد متسجل بمين وإمتى');

  // ---------- ٦) فرد ببطاقة ⇒ عدّى ----------
  D.db.prepare("UPDATE parties SET client_class='فرد' WHERE code=?").run(c);
  delDocs(c); addDoc(c, 'بطاقة الرقم القومي', 'معتمد');
  ok(gate(c) === null, '٦) فرد ببطاقة ⇒ عدّى');
  ok(RQ.clientDocs(c).ok === true, '٦) فرد: الورق مكتمل', JSON.stringify(RQ.clientDocs(c).missing));

  // ---------- ٧) نوع غريب ⇒ رفض ----------
  D.db.prepare("UPDATE parties SET client_class='غير محدد' WHERE code=?").run(c);
  e = gate(c);
  ok(!!e && /نوع الحساب|مش معروف/.test(e.message), '٧) نوع مش معروف ⇒ رفض', String(e && e.message).slice(0, 100));
} finally {
  for (const c of made) {
    D.db.prepare("DELETE FROM attachments WHERE entity='parties' AND ref_code=?").run(c);
    D.db.prepare('DELETE FROM parties WHERE code=?').run(c);
  }
}

console.log(fails ? '\nFAILED 267 — ' + fails + '/' + checks : '\nOK 267 — ' + checks + '/' + checks + ' فحص: نوع العميل + اعتماد الموظف قبل الإسناد');
process.exit(fails ? 1 : 0);
