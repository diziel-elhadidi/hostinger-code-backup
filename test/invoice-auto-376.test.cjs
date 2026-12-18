'use strict';
// test/invoice-auto-376.test.cjs — بند ٣٧٦: فاتورة لكل نقلة في ٤٨ ساعة من البوليصة وإثبات التسليم.
// اللي بيتولّد تلقائيًا = **مسودة** (مفيش إرسال ولا مطالبة لأي حد). الإصدار فعل ستاف.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.IA_DIR || path.join(__dirname, '..', '.testdata-invauto376');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
try { const mp = require.resolve('../moneydocs'); require.cache[mp] = { id: mp, filename: mp, loaded: true, exports: { allows: () => true } }; } catch (e) {}

const D = require('../db');
try { require('../bol'); } catch (e) { console.error('bol load', e.message); }
const K = require('../compute');
const IV = require('../invoices');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
const ymd = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const daysAgo = (n) => ymd(new Date(Date.now() - n * 864e5));

function insOp(o) {
  const cols = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  const row = Object.assign({ start_date: daysAgo(6), status: 'تم التسليم', offer: 'OF-A', c_rate: 1000, tons: 10, qty_plan: 10, approval: 'معتمد' }, o);
  const use = Object.keys(row).filter((k) => cols.includes(k));
  db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));
}
function pod(opCode) { db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES('operations',?,?,?,?,?,?,?,?)").run(opCode, K.POD_KIND, 'pod.jpg', 'image/jpeg', 10, 'x', new Date().toISOString(), 'drv'); }
function bol(opCode) { db.prepare("INSERT INTO bols(bol_no,seal_no,verify_code,op_code,version,status,snapshot,issued_by,issued_at,is_test) VALUES(?,?,?,?,1,'valid','{}','acc',?,0)").run('BOL-' + opCode, 'S-' + opCode, 'C-' + opCode, opCode, new Date().toISOString()); }

// CL-A سقفه مفتوح عشان إصدار المسودة يعدي
db.prepare("INSERT INTO parties(code,name,type,status,approval,credit_limit,credit_days) VALUES('CL-A','عميل أ','عميل مباشر','نشط','معتمد',100000,30)").run();
db.prepare("INSERT INTO offers(code,client,from_place,to_place,cargo,tons,date,status,approval,pay_terms,price) VALUES('OF-A','CL-A','القاهرة','أسوان','بضاعة',10,?,'تم الاتفاق','معتمد','on_delivery',10000)").run(daysAgo(7));

// نقلة جاهزة: مسلمة + بوليصة + إثبات تسليم (تسليم من يومين = جوّه الـ٤٨ ساعة)
insOp({ code: 'OP-OK', delivery_date: daysAgo(1) }); bol('OP-OK'); pod('OP-OK');
// نقلة مسلمة من غير إثبات تسليم
insOp({ code: 'OP-NOPOD', delivery_date: daysAgo(1) }); bol('OP-NOPOD');
// نقلة مسلمة من غير بوليصة
insOp({ code: 'OP-NOBOL', delivery_date: daysAgo(1) }); pod('OP-NOBOL');
// نقلة متأخرة: تسليم من ٤ أيام
insOp({ code: 'OP-LATE', delivery_date: daysAgo(4) }); bol('OP-LATE'); pod('OP-LATE');
// نقلة لسه في الطريق
insOp({ code: 'OP-MOVE', status: 'في الطريق', delivery_date: null }); bol('OP-MOVE'); pod('OP-MOVE');
// نقلة عليها فاتورة صادرة بالفعل
insOp({ code: 'OP-DONE', delivery_date: daysAgo(3) }); bol('OP-DONE'); pod('OP-DONE');
db.prepare("INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,status,is_test,created_at) VALUES('INV-OLD','OP-DONE','CL-A','عميل أ',?, 'صادرة',0,?)").run(daysAgo(2), new Date().toISOString());

// ---- ١) الطابور: النقلات المستحقة بس ----
const q = IV.autoCandidates();
const codes = q.map((x) => x.op_code).sort();
ok(codes.includes('OP-OK') && codes.includes('OP-LATE'), 'الطابور فيه النقلتين الجاهزتين', codes.join(','));
ok(!codes.includes('OP-NOPOD'), 'من غير إثبات تسليم: مش في الطابور');
ok(!codes.includes('OP-NOBOL'), 'من غير بوليصة: مش في الطابور');
ok(!codes.includes('OP-MOVE'), 'لسه في الطريق: مش في الطابور');
ok(!codes.includes('OP-DONE'), 'عليها فاتورة صادرة: مش في الطابور');
const late = q.find((x) => x.op_code === 'OP-LATE');
ok(late && late.late === true && late.hours_since_delivery >= 48, 'المتأخر عن ٤٨ ساعة متعلّم late', JSON.stringify(late));
const okq = q.find((x) => x.op_code === 'OP-OK');
ok(okq && okq.late === false && okq.client === 'CL-A', 'اللي جوّه ٤٨ ساعة مش late والعميل معروف', JSON.stringify(okq));

// ---- ٢) التوليد: مسودة بس، مفيش إرسال ----
let notified = 0; try { const NT = require('../notify'); notified = Object.keys(NT).length; } catch (e) {}
const gen = IV.autoGenerateDrafts({ user: { username: 'system' }, limit: 10 });
ok(gen.generated.length === 2, 'اتولدت مسودتين', JSON.stringify(gen.generated.map((x) => x.invoice_no)));
const d1 = db.prepare("SELECT * FROM invoices WHERE op_code='OP-OK'").get();
ok(d1 && d1.status === 'مسودة', 'الحالة «مسودة» مش صادرة', d1 && d1.status);
ok(d1 && d1.total > 0 && d1.subtotal > 0, 'المسودة فيها مبالغ محسوبة', d1 && String(d1.total));
ok(d1 && Number(d1.auto_generated) === 1, 'معلّمة auto_generated=1');
ok(d1 && d1.invoice_no === 'DRAFT-OP-OK', 'رقم المسودة مؤقت DRAFT-<النقلة>', d1 && d1.invoice_no);
const l1 = db.prepare('SELECT * FROM invoice_lines WHERE invoice_no=?').all('DRAFT-OP-OK');
ok(l1.length >= 1, 'للمسودة بنود فاتورة (' + l1.length + ')');
ok(!db.prepare("SELECT 1 FROM invoices WHERE op_code='OP-NOPOD'").get(), 'مفيش مسودة للنقلة اللي من غير إثبات تسليم');

// ---- ٣) التوليد تاني: مفيش تكرار ----
const gen2 = IV.autoGenerateDrafts({ user: { username: 'system' }, limit: 10 });
ok(gen2.generated.length === 0, 'تشغيل تاني ما بيكررش مسودات');
ok(db.prepare("SELECT COUNT(*) c FROM invoices WHERE op_code='OP-OK'").get().c === 1, 'فاتورة واحدة بس للنقلة');

// ---- ٤) الإصدار فعل ستاف: المسودة تتحول لفاتورة صادرة برقم حقيقي ----
const iss = IV.issueDraft({ opCode: 'OP-OK', dueDays: 30, user: { username: 'acc1' } });
ok(iss && /^INV-/.test(iss.invoice_no), 'رقم فاتورة حقيقي بعد الإصدار', iss && iss.invoice_no);
const d2 = db.prepare('SELECT * FROM invoices WHERE op_code=?').get('OP-OK');
ok(d2 && d2.status === 'صادرة' && d2.invoice_no === iss.invoice_no, 'الحالة بقت صادرة');
ok(!db.prepare("SELECT 1 FROM invoices WHERE invoice_no='DRAFT-OP-OK'").get(), 'رقم المسودة اتشال');
const l2 = db.prepare('SELECT * FROM invoice_lines WHERE invoice_no=?').all(iss.invoice_no);
ok(l2.length >= 1, 'بنود الفاتورة اتنقلت للرقم الجديد');
ok(!!d2.due_date, 'ميعاد الاستحقاق اتحدد', d2 && d2.due_date);

// ---- ٥) النقلة اللي عليها فاتورة ما تدخلش الطابور تاني ----
ok(!IV.autoCandidates().some((x) => x.op_code === 'OP-OK'), 'بعد الإصدار خرجت من الطابور');

// ---- ٦) مفيش أي إرسال/دفع: الجداول المالية ما اتلمستش ----
const pays = db.prepare('SELECT COUNT(*) c FROM invoice_payments').get().c;
ok(pays === 0, 'مفيش دفعات اتسجلت تلقائيًا', String(pays));
const eta = db.prepare("SELECT COUNT(*) c FROM invoices WHERE COALESCE(eta_status,'not_sent')<>'not_sent'").get().c;
ok(eta === 0, 'مفيش إرسال لمصلحة الضرائب', String(eta));

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
