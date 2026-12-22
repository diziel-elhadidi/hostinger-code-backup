'use strict';
// test/docscore-badges.test.cjs — UJ-SCORE-02 (الشارات الأربعة) + UJ-SCORE-01-4 (التحديث التلقائي)
//   node test/docscore-badges.test.cjs
const { DatabaseSync } = require('node:sqlite');
const DS = require('../docscore');

let fails = 0;
const ok = (c, label, extra) => { if (!c) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (g, w, label) => ok(String(g) === String(w), label, `متوقع ${w} · طلع ${g}`);

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE trucks(code TEXT PRIMARY KEY, head_plate TEXT, insurance_exp TEXT, head_exp TEXT, gps_no TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE drivers(code TEXT PRIMARY KEY, name TEXT, national_id TEXT, license_no TEXT, license_exp TEXT, face_ref_approved TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE parties(code TEXT PRIMARY KEY, name TEXT, commercial_reg TEXT, tax_no TEXT, national_id TEXT, is_archived INTEGER DEFAULT 0)");
db.exec("CREATE TABLE attachments(id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT, ref_code TEXT, kind TEXT, name TEXT, created_at TEXT)");

const DAY = 864e5;
const iso = (d) => new Date(Date.now() + d * DAY).toISOString().slice(0, 10);
let settings = {};
const notes = [];
const D = { db, getSettings: () => settings, setSetting: (k, v) => { settings = Object.assign({}, settings, { [k]: v }); }, audit: () => { } };
const NT = { staff: (roles) => [7, 8], notify: (ids, n) => { notes.push(n); return ids.length; } };
DS._use({ D, NT });

const att = (entity, code, kind) => Number(db.prepare('INSERT INTO attachments(entity,ref_code,kind,name) VALUES(?,?,?,?)').run(entity, code, kind, kind).lastInsertRowid);
const approve = (entity, code, kind, attId, exp) => DS.approve({ entity, code, kind, attachment_id: attId, expires_at: exp || null, by: 'admin' });

// ---------- ٢. الشارات الأربعة ----------
// قرار محمد ١٩ ديسمبر: أقل من ٥٠ ضعيف · ٥٠–٧٩ مقبول · ٨٠–٩٩ موثق · ١٠٠ موثق بالكامل
eq(DS.badge(0).ar, 'ضعيف', '٠٪ = ضعيف');
eq(DS.badge(49.9).ar, 'ضعيف', '٤٩٫٩٪ = ضعيف');
eq(DS.badge(50).ar, 'مقبول', '٥٠٪ = مقبول (الحد داخل)');
eq(DS.badge(79).ar, 'مقبول', '٧٩٪ = مقبول');
eq(DS.badge(80).ar, 'موثق', '٨٠٪ = موثق');
eq(DS.badge(99).ar, 'موثق', '٩٩٪ = موثق');
eq(DS.badge(100).ar, 'موثق بالكامل', '١٠٠٪ = موثق بالكامل');
eq(DS.badge(100).en, 'Fully documented', 'الشارة بالإنجليزي كمان');
ok(['ok', 'warn', 'bad'].includes(DS.badge(85).tone), 'الشارة معاها لون للواجهة', DS.badge(85).tone);
eq(DS.badge(null).ar, '—', 'نسبة مش معروفة = «—» مش شارة غلط');

// الشارة بتطلع مع النسبة نفسها في كل مكان
db.prepare('INSERT INTO trucks(code,head_plate,insurance_exp,head_exp,gps_no) VALUES(?,?,?,?,?)').run('TR-0', 'ط س 000', null, null, null);
let c0 = DS.compute('trucks', 'TR-0');
eq(c0.score, 0, 'عربية من غير مستندات = ٠٪');
eq(c0.badge.ar, 'ضعيف', 'والشارة «ضعيف» جوه الحساب نفسه');
ok(DS.view('operations', c0).badge && DS.view('operations', c0).badge.ar === 'ضعيف', 'الشارة موجودة في اللي بيشوفه التشغيل');
ok(DS.view('driver', c0).badge.ar === 'ضعيف', 'والشارة موجودة في اللي بيشوفه السواق (بس بدون تفاصيل)');
ok(DS.view('driver', c0).items.every((i) => i.field === undefined && i.attachment_id === undefined), 'والسواق بيشوف حالة المستند بس — مش مساره ولا مرفقه');

// نسبة حقيقية توصل لشارة أعلى: عربية كاملة
db.prepare('INSERT INTO trucks(code,head_plate,insurance_exp,head_exp,gps_no) VALUES(?,?,?,?,?)').run('TR-F', 'ط س 999', iso(300), iso(300), 'G-1');
for (const k of ['التأمين', 'رخصة العربية', 'إثبات ملكية', 'صورة العربية — أمامي']) approve('trucks', 'TR-F', k, att('trucks', 'TR-F', k), iso(300));
let cF = DS.compute('trucks', 'TR-F');
eq(cF.score, 90, 'عربية بالإجباري كله + التتبع = ٩٠٪');
eq(cF.badge.ar, 'موثق', 'الشارة «موثق» — ناقص رخصة المقطورة الاختيارية');
approve('trucks', 'TR-F', 'رخصة مقطورة', att('trucks', 'TR-F', 'رخصة مقطورة'), iso(300));
cF = DS.compute('trucks', 'TR-F');
eq(cF.score, 100, 'وبعد المقطورة = ١٠٠٪');
eq(cF.badge.ar, 'موثق بالكامل', 'الشارة بقت «موثق بالكامل»');

// تقرير النواقص فيه الشارة كمان
const rep = DS.report({ kind: 'trucks' });
ok(rep.rows.length && rep.rows.every((r) => r.badge && r.badge.ar), 'كل صف في تقرير النواقص معاه شارة');
ok(rep.rows.some((r) => r.code === 'TR-0' && r.badge.ar === 'ضعيف'), 'الصف الناقص شارته «ضعيف»');

// الحدود من الإعدادات مش من الكود
settings = Object.assign({}, settings, { docscore: Object.assign({}, (settings.docscore || {}), { badges: [{ min: 90, ar: 'ممتاز', en: 'Excellent', tone: 'ok' }, { min: 60, ar: 'جيد', en: 'Good', tone: 'warn' }, { min: 0, ar: 'ناقص', en: 'Incomplete', tone: 'bad' }] }) });
eq(DS.badge(85).ar, 'جيد', 'لو الإدارة غيّرت الحدود، الشارة بتتغير معاها');
eq(DS.badge(95).ar, 'ممتاز', 'وحد ٩٠ بيشتغل');
settings = {};

// ---------- ١-٤. التحديث التلقائي (الإشعار) ----------
// مستند انتهى، ومستند قرب ينتهي، ومستند سليم
db.prepare('INSERT INTO drivers(code,name,national_id,license_no,license_exp,face_ref_approved) VALUES(?,?,?,?,?,?)').run('DR-EXP', 'سواق منتهي', '29001011234567', 'L-1', iso(-5), 'admin');
db.prepare('INSERT INTO drivers(code,name,national_id,license_no,license_exp,face_ref_approved) VALUES(?,?,?,?,?,?)').run('DR-SOON', 'سواق قرب', '29001011234568', 'L-2', iso(10), 'admin');
db.prepare('INSERT INTO drivers(code,name,national_id,license_no,license_exp,face_ref_approved) VALUES(?,?,?,?,?,?)').run('DR-OK', 'سواق سليم', '29001011234569', 'L-3', iso(400), 'admin');

let sw = DS.sweep({ dry: true });
ok(sw.expired.some((x) => x.code === 'DR-EXP' && x.doc === 'تاريخ انتهاء الرخصة'), 'السويب لقى الرخصة المنتهية', JSON.stringify(sw.expired.map((x) => x.code + '/' + x.doc)));
ok(sw.expiring.some((x) => x.code === 'DR-SOON'), 'ولقى اللي قرب ينتهي');
ok(!sw.expiring.some((x) => x.code === 'DR-OK'), 'ومش بيزعج حد على مستند سليم');
eq(notes.length, 0, 'الفحص الجاف مابيبعتش إشعار');

sw = DS.sweep({});
ok(sw.notified > 0, 'التشغيل الحقيقي بعت إشعارات', 'notified=' + sw.notified);
ok(notes.length > 0, 'الإشعار وصل');
const n0 = notes[0];
eq(n0.type, 'doc_expiry', 'نوع الإشعار معروف للتفضيلات');
ok(n0.title.includes('مستند'), 'عنوان الإشعار مفهوم', n0.title);
ok(/انتهى|بينتهي/.test(n0.body), 'ونصه بيقول انتهى ولا هيخلص', n0.body);
ok(n0.body.includes('%'), 'ونصه فيه النسبة', n0.body);
ok(n0.url === '/docscore', 'ولينك على شاشة النسبة');
const afterFirst = notes.length;
const sw2 = DS.sweep({});
eq(sw2.notified, 0, 'نفس اليوم: مفيش إشعار مكرر');
eq(notes.length, afterFirst, 'وعدد الإشعارات ما زادش');

console.log('\n' + (fails ? 'FAILED' : 'ALL PASS') + ' — ' + (fails ? fails + ' فشل' : 'كل الفحوص نجحت'));
process.exit(fails ? 1 : 0);
