'use strict';
// test/procsafe-note-safe-0101.test.js — إثبات إن التسجيل نفسه مابيكسرش الشغل (SILENT-CATCH-4784)
//
// السبب: ٦١٦ catch اتحوّلوا لـprocsafe.note. لو note بيرمي أو بيتعلّق، الإصلاح نفسه
// بيبقى عطل جديد. التيست بيثبت:
//   ١) note مابيرميش على أي مدخل بايظ (رسالة بترمي · كائن دائري · null · نص).
//   ٢) note جوه معاملة، والمعاملة بترمي: الخطأ الأصلي بيطلع زي ما هو (note مابيغطيهوش).
//   ٣) note لما مجلد البيانات مش قابل للكتابة: مابيرميش.
//   ٤) الأداء: ٢٠٠ تسجيل في أقل من ثانية (التسجيل في مسار خطأ، مش في المسار الساخن).
//   ٥) السطر المكتوب JSON فيه kind وwhere.
const N = require('./_named')('PROCSAFE-NOTE-SAFE');
const D = N.boot();
// _named بيحط procsafe مزيّف (no-op) لتيستات تانية — هنا محتاجين الحقيقي بالحرف.
const PS_PATH = require.resolve(require('node:path').join(N.ROOT, 'procsafe'));
delete require.cache[PS_PATH];
const PS = require(PS_PATH);
const fs = require('node:fs');
const path = require('node:path');

const DATA = D.DATA_DIR || process.env.DATA_DIR;
const LOG = PS.logFile();   // المسار اللي procsafe بيكتب فيه فعلاً (بيتحدد وقت التحميل)
const tryNote = (kind, err, extra) => { try { PS.note(kind, err, extra); return null; } catch (e) { return e; } };

// ١) مدخلات بايظة
const hostile = { get message() { throw new Error('getter blew up'); } };
N.ok(tryNote('t1', hostile, { where: 'x:1' }) === null, 'كائن رسالته بترمي: note مابيرميش');
const circ = { message: 'دائري' }; circ.self = circ;
N.ok(tryNote('t2', circ, { where: 'x:2' }) === null, 'كائن دائري: note مابيرميش');
N.ok(tryNote('t3', null, { where: 'x:3' }) === null, 'null: note مابيرميش');
N.ok(tryNote('t4', 'نص عادي', null) === null, 'نص من غير where: note مابيرميش');
N.ok(tryNote('t5', new Error('عادي'), { where: 'x:5', extra: circ }) === null, 'extra دائري: note مابيرميش');

// ٢) جوه معاملة بترمي — الخطأ الأصلي بيطلع
let caught = null;
try {
  D.db.exec('BEGIN');
  PS.note('tx', new Error('داخل المعاملة'), { where: 'x:tx' });
  D.db.exec('ROLLBACK');
  throw new Error('الخطأ الأصلي');
} catch (e) { caught = e; }
N.ok(caught && caught.message === 'الخطأ الأصلي', 'note جوه معاملة: الخطأ الأصلي طلع زي ما هو', caught && caught.message);

// ٣) مجلد غير قابل للكتابة
const before = process.env.DATA_DIR;
let err3 = null;
try {
  process.env.DATA_DIR = path.join(DATA, 'nope', 'deeper');
  // المسار مش موجود — procsafe بيعمل mkdir؛ بنمنع بالمسار تحت ملف
  const blocker = path.join(DATA, 'blocker');
  try { fs.writeFileSync(blocker, 'x'); } catch (e) { /* موجود */ }
  process.env.DATA_DIR = path.join(blocker, 'sub');   // ملف مش مجلد ⇒ mkdir بيفشل
  err3 = tryNote('t6', new Error('مجلد مقفول'), { where: 'x:6' });
} finally { process.env.DATA_DIR = before; }
N.ok(err3 === null, 'مجلد البيانات مقفول: note مابيرميش', err3 && err3.message);

// ٤) الأداء — ٢٠٠ تسجيل
const t0 = process.hrtime.bigint();
for (let i = 0; i < 200; i++) PS.note('perf', new Error('قياس ' + i), { where: 'perf:' + i });
const ms = Number(process.hrtime.bigint() - t0) / 1e6;
N.ok(ms < 1000, '٢٠٠ تسجيل في أقل من ثانية', Math.round(ms) + 'ms');
N.ok(ms / 200 < 5, 'متوسط التسجيل أقل من ٥ms للسطر', Math.round(ms / 200 * 100) / 100 + 'ms');

// ٥) السطر المكتوب مقروء وفيه kind وwhere
let last = '';
try {
  const txt = fs.readFileSync(LOG, 'utf8').trim().split('\n');
  last = txt[txt.length - 1];
} catch (e) { last = ''; }
let row = null; try { row = JSON.parse(last); } catch (e) { row = null; }
N.ok(!!row && row.kind === 'perf' && /perf:199/.test(String(row.where)), 'السطر الأخير JSON فيه kind وwhere', last.slice(0, 160));
N.ok(!!row && !!row.at && !!row.message, 'السطر فيه الوقت والرسالة', row && { at: row.at, message: row.message });

N.done();
