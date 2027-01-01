'use strict';
// ١ يناير ٢٠٢٧: التيست ده كان بيقيس قاعدة «ورق الشركة = ٢» · الصح ٣ (السجل + الضريبية + تحقيق الشخصية) بقرار محمد ٣١ ديسمبر (تليجرام 319420724) — مش تعديل عشان التيست يعدّي.
// DEF-319-DOCSCORE-REVIEW-APPROVAL — «الاعتماد واحد والمصدر واحد» (أمر main، ٣١ ديسمبر ٢٠٢٦)
//   العيب اللي اتقاس حيًّا: مرفق مرفوع ومتعمَّد من مسار المراجعة (attachments.review = «معتمد»)
//   كان بيتحسب **صفر** في docscore لحد ما يتعمل له سطر تاني في docscore_approvals.
//   يعني نفس المستند «معتمد» عند بوابة الطلب (reqquote.clientDocs) و«ناقص» في النسبة —
//   والحساب اللي ورفه مكتمل يبان «٢ من ٤» أو «٠ من ٤» على حسب مين بيسأل.
//   القاعدة بعد التصليح: سطر docscore_approvals لو موجود هو الحاكم، ومن غيابه اعتماد المراجعة كافي.
// node test/DEF-319-DOCSCORE-REVIEW-APPROVAL.test.js
const H = require('./_evharness').boot('def319-review-approval');
const DS = require('../docscore');
const RQ = require('../reqquote');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
const D = H.D;

const mkParty = (code, cls) => H.ins('parties', { code, name: 'عميل ' + code, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: cls || 'شركة', credit_limit: 1000000 });
const addAtt = (code, kind, review, extra) => H.ins('attachments', Object.assign({ entity: 'parties', ref_code: code, kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now(), created_by: 'qa319', review, status: review }, extra || {}));
const comp = (code) => DS.compute('parties', code);

try {
  // ---------- ١) الاتنين مرفوعين ومتعمّدين من المراجعة ⇒ بيتحسبوا من غير سطر docscore ----------
  mkParty('D319R-OK');
  addAtt('D319R-OK', 'السجل التجاري', 'معتمد');
  addAtt('D319R-OK', 'البطاقة الضريبية', 'معتمد');
  addAtt('D319R-OK', 'بطاقة الرقم القومي للمسؤول', 'معتمد');   // ١ يناير: قرار ٣١ ديسمبر — الشركة تلاتة (تحقيق شخصية كمان)
  let c = comp('D319R-OK');
  ok(c.required_done === 2, '١) الورقين المعتمدين من المراجعة اتحسبوا في النسبة (كان ٠)', 'required_done=' + c.required_done + '/' + c.required_total);
  ok(c.score > 0, '٢) النسبة بقت أكبر من صفر', 'score=' + c.score);
  ok(c.missing.indexOf('السجل التجاري') < 0 && c.missing.indexOf('البطاقة الضريبية') < 0, '٣) المستندان المعتمدان مش في قايمة الناقص', JSON.stringify(c.missing));
  ok(c.required_done + c.missing.length === c.required_total, '٤) العدد متسق: المتحقق + الناقص = الإجمالي', c.required_done + '+' + c.missing.length + ' ≠ ' + c.required_total);

  // ---------- ٢) الاعتماد لسه شرط: مرفوع بلا اعتماد مابيتحسبش ----------
  mkParty('D319R-WAIT');
  addAtt('D319R-WAIT', 'السجل التجاري', 'مستني مراجعة');
  c = comp('D319R-WAIT');
  ok(c.required_done === 0, '٥) مرفق «مستني مراجعة» مابيتحسبش (الاعتماد لسه شرط)', 'required_done=' + c.required_done);
  const it = (c.items || []).find((x) => x.k === 'commercial_reg');
  ok(it && it.state === 'pending', '٦) حالته «مستني اعتماد» مش «موجود»', it && it.state);

  // ---------- ٣) مرفوض مابيتحسبش ----------
  mkParty('D319R-REJ');
  addAtt('D319R-REJ', 'السجل التجاري', 'مرفوض');
  c = comp('D319R-REJ');
  ok(c.required_done === 0, '٧) مرفق مرفوض مابيتحسبش', 'required_done=' + c.required_done);

  // ---------- ٤) سطر docscore صريح هو الحاكم (مرفوض ⇒ مابيتحسبش حتى لو المراجعة معتمدة) ----------
  mkParty('D319R-OVR');
  addAtt('D319R-OVR', 'السجل التجاري', 'معتمد');
  const attId = H.db.prepare("SELECT id FROM attachments WHERE entity='parties' AND ref_code='D319R-OVR'").get().id;
  D.db.prepare("INSERT INTO docscore_approvals (entity,ref_code,kind,attachment_id,state,expires_at,by_user,at) VALUES ('parties','D319R-OVR','السجل التجاري',?,?,NULL,'qa319',?)").run(attId, 'مرفوض', D.now());
  c = comp('D319R-OVR');
  ok(c.required_done === 0, '٨) سطر docscore «مرفوض» بيغلب اعتماد المراجعة', 'required_done=' + c.required_done);

  // ---------- ٥) اعتماد docscore الصريح مايعملش عدّ مزدوج ----------
  mkParty('D319R-BOTH');
  addAtt('D319R-BOTH', 'السجل التجاري', 'معتمد');
  const id2 = H.db.prepare("SELECT id FROM attachments WHERE entity='parties' AND ref_code='D319R-BOTH'").get().id;
  D.db.prepare("INSERT INTO docscore_approvals (entity,ref_code,kind,attachment_id,state,expires_at,by_user,at) VALUES ('parties','D319R-BOTH','السجل التجاري',?,?,NULL,'qa319',?)").run(id2, 'معتمد', D.now());
  c = comp('D319R-BOTH');
  ok(c.required_done === 1, '٩) اعتماد مزدوج (مراجعة + docscore) بيتحسب مستند واحد', 'required_done=' + c.required_done);

  // ---------- ٦) البوابة والعدّ بقوا على نفس الرقم ----------
  const gate = RQ.clientDocs('D319R-OK');
  ok(gate.ok === true && gate.missing.length === 0, '١٠) بوابة الطلب بتعدّي بالتلاتة (سجل + ضريبية + تحقيق شخصية)', JSON.stringify(gate.missing));
  ok(comp('D319R-OK').required_done === 2, '١١) docscore بيقول ٢ likewise — مصدر واحد مش اتنين', comp('D319R-OK').required_done);

  // ---------- ٧) الشاحنات: مسار الحقل مااتأثرش ----------
  H.ins('trucks', { code: 'D319R-TR', head_plate: 'D319R-TR', type: 'جامبو', status: 'متاحة', approval: 'معتمد', insurance_exp: '2027-12-31', head_exp: '2027-12-31', is_test: 0 });
  const tc = DS.compute('trucks', 'D319R-TR');
  const insItem = (tc.items || []).find((x) => x.k === 'insurance');
  ok(insItem && insItem.state === 'ok' && insItem.how === 'field', '١٢) التأمين بيتحسب من الحقل زي الأول', insItem && (insItem.state + '/' + insItem.how));

  // ---------- ٨) صلاحية المرفق بتحترم (expiry في attachments) ----------
  mkParty('D319R-EXP');
  addAtt('D319R-EXP', 'السجل التجاري', 'معتمد', { expiry: '2020-01-01' });
  const ec = comp('D319R-EXP');
  const eit = (ec.items || []).find((x) => x.k === 'commercial_reg');
  ok(eit && eit.state === 'expired', '١٣) مرفق معتمد منتهي الصلاحية ⇒ «منتهي» مش «موجود»', eit && eit.state);
} catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e).toString().slice(0, 400)); }

console.log('\nDEF-319-DOCSCORE-REVIEW-APPROVAL: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done({ pass, fail }, { pass, fail });
process.exitCode = fail ? 1 : 0;
