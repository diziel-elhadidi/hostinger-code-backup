'use strict';
// test/custody-party.test.js — 2026-12-28
// العهدة: مين استلمها فعلًا (received_by_party) — قاعدة اللي بيدفع فلوس هوا اللي يشوفها.
//   1) العمود بيتضاف على custody (ensure).
//   2) المصنّف: كلمة واحدة واضحة ⇒ فئة، أي شك ⇒ null (مفيش تخمين).
//   3) backfill: بيملأ الواضح وبيسيب الشك null وبيطلع تقرير.
//   4) السواق: عهدته هو بس + عدّاد اللي مش محدد.
//   5) الحارس: prepare() بيرفض إنشاء عهدة من غير received_by_party.
//   6) شاشة العهدة فيها الحقل وقابل للتعديل من التشغيل.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const mem = new DatabaseSync(':memory:');
mem.exec('CREATE TABLE custody (id INTEGER PRIMARY KEY, code TEXT, operation TEXT, received_by TEXT, side TEXT, amount REAL, state TEXT)');
const D = { db: { prepare: (q) => mem.prepare(q), exec: (q) => mem.exec(q) }, audit: () => { }, now: () => '2026-12-28T00:00:00Z', getSettings: () => ({}) };
const dbP = require.resolve(path.join(ROOT, 'db')); require.cache[dbP] = { id: dbP, filename: dbP, loaded: true, exports: D };

const CP = require(path.join(ROOT, 'custodyparty'));

// ١) العمود
ok(CP.ensure() === true, 'ensure() نجح');
const cols = mem.prepare('PRAGMA table_info(custody)').all().map((r) => r.name);
ok(cols.includes('received_by_party'), 'العمود received_by_party موجود على custody', cols);

// ٢) المصنّف
const c = (t, n) => CP.classify(t, n || []);
ok(c('محمد السواق') === 'driver', 'نص فيه «السواق» ⇒ driver');
ok(c('مالك العربية') === 'owner', 'نص فيه «مالك» ⇒ owner');
ok(c('العميل نفسه') === 'client', 'نص فيه «العميل» ⇒ client');
ok(c('خزنة الشركة') === 'company', 'نص فيه «الشركة» ⇒ company');
ok(c('أحمد', ['أحمد']) === 'driver', 'اسم من جدول السواقين ⇒ driver');
ok(c('شركة أحمد للمالك', ['أحمد']) === null, 'اسم سواق + كلمة مالك ⇒ null (مش تخمين)');
ok(c('شخص ما') === null, 'نص مبهم ⇒ null');
ok(c('') === null, 'فاضي ⇒ null');

// ٣) backfill
mem.exec("INSERT INTO custody(code,operation,received_by,side,amount,state) VALUES ('CU-1','OP-1','السواق محمد','العميل',1000,'سارية')");
mem.exec("INSERT INTO custody(code,operation,received_by,side,amount,state) VALUES ('CU-2','OP-1','شخص ما','المورد',500,'سارية')");
mem.exec("INSERT INTO custody(code,operation,received_by,side,amount,state) VALUES ('CU-3','OP-1','مالك العربية','المورد',700,'سارية')");
const rep = CP.backfill();
ok(rep.ok === true && rep.scanned === 3, 'backfill قرأ ٣ صفوف', rep);
ok(rep.set.driver === 1 && rep.set.owner === 1, 'backfill صنّف الواضح بس', rep.set);
ok(rep.unresolved.length === 1 && rep.unresolved[0].code === 'CU-2', 'backfill ساب المبهم null وبيلغّي عنه', rep.unresolved);
const got = mem.prepare("SELECT code, received_by_party FROM custody ORDER BY code").all().map((r) => r.code + '=' + (r.received_by_party === null ? 'null' : r.received_by_party));
ok(got[0] === 'CU-1=driver' && got[1] === 'CU-2=null' && got[2] === 'CU-3=owner', 'النتيجة على القاعدة صح', got);
const again = CP.backfill();
ok(again.scanned === 1 && again.unresolved.length === 1, 'إعادة التشغيل ما بتعيدش تصنيف المحدد', again);

// ٤) السواق
const rows = [
  { operation: 'OP-9', state: 'سارية', amount: 1000, received_by_party: 'driver' },
  { operation: 'OP-9', state: 'سارية', amount: 500, received_by_party: '' },
  { operation: 'OP-9', state: 'سارية', amount: 700, received_by_party: 'owner' },
  { operation: 'OP-9', state: 'ملغاة', amount: 999, received_by_party: 'driver' },
];
const fd = CP.forDriver(rows, 'OP-9');
ok(fd.amount === 1000, 'السواق بيشوف عهدته هو بس (مش عهدة المالك)', fd);
ok(fd.unassigned === 1, 'الصفوف غير المحددة بتطلع كعدّاد تحذير', fd);

// ٥) الحارس في prepare
const SRC = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const iGuard = SRC.indexOf("if (e === 'custody') {");
const iInsert = SRC.indexOf("= prepare(e, b, u, null)");
ok(iGuard > 0, 'حارس العهدة موجود في server.js');
ok(iGuard > 0 && iInsert > iGuard, 'الحارس جوه prepare — قبل مسار الإنشاء', { iGuard, iInsert });
ok(SRC.indexOf("من غيرها العهدة مش بتتحفظ") > iGuard, 'رسالة الرفض واضحة وبتقول السبب');

// ٦) شاشة العهدة
const M = require(path.join(ROOT, 'meta'));
const f = (M.entities.custody.fields || []).find((x) => x.k === 'received_by_party');
ok(!!f, 'حقل received_by_party موجود في شاشة العهدة');
ok(!!f && !f.noform, 'الحقل بيظهر في الفورم (مش noform)');
ok(!!f && Array.isArray(f.edit) && f.edit.includes('operations'), 'التشغيل يقدر يصححه');
ok(!!f && (f.opts || []).join(',') === 'client,owner,driver,company', 'القيم محددة', f && f.opts);

console.log('custody-party: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
