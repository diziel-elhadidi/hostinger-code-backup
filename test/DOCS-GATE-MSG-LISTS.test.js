'use strict';
// ============================================================================
// DOCS-GATE-MSG-LISTS-2-OF-4 + ORDER-SUBMIT-BLOCKED-BY-DOCS
//   رسالة بوابة الأوراق كانت بتوقف عند أول ناقص (أو بتسرد جزء من المطلوب)، فالعميل يعرف ناقص
//   واحد كل مرة ويسيب الطلب. الرسالة بقت تجمّع **كل** اللي ناقص مرة واحدة:
//   نوع الحساب + المستندات الناقصة + المرفوعة اللي لسه مش معتمدة + المطلوب حسب النوع لو النوع مش معروف.
//   بيسقط على الكود اللي قبل fa172221 وبينجح بعده.
//   node test/DOCS-GATE-MSG-LISTS.test.js
// ============================================================================
process.env.FORCE_TEST_FILTER = '0';
const path0 = require('node:path'), fs0 = require('node:fs'), os0 = require('node:os');
const DIR0 = path0.join(os0.tmpdir(), 'dz-test-msglist-' + process.pid);
fs0.mkdirSync(DIR0, { recursive: true }); fs0.writeFileSync(path0.join(DIR0, '.drill'), '');
process.env.DATA_DIR = DIR0;
const D = require('../db');
const RQ = require('../reqquote');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 300) : '')); } };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
try { D.db.exec('ALTER TABLE parties ADD COLUMN client_class TEXT'); } catch (e) {}

const made = [];
function mk(cls) {
  const code = 'PMG-' + String(1000 + made.length);
  D.db.prepare('INSERT INTO parties(code,name,type,phone,approval,created_at) VALUES(?,?,?,?,?,?)').run(code, 'PMG عميل', 'عميل مباشر', '010000' + String(1000 + made.length), 'معتمد', D.now());
  D.db.prepare("UPDATE parties SET status='نشط', client_class=? WHERE code=?").run(cls, code);
  made.push(code); return code;
}
function addDoc(code, kind, review) {
  D.db.prepare("INSERT INTO attachments (entity,ref_code,kind,name,stored,created_at,created_by,review) VALUES('parties',?,?,?,?,?,?,?)")
    .run(code, kind, 'ملف', '/tmp/m.pdf', D.now(), 'qa', review || null);
}
const msg = (code) => { try { RQ.assertClientDocs({ p: { code } }, bad); return ''; } catch (e) { return String(e.message); } };

try {
  // ١) شركة بلا أوراق: الرسالة بتسمّي التلاتة (مش ٢ من ٤)
  const c = mk('شركة');
  let m = msg(c);
  ok(/السجل التجاري/.test(m), '١) الشركة: الرسالة بتسمّي السجل التجاري', m);
  ok(/البطاقة الضريبية/.test(m), '١) الشركة: الرسالة بتسمّي البطاقة الضريبية', m);
  ok(/بطاقة الرقم القومي/.test(m), '١) الشركة: الرسالة بتسمّي تحقيق الشخصية (الرقم القومي)', m);
  ok((m.match(/،/g) || []).length >= 2, '١) الرسالة بتسرد كل الناقص في مرة واحدة مش واحد بس', m);

  // ٢) ناقص + مرفوع مش معتمد: الاتنين في نفس الرسالة
  const c2 = mk('شركة');
  addDoc(c2, 'السجل التجاري');
  addDoc(c2, 'البطاقة الضريبية');
  m = msg(c2);
  ok(/مستندات ناقصة: بطاقة الرقم القومي/.test(m), '٢) الناقص متسجل بالاسم', m);
  ok(/مستندات مرفوعة ولسه مش معتمدة/.test(m) && /السجل التجاري/.test(m) && /البطاقة الضريبية/.test(m), '٢) والمرفوع غير المعتمد متسجل كمان', m);

  // ٣) النوع مش مسجّل: الرسالة بتقول النوع + المطلوب في الحالتين
  const c3 = mk('');
  m = msg(c3);
  ok(/نوع الحساب/.test(m), '٣) النوع المش مسجّل بيتقال صريح', m);
  ok(/فرد =/.test(m) && /شركة =/.test(m), '٣) والمطلوب حسب النوع في الحالتين', m);

  // ٤) كل حاجة مكتملة ⇒ مفيش رسالة (البوابة مفتوحة)
  const c4 = mk('فرد');
  addDoc(c4, 'بطاقة الرقم القومي للمسؤول');
  ok(msg(c4) === '', '٤) فرد رفع الهوية ⇒ البوابة مفتوحة ومفيش رسالة', msg(c4));
} finally {
  for (const c of made) {
    D.db.prepare("DELETE FROM attachments WHERE entity='parties' AND ref_code=?").run(c);
    D.db.prepare('DELETE FROM parties WHERE code=?').run(c);
  }
}

console.log(fail ? '\nFAILED DOCS-GATE-MSG — ' + fail + '/' + (pass + fail) : '\nOK DOCS-GATE-MSG — ' + pass + '/' + pass + ' فحص: الرسالة بتسرد كل الناقص مرة واحدة');
process.exit(fail ? 1 : 0);
