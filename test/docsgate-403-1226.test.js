'use strict';
// DOCSGATE-403-1226 (٢٦ ديسمبر ٢٠٢٦ — قرار محمد عبر main): بوابة المستندات بترجع ٤٠٣ وبتغطي العميل.
//   فرد  = بطاقة الرقم القومي معتمدة
//   شركة = السجل التجاري + البطاقة الضريبية معتمدة (قرار محمد ١:٣٧ص)
//   ولو مخزن المستندات وقع: المعتمد قبل كده يعدّي مع تنبيه مسجّل، وغير المعروف يتقفل.
// الحكم: التيست ده بيفشل على faf21856 (مفيش فحص عميل خالص، والرفض ٤٠٠) وبيعدّي على الفرع.
//   node test/docsgate-403-1226.test.js
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT, ref_code TEXT, kind TEXT, review TEXT)');
db.exec('CREATE TABLE trucks (code TEXT PRIMARY KEY, insurance_doc_id INTEGER)');
db.exec('CREATE TABLE drivers (code TEXT PRIMARY KEY, face_ref_doc TEXT, face_ref_approved TEXT)');
db.exec('CREATE TABLE truck_doc_status (truck TEXT, kind TEXT, state TEXT, doc_id INTEGER)');
db.exec('CREATE TABLE truck_licences (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, status TEXT, version INTEGER)');
db.exec('CREATE TABLE documents (code TEXT PRIMARY KEY)');
db.exec('CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT, client_class TEXT)');

const settings = { docs_gate_enforce: true };
const audited = [];
const dbPath = require.resolve('../db');
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true,
  exports: {
    db, noTest: () => '', getSettings: () => settings,
    now: () => new Date().toISOString(),
    audit: (u, a, e, id, x) => { audited.push({ action: a, entity: e, id: id, detail: x }); },
  },
};
const LG = require('../licgate');

let pass = 0, fail = 0;
const ok = (c, m, x) => { if (c) { pass++; console.log('ok   - ' + m); } else { fail++; console.log('FAIL - ' + m + (x ? ' :: ' + JSON.stringify(x) : '')); } };
const att = (entity, code, kind, review) => db.prepare('INSERT INTO attachments(entity,ref_code,kind,review) VALUES(?,?,?,?)').run(entity, code, kind, review == null ? null : review);
const truck = (code) => db.prepare('INSERT INTO trucks(code,insurance_doc_id) VALUES(?,NULL)').run(code);
const driver = (code) => db.prepare('INSERT INTO drivers(code,face_ref_doc,face_ref_approved) VALUES(?,NULL,NULL)').run(code);
const party = (code, cls, name) => db.prepare('INSERT INTO parties(code,name,client_class) VALUES(?,?,?)').run(code, name || code, cls);
const fields = (t, d, c) => (LG.docsIssues(t || null, d || null, c || null) || []).map((i) => i.field);
const has = (t, d, c, f) => fields(t, d, c).indexOf(f) >= 0;

// شاحنة وسواق مستنداتهم كاملة عشان الفحص يبقى على العميل بس
att('trucks', 'TR-1', 'رخصة عربية', 'معتمد'); att('trucks', 'TR-1', 'التأمين', 'معتمد');
truck('TR-1');
att('drivers', 'DR-1', 'صورة وجه', 'معتمد'); att('drivers', 'DR-1', 'بطاقة / سجل تجاري', 'معتمد'); att('drivers', 'DR-1', 'تأمين', 'معتمد');
driver('DR-1');
ok(fields('TR-1', 'DR-1', null).length === 0, 'الأساس: شاحنة وسواق مستنداتهم كاملة = صفر منع', fields('TR-1', 'DR-1', null));

// ١) العميل الفرد: مفيش بطاقة ⇒ منع على doc_client_id
party('CL-P', 'فرد', 'عميل فرد');
ok(has('TR-1', 'DR-1', 'CL-P', 'doc_client_id'), 'العميل الفرد من غير بطاقة = ممنوع (doc_client_id)', fields('TR-1', 'DR-1', 'CL-P'));

// ٢) الرفض ٤٠٣ + التسجيل (مش ٤٠٠)
let e = null;
try { LG.assert({ truck: 'TR-1', driver: 'DR-1', client: 'CL-P' }); } catch (x) { e = x; }
ok(!!e && e.status === 403, 'الرفض بكود ٤٠٣ (مش ٤٠٠)', e && e.status);
ok(!!e && e.code === 'DOCS_GATE_BLOCKED', 'الرفض معروف بكوده (DOCS_GATE_BLOCKED)', e && e.code);
ok(audited.some((a) => a.action === 'op_docs_blocked' && a.detail && a.detail.code === 'DOCS_GATE_BLOCKED'), 'الرفض اتسجل في التدقيق بكوده');

// ٣) الفرد ببطاقة معتمدة ⇒ يعدّي + الاعتماد بيتحفظ
att('parties', 'CL-P', 'بطاقة الرقم القومي', 'معتمد');
ok(fields('TR-1', 'DR-1', 'CL-P').length === 0, 'الفرد ببطاقة معتمدة = صفر منع', fields('TR-1', 'DR-1', 'CL-P'));
ok((() => { try { return db.prepare("SELECT count(*) n FROM docs_gate_approved WHERE entity='parties' AND code='CL-P'").get().n > 0; } catch (x) { return false; } })(), 'الاعتماد اتحفظ في ذاكرة الاعتماد (docs_gate_approved)');

// ٤) الشركة: سجل بدون بطاقة ⇒ منع على doc_client_card
party('CL-C', 'شركة', 'شركة نقل');
att('parties', 'CL-C', 'السجل التجاري', 'معتمد');
ok(has('TR-1', 'DR-1', 'CL-C', 'doc_client_card'), 'الشركة بسجل من غير بطاقة = ممنوع (doc_client_card)', fields('TR-1', 'DR-1', 'CL-C'));

// ٤ب) الشركة بسجل + بطاقة قومية من غير ضريبية ⇒ لسه ممنوعة (القرار: الضريبية هي البطاقة)
att('parties', 'CL-C', 'بطاقة الرقم القومي', 'معتمد');
ok(has('TR-1', 'DR-1', 'CL-C', 'doc_client_card'), 'الشركة بسجل + قومي من غير ضريبية = ممنوع (doc_client_card)', fields('TR-1', 'DR-1', 'CL-C'));
let ec = null; try { LG.assert({ truck: 'TR-1', driver: 'DR-1', client: 'CL-C' }); } catch (x) { ec = x; }
ok(!!ec && ec.status === 403, 'شركة بسجل + قومي بس ⇒ ٤٠٣', ec && ec.status);

// ٥) الشركة بسجل + بطاقة ضريبية ⇒ يعدّي
att('parties', 'CL-C', 'البطاقة الضريبية', 'معتمد');
ok(fields('TR-1', 'DR-1', 'CL-C').length === 0, 'الشركة بسجل + بطاقة ضريبية = صفر منع', fields('TR-1', 'DR-1', 'CL-C'));

// ٦) مخزن المستندات وقع: المعتمد قبل كده يعدّي مع تنبيه مسجّل
audited.length = 0;
db.exec('DROP TABLE attachments');
ok(fields('TR-1', 'DR-1', 'CL-P').length === 0, 'المخزن وقع: المعتمدين قبل كده عدّوا (صفر منع)', fields('TR-1', 'DR-1', 'CL-P'));
ok(audited.some((a) => a.action === 'docs_gate_store_down_pass'), 'العدّي مع تنبيه مسجّل (docs_gate_store_down_pass)');

// ٧) المخزن وقع + عميل مش معروف قبل كده ⇒ يتقفل (مش يتفتح)
party('CL-N', 'فرد', 'عميل جديد');
const f7 = fields('TR-1', 'DR-1', 'CL-N');
ok(f7.indexOf('doc_client_id') >= 0, 'المخزن وقع + عميل مش معروف = ممنوع (مش فتح على العطل)', f7);

// ٨) البوابة مقفولة = صفر منع
settings.docs_gate_enforce = false;
ok(fields('TR-1', 'DR-1', 'CL-N').length === 0, 'docs_gate_enforce=false = صفر منع');
settings.docs_gate_enforce = true;

console.log(pass + ' نجح / ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
