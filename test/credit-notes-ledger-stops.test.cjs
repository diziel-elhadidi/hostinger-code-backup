'use strict';
// needs: empty-db
// قرار محمد (١ يناير ٢٠٢٧، عبر main): لو قراية الإشعارات الدائنة فشلت، **الدفتر يقف**.
// ممنوع دفتر اليومية يطلع بأرقام ناقصة في السكوت — العميل يشوف رصيد مش مطابق للفاتورة.
const H = require('./_ujops');
const { D } = H.boot('cnstops');
const t = H.harness();
const K = require('../compute');
const J = require('../journal');

// ١) الحالة السليمة: مفيش وقف (وإلا التيست بيمرّر نفسه)
let healthy = true;
try { K.creditNoteLedgerRows(); } catch (e) { healthy = false; }
t.ok(healthy, 'الجدول سليم: قراية الإشعارات مابتوقفش حاجة');

// ٢) نكسر الجدول (عمود ناقص) — نفس نوع الفشل اللي الدفتر كان بيبلعه
D.db.exec('DROP TABLE IF EXISTS credit_notes');
D.db.exec('CREATE TABLE credit_notes(id INTEGER PRIMARY KEY, wrong_col TEXT)');

let e1 = null;
try { K.creditNoteLedgerRows(); } catch (e) { e1 = e; }
t.ok(!!e1 && e1.code === 'CREDIT_NOTES_UNREADABLE', 'قراية الإشعارات الفاشلة بترمي CREDIT_NOTES_UNREADABLE', e1 && (e1.code || e1.message));

let e2 = null;
try { K.computeAll(); } catch (e) { e2 = e; }
t.ok(!!e2 && e2.code === 'CREDIT_NOTES_UNREADABLE', 'computeAll مابيرجّعش دفتر ناقص — بيوقف', e2 && (e2.code || e2.message));

let e3 = null;
try { J.build(); } catch (e) { e3 = e; }
t.ok(!!e3, 'دفتر اليومية بيوقف مش بيرجّع قيود من غير الإشعارات', e3 && e3.message);

t.done();
