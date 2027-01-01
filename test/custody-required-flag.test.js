'use strict';
// ============================================================================
// شرط «هل توجد عهدة قبل التحرك؟» = «نعم» (سؤال main، ٢٠٢٦-١٢-٢٣)
// برود: ١٢٨ نقلة، has_custody = «لا» في ١١٩ منهم ⇒ مفيش نقلة محتاجة عهدة أصلًا.
// الاختبار ده بيثبت إن الشرط **بيتقرا** فعلًا في التلات مسارات (بوابة العهدة ·
// إقرار السواق · شاشة السواق)، وإن «لا» معناها المسار مقفول من غير أي قفل على
// السواق، وإن الحفظ من الشاشة مسموح للتشغيل (الحقل مش noform ومش مقفول بـedit).
//   node test/custody-required-flag.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

const mem = new DatabaseSync(':memory:');
mem.exec(`CREATE TABLE operations (id INTEGER PRIMARY KEY, code TEXT, status TEXT, has_custody TEXT,
  custody_confirms TEXT, from_place_id TEXT, offer TEXT)`);
mem.exec(`CREATE TABLE custody (id INTEGER PRIMARY KEY, code TEXT, operation TEXT, void TEXT, review TEXT,
  custody_at TEXT, custody_place TEXT, custody_place_source TEXT, updated_at TEXT)`);
mem.exec(`CREATE TABLE custody_acks (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, custody TEXT,
  party TEXT NOT NULL, mode TEXT, signer_kind TEXT, signer_name TEXT, signer_role TEXT, stage TEXT,
  place TEXT, lat REAL, lng REAL, at TEXT NOT NULL, by_user TEXT, ip TEXT, note TEXT, doc_no TEXT,
  attachment_id INTEGER, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT, created_at TEXT)`);
mem.exec('CREATE TABLE places (code TEXT, name TEXT, lat REAL, lng TEXT)');
mem.exec('CREATE TABLE offers (code TEXT, from_place TEXT)');

// نقلة «نعم» من غير سجل عهدة، ونقلة «لا»
mem.exec("INSERT INTO operations(id,code,status,has_custody) VALUES(1,'OP-FLAG-1','جاري التنفيذ','نعم')");
mem.exec("INSERT INTO operations(id,code,status,has_custody) VALUES(2,'OP-FLAG-2','جاري التنفيذ','لا')");

const D = {
  db: { prepare: (q) => mem.prepare(q), exec: (q) => mem.exec(q) },
  now: () => '2026-12-23T05:00:00Z', audit: () => {}, bump: () => {},
  getSettings: () => ({}), noTest: () => '',
  update: () => {}, tx: (fn) => fn(),
};
const dbP = require.resolve('../db'); require.cache[dbP] = { id: dbP, filename: dbP, loaded: true, exports: D };
let CF, CA;
try { CF = require('../custodyflow'); CA = require('../custodyack'); } catch (e) { console.log('✗ تحميل الموديولات فشل — ' + e.message); process.exit(1); }

// ---- ١) «نعم» = المسار شغال وبيطلب العهدة ----
ok(CA.custodyRequired({ has_custody: 'نعم' }) === true, 'إقرار السواق: «نعم» ⇒ النقلة فيها عهدة');
ok(CA.custodyRequired({ has_custody: 'لا' }) === false, 'إقرار السواق: «لا» ⇒ مفيش عهدة مطلوبة');
const g1 = CF.gate('OP-FLAG-1');
ok(g1.required === true, 'بوابة العهدة: «نعم» ⇒ البوابة مطلوبة على النقلة');
ok(g1.ok === false && g1.code === 'custody_record', '«نعم» من غير سجل عهدة ⇒ مقفولة على «سجل عهدة» (مش على السواق)');
const g2 = CF.gate('OP-FLAG-2');
ok(g2.required === false && g2.ok === true, '«لا» ⇒ البوابة متوقفة، ومفيش قفل على السواق');

// ---- ٢) الحقل بيتقرا في الكود اللي بيحكم على السواق ----
const DRV = R('driver.js'), ACK = R('custodyack.js'), FLOW = R('custodyflow.js');
ok(/o\.has_custody === 'نعم'/.test(DRV), 'شاشة السواق بتقرا has_custody');
ok(/function custodyRequired\(o\)/.test(ACK) && /has_custody === ST\.YES/.test(ACK), 'إقرار السواق بيقرا has_custody (بثابت ST.YES من statuses)');
ok(require('../statuses').ST.YES === (/o\.has_custody === '([^']+)'/.exec(DRV) || [])[1], 'ST.YES = نفس نص «نعم» اللي شاشة السواق بتقارن بيه');
// ٢٥ ديسمبر ٢٠٢٦: البوابة بقت بتقرا الحقل بالمساعد YES() (custodyflow.js:25 — بيقبل «نعم»/1/true/yes/y)
// بدل المقارنة الحرفية القديمة. المطلوب إن الحقل هو المصدر — مش شكل المقارنة.
ok(/String\(o\.has_custody \|\| ''\) === 'نعم'/.test(FLOW) || /YES\(o\.has_custody\)/.test(FLOW), 'بوابة العهدة بتقرا has_custody');

// ---- ٣) الحقل بيتحفظ من الشاشة (الشغل) ----
const META = R('meta.js'), SRV = R('server.js'), APP = R('public/app.js');
const opsBlock = META.slice(META.indexOf("operations: { title:'العمليات المنفذة'"), META.indexOf("operations: { title:'العمليات المنفذة'") + 40000);
const fieldLine = ((opsBlock.match(/F\('has_custody'[^\n]*/) || [''])[0].split('), F(')[0]);   // تعريف الحقل لوحده — مش اللي جنبه
ok(!!fieldLine, 'الحقل معرّف في نموذج العمليات');
ok(fieldLine && !/noform/.test(fieldLine) && !/computed/.test(fieldLine), 'الحقل مش noform ومش محسوب ⇒ بيظهر في النموذج');
ok(fieldLine && !/\bedit:\s*\[/.test(fieldLine), 'الحقل مش مقفول بقايمة edit ⇒ بياخد صلاحية تعديل العمليات');
ok(/update:\[[^\]]*'operations'[^\]]*\]/.test(opsBlock), 'دور «operations» عنده صلاحية تعديل النقلة (فيتحفظ الحقل)');
ok(/if \(f\.computed \|\| f\.auto \|\| f\.noform\) continue;/.test(SRV), 'مسار الحفظ بيرفض noform ويقبل باقي الحقول');
ok(/f\.k in input/.test(SRV), 'الحفظ بيمشي على حقول النموذج المعرّفة (has_custody منهم)');
ok(/formFields = fields\.filter\(f => !f\.computed && !f\.auto && !f\.noform\)/.test(APP), 'الواجهة بترسم الحقل في النموذج');
ok(/ui\.hidden\.has\(f\.group\)/.test(APP), 'hiddenGroups بتخفي عمود الجدول بس — مش الحقل في النموذج');
// فخ معروف: نقل has_custody من الطلب للنقلة بيحصل وقت الإنشاء بس
ok(/if \(of0\.has_custody === 'نعم' && !\('has_custody' in input\)\)/.test(SRV) && /e === 'operations' && !existing/.test(SRV), 'نقل «نعم» من الطلب للنقلة وقت الإنشاء بس (نقلة موجودة = تعديل يدوي)');

console.log('\n' + (fails ? ('✗ ' + fails + ' فشل من ' + checks) : ('✓ كل الـ' + checks + ' فحص عدّوا')));
process.exit(fails ? 1 : 0);
