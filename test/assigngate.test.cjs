'use strict';
/* اختبار بوابة إسناد السواق (assigngate.js) — أمر محمد 2026-12-17.
   بيشتغل من غير سيرفر ومن غير better-sqlite3: بنحقن بديل لـ./db في require.cache،
   والبديل قاعدة SQLite حقيقية في الذاكرة (node:sqlite) — يعني التقرير والفحص بيتنادوا
   على جداول حقيقية، والاختبار الأول بيتأكد إن كل حاجة شغالة على قاعدة فاضية.
   node test/assigngate.test.cjs
   الهدف: تثبيت التلاتة (رخصة بتاريخ + رقم قومي سليم + صورة وش معتمدة) كشرط إسناد،
   وإن كل واحد ناقص يترفض بالاسم بتاعه. */

process.env.DZ_TEST_PINNED_DATA_DIR = '1';
if (!process.env.DZ_ASSIGNGATE_DATA) {
  const _os = require('os'), _fs = require('fs');
  const _d = _os.tmpdir() + '/assigngate-test-' + process.pid;
  try { _fs.mkdirSync(_d, { recursive: true }); } catch (e) {}
  process.env.DZ_ASSIGNGATE_DATA = _d;
  process.env.DATA_DIR = _d;
}
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

let mem = new DatabaseSync(':memory:');
const fake = {
  db: mem,
  noTest: () => '',
  getSettings: () => ({}),
  audit: () => {},
  now: () => '2026-12-17T00:00:00.000Z',
};
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fake, children: [], paths: [] };
const AG = require('../assigngate');

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log('ok   - ' + msg); }
  else { fail++; console.log('FAIL - ' + msg); }
}
const T = '2026-12-17';                       // يوم ثابت عشان الاختبار ما يبقاش معتمد على النهاردة
const plus = (n) => new Date(Date.parse(T + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// رقم قومي سليم مبني بالحرف: قرن ٢ + ٩١ + ٠٨ + ١٥ + محافظة ٠١ + ٢٣٤ + خانة ٥ (فردي = ذكر) + ٦
const NID_OK = '29108150123456';

function freshDb() { mem = new DatabaseSync(':memory:'); fake.db = mem; }
function makeTables() {
  mem.exec(`CREATE TABLE drivers (code TEXT PRIMARY KEY, name TEXT, status TEXT, license_exp TEXT, national_id TEXT,
            face_ref_doc TEXT, face_ref_approved TEXT, is_archived INTEGER DEFAULT 0)`);
  mem.exec(`CREATE TABLE attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT, ref_code TEXT, kind TEXT, review TEXT, stored TEXT)`);
  // 2026-12-22 (أمر main): البوابة بقت بتقرا مستودع المستندات وجدول النقلات بدل ما تسقط في صمت:
  //   • المرجع القديم (face_ref_doc) مايتقبلش غير لو بيحل لصف في documents.
  //   • شرط السجل التجاري/التأمين بيتطبّق على اللي لسه ما خلّصش نقلة، والسواق القديم لازم يكون معاه نقلة مقفولة.
  mem.exec(`CREATE TABLE documents (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, stored TEXT, deleted_at TEXT)`);
  mem.exec(`CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, driver TEXT, status TEXT)`);
  mem.prepare("INSERT OR IGNORE INTO documents(code,name,stored) VALUES('DOC-1','face-1.jpg','a.jpg')").run();
  mem.prepare("INSERT OR IGNORE INTO documents(code,name,stored) VALUES('DOC-9','face-9.jpg','b.jpg')").run();
}
function addDriver(o) {
  const d = Object.assign({ code: 'DR-001', name: 'سواق كامل', status: 'نشط', license_exp: plus(120), national_id: NID_OK, face_ref_doc: null, face_ref_approved: null, is_archived: 0 }, o || {});
  mem.prepare('INSERT INTO drivers (code,name,status,license_exp,national_id,face_ref_doc,face_ref_approved,is_archived) VALUES (?,?,?,?,?,?,?,?)')
    .run(d.code, d.name, d.status, d.license_exp, d.national_id, d.face_ref_doc, d.face_ref_approved, d.is_archived);
  return d;
}
function addFace(code, review, kind) {
  mem.prepare("INSERT INTO attachments (entity,ref_code,kind,review,stored) VALUES ('drivers',?,?,?,?)")
    .run(code, kind || 'صورة', review || 'معتمد', 'doc-' + code);
}

// ===== ١) قاعدة فاضية: مفيش جداول أصلاً =====
console.log('— قاعدة فاضية —');
{
  freshDb();
  let rep = null, threw = null;
  try { rep = AG.report({ today: T }); } catch (e) { threw = e; }
  ok(!threw, 'التقرير ما بيرميش على قاعدة فاضية');
  ok(rep && rep.total === 0 && rep.ready === 0 && rep.blocked === 0 && rep.empty === true, 'التقرير بيرجع أصفار و empty=true');
  const md = AG.toMarkdown(rep);
  ok(/السائقون: \*\*0\*\*/.test(md), 'التقرير النصي بيقول إن مفيش بيانات بدل ما يبان مكسور');
  const c = AG.check('DR-404', { today: T });
  ok(c.ok === false && c.missing.join() === 'driver', 'كود غير موجود = رفض بسبب «السائق»');
  let err = null; try { AG.assertAssign('DR-404', { today: T }); } catch (e) { err = e; }
  ok(err && err.status === 400 && /مش مسموح إسناد/.test(err.message), 'assertAssign بيرمي 400 برسالة مفهومة على قاعدة فاضية');
}

// ===== ٢) الرقم القومي: الطول والصيغة والتاريخ والمحافظة =====
console.log('— الرقم القومي —');
{
  const okNid = AG.nidCheck(NID_OK);
  ok(okNid.ok && okNid.birth === '1991-08-15' && okNid.gov === '01' && okNid.gender === 'ذكر', 'رقم سليم بيعدي وبيقرا الميلاد والمحافظة (1991-08-15 · 01 · ذكر)');
  ok(AG.nidCheck('2910815012345').code === 'length', '١٣ رقم = مرفوض بالطول');
  ok(/13 رقم/.test(AG.nidCheck('2910815012345').why), 'رسالة الطول بتقول العدد الفعلي (13 رقم — لازم 14)');
  ok(AG.nidCheck('29108150123A56').code === 'format', 'فيه حرف = مرفوض بالصيغة');
  ok(AG.nidCheck('29102310123456').code === 'date', 'تاريخ غير موجود (٣١ فبراير) = مرفوض');
  ok(AG.nidCheck('29108159923456').code === 'gov', 'كود محافظة ٩٩ = مرفوض');
  ok(AG.nidCheck('22222222222222').code === 'fake', 'رقم مكرر ١٤ مرة = مرفوض');
  ok(AG.nidCheck('49108150123456').code === 'century', 'أول رقم ٤ = مرفوض (قرن غير معروف)');
  ok(AG.nidCheck('33008150123456').code === 'future', 'تاريخ ميلاد في المستقبل = مرفوض');
  ok(AG.nidCheck('20008150123456').code === 'age', 'سن ١٢٦ سنة = مرفوض');
  ok(AG.nidCheck('').code === 'missing', 'فارغ = مرفوض كـ«غير مسجل»');
  ok(AG.nidCheck('٢٩١٠٨١٥٠١٢٣٤٥٦').ok === true, 'الأرقام العربية (٢٩١٠٨١٥٠١٢٣٤٥٦) بتتحول وتعدي');
}

// ===== ٣) الرخصة =====
console.log('— الرخصة —');
{
  ok(AG.licenseCheck(plus(30), T).ok, 'رخصة سارية = عدّت');
  ok(AG.licenseCheck(plus(-1), T).code === 'expired', 'منتهية امبارح = مرفوضة');
  ok(/منتهية من 1 يوم/.test(AG.licenseCheck(plus(-1), T).why), 'رسالة الانتهاء بتقول كام يوم');
  ok(AG.licenseCheck(T, T).ok, 'الرخصة التي تنتهي اليوم لا تزال سارية (اليوم نفسه)');
  ok(AG.licenseCheck('', T).code === 'missing', 'رخصة فاضية = مرفوضة (الترخيص الفاضي = غير مرخص)');
  ok(AG.licenseCheck('2026-13-01', T).code === 'format', 'تاريخ غلط = مرفوض');
}

// ===== ٤) البوابة: الكامل يعدي، وكل ناقص يترفض بالاسم =====
console.log('— البوابة —');
{
  freshDb(); makeTables();   // 2026-12-22: البوابة بقت تقرا المستودع والنقلات — فالبلوك ده بيشتغل على جداول حقيقية
  ['DR-001', 'DR-777'].forEach((c) => mem.prepare("INSERT INTO operations(code,driver,status) VALUES(?,?,?)").run('OP-' + c, c, 'تم التسليم'));   // سواقين قدام خلّصوا نقلة
  const full = { code: 'DR-001', name: 'سواق كامل', status: 'نشط', license_exp: plus(90), national_id: NID_OK, face_ref_doc: 'DOC-9', face_ref_approved: 'admin 2026-12-01' };
  const g = AG.gate(full, { today: T });
  ok(g.ok === true && g.missing.length === 0, 'سواق عنده التلاتة = بيعدي');
  ok(g.message === 'جاهز للإسناد', 'رسالة القبول واضحة');

  const noLic = AG.gate(Object.assign({}, full, { license_exp: '' }), { today: T });
  ok(noLic.ok === false && noLic.missing.includes('license') && /رخصة القيادة: غير مسجَّلة/.test(noLic.message), 'ناقص الرخصة = مرفوض والرسالة بتقول «رخصة القيادة»');

  const badNid = AG.gate(Object.assign({}, full, { national_id: '12345' }), { today: T });
  ok(badNid.ok === false && badNid.missing.join() === 'nid' && /الرقم القومي: 5 رقم/.test(badNid.message), 'رقم قومي قصير = مرفوض والرسالة بتقول «الرقم القومي» وطوله');

  const noFace = AG.gate(Object.assign({}, full, { face_ref_doc: null, face_ref_approved: null }), { today: T });
  ok(noFace.ok === false && noFace.missing.includes('face') && /صورة الوجه: لا توجد صورة مرفوعة/.test(noFace.message), 'مفيش صورة = مرفوض والرسالة بتقول «صورة الوجه»');

  const pendFace = AG.gate(Object.assign({}, full, { face_ref_doc: 'DOC-9', face_ref_approved: null }), { today: T });
  ok(pendFace.ok === false && /مستنية اعتماد/.test(pendFace.message), 'صورة مرفوعة في انتظار اعتماد = مرفوضة برسالة مختلفة عن «لا صورة»');

  const three = AG.gate({ code: 'DR-777', name: 'ناقص التلاتة', status: 'نشط', license_exp: '', national_id: '', face_ref_doc: null }, { today: T });
  ok(three.missing.join() === 'license,nid,face', 'ناقص التلاتة = التلاتة بيتقالوا مع بعض بالترتيب');
  ok(/رخصة القيادة/.test(three.message) && /الرقم القومي/.test(three.message) && /صورة الوجه/.test(three.message), 'الرسالة تذكر اسم كل ناقص لا «غير مسموح»');

  const susp = AG.gate(Object.assign({}, full, { status: 'غير نشط' }), { today: T });
  ok(susp.ok === false && susp.missing.join() === 'account', 'حساب موقوف = مرفوض كمان');

  const ph = AG.gate(Object.assign({}, full, { national_id: '30001011234567', id_is_placeholder: 1 }), { today: T });
  ok(ph.ok === false && ph.missing.join() === 'nid' && /مؤقت/.test(ph.message), 'الرقم المؤقت = مرفوض على برود');
}

// ===== ٥) قاعدة حقيقية: نفس السيناريوهات من الجداول =====
console.log('— على قاعدة حقيقية —');
{
  freshDb(); makeTables();
  addDriver({ code: 'DR-001', name: 'سواق كامل', license_exp: plus(200), national_id: NID_OK, face_ref_doc: 'DOC-1', face_ref_approved: 'admin 2026-12-01' });
  addDriver({ code: 'DR-002', name: 'منتهي الرخصة', license_exp: plus(-3), national_id: NID_OK });
  addFace('DR-002', 'معتمد');
  addDriver({ code: 'DR-003', name: 'رقم ناقص', license_exp: plus(50), national_id: '' });
  addFace('DR-003', 'معتمد');
  addDriver({ code: 'DR-004', name: 'بلا صورة', license_exp: plus(50), national_id: NID_OK });
  addFace('DR-004', 'قيد المراجعة');
  addDriver({ code: 'DR-005', name: 'صورة معتمدة كمرفق', license_exp: plus(50), national_id: NID_OK });
  addFace('DR-005', 'معتمد');
  ['DR-001', 'DR-002', 'DR-003', 'DR-004', 'DR-005'].forEach((c) => mem.prepare("INSERT INTO operations(code,driver,status) VALUES(?,?,?)").run('OP-' + c, c, 'تم التسليم'));   // سواقين قدام — شرط المستندات ما بيخصهمش

  const rep = AG.report({ today: T });
  ok(rep.total === 5, 'التقرير بيقرا الخمسة سواقين من الجدول');
  ok(rep.ready === 2, 'الجاهزين اتنين (DR-001 بالمرجعية القديمة و DR-005 بالمرفق المعتمد)');
  ok(rep.blocked === 3, 'المرفوضين تلاتة');
  ok(rep.by_reason.license === 1 && rep.by_reason.nid === 1 && rep.by_reason.face === 1, 'التوزيع بالمسبب: رخصة ١ · رقم قومي ١ · صورة ١');  ok(rep.rows.every((r) => r.missing_labels.length === (r.ready ? 0 : r.missing.length)), 'كل صف معاه أسماء الناقص بالعربي');

  const g1 = AG.assertAssign('DR-001', { today: T });
  ok(g1.ok, 'DR-001 بيعدي من assertAssign على قاعدة حقيقية');

  let e2 = null; try { AG.assertAssign('DR-002', { today: T }); } catch (e) { e2 = e; }
  ok(e2 && e2.status === 400 && /رخصة القيادة: منتهية/.test(e2.message), 'DR-002 بيترفض بسبب الرخصة بالاسم');
  ok(e2 && e2.gate_code === 'ASSIGN_GATE' && e2.missing.join() === 'license', 'الخطأ معاه كود ASSIGN_GATE وقايمة الناقص');

  let e3 = null; try { AG.assertAssign('DR-003', { today: T }); } catch (e) { e3 = e; }
  ok(e3 && /الرقم القومي/.test(e3.message), 'DR-003 بيترفض بسبب الرقم القومي بالاسم');

  let e4 = null; try { AG.assertAssign('DR-004', { today: T }); } catch (e) { e4 = e; }
  ok(e4 && /صورة الوجه: مرفوعة ومستنية اعتماد/.test(e4.message), 'DR-004: الصورة المرفوعة المستنية اعتماد بترفض برسالتها');

  ok(AG.check('DR-005', { today: T }).ok, 'DR-005: المرفق المعتمد في جدول المرفقات بيعدي من غير عمود مرجعية');
  ok(AG.check('dr-001', { today: T }).ok, 'كود بحروف صغيرة (dr-001) بيلاقي السواق ومش بيترفض غلط');
  const r4 = AG.check('DR-004', { today: T });
  ok(r4.face.code === 'pending', 'DR-004: مرفق موجود غير معتمد = pending لا missing');
}

// ===== ٦) جدول المرفقات مش موجود =====
console.log('— جداول ناقصة —');
{
  freshDb();
  mem.exec('CREATE TABLE drivers (code TEXT PRIMARY KEY, name TEXT, status TEXT, license_exp TEXT, national_id TEXT)');
  mem.prepare('INSERT INTO drivers (code,name,status,license_exp,national_id) VALUES (?,?,?,?,?)').run('DR-001', 'بلا أعمدة الصورة', 'نشط', plus(100), NID_OK);
  let rep = null, err = null;
  try { rep = AG.report({ today: T }); } catch (e) { err = e; }
  ok(!err && rep.total === 1 && rep.by_reason.face === 1, 'من غير جدول مرفقات: التقرير شغال والصورة بتتحسب ناقصة');
}

console.log('');

// ===== بند 384: قبل أول نقلة — السجل التجاري والتأمين لازم يكونوا مرفوعين ومعتمدين =====
console.log('— بند 384: سجل سواق الناقل قبل أول نقلة —');
{
  const M = require('../db');
  // 2026-12-22: مستودع المستندات لازم يكون موجود هنا كمان — المرجع القديم (DOC-1) بيتحقق منه.
  M.db.exec('CREATE TABLE IF NOT EXISTS documents (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, stored TEXT, deleted_at TEXT)');
  M.db.prepare("INSERT OR IGNORE INTO documents(code,name,stored) VALUES('DOC-1','face-1.jpg','a.jpg')").run();
  M.db.exec('CREATE TABLE IF NOT EXISTS operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, driver TEXT, status TEXT)');
  M.db.exec('CREATE TABLE IF NOT EXISTS attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT, ref_code TEXT, kind TEXT, name TEXT, mime TEXT, size INTEGER, created_at TEXT, created_by TEXT, expiry TEXT, review TEXT, review_by TEXT, review_at TEXT, review_note TEXT, stored TEXT)');
  M.db.exec('DELETE FROM operations'); M.db.exec('DELETE FROM attachments');
  const row = { code: 'DR-384', name: 'سواق ناقل', status: 'نشط', license_exp: '2027-03-01', national_id: NID_OK, face_ref_doc: 'DOC-1', face_ref_approved: 'admin' };
  const g1 = AG.gate(row, { today: T });
  ok(g1.ok === false && g1.missing.includes('record') && g1.missing.includes('insurance'), 'سواق جديد من غير سجل تجاري وتأمين = مرفوض قبل أول نقلة');
  ok(/السجل التجاري/.test(g1.message) && /التأمين/.test(g1.message), 'الرسالة بتقول السجل التجاري والتأمين بالاسم');
  M.db.prepare("INSERT INTO attachments(entity,ref_code,kind,review,expiry) VALUES('drivers','DR-384','بطاقة / سجل تجاري','معتمد','2027-01-01')").run();
  M.db.prepare("INSERT INTO attachments(entity,ref_code,kind,review,expiry) VALUES('drivers','DR-384','تأمين','معتمد','2027-01-01')").run();
  const g2 = AG.gate(row, { today: T });
  ok(g2.ok === true && !g2.missing.includes('record') && !g2.missing.includes('insurance'), 'لما السجل والتأمين مرفوعين ومعتمدين = بيعدي');
  M.db.prepare("UPDATE attachments SET review='' WHERE kind='تأمين'").run();
  const g3 = AG.gate(row, { today: T });
  ok(g3.ok === false && g3.missing.includes('insurance'), 'تأمين مرفوع ومستني اعتماد = مرفوض');
  M.db.prepare("UPDATE attachments SET review='معتمد', expiry='2026-01-01' WHERE kind='تأمين'").run();
  const g4 = AG.gate(row, { today: T });
  ok(g4.ok === false && /منتهي/.test(g4.message), 'تأمين منتهي = مرفوض برسالة منتهي');
  M.db.prepare("UPDATE attachments SET expiry='2027-01-01' WHERE kind='تأمين'").run();
  M.db.prepare("INSERT INTO operations(code,driver,status) VALUES('OP-X','DR-384','تم التسليم')").run();
  const g5 = AG.gate(row, { today: T });
  ok(g5.ok === true, 'سواق خلّص نقلة قبل كده = القاعدة الجديدة ما بتقفلوش (ما نكسرش شغل قايم)');
}


// ===== 2026-12-22 (أمر main): الثغرتين اللي كانت البوابة بتفتح فيهم =====
console.log('— الحراس اللي بيفشلوا مقفولين —');
{
  const fake = AG.faceCheck({ code: 'DR-900', face_ref_doc: 'DOC-BY-HAND', face_ref_approved: 'admin — 2026-12-21' }, null, false);
  ok(fake.ok === false && /مستودع المستندات/.test(String(fake.why)), 'الزوج المكتوب بالإيد من غير مستند = مرفوض برسالة واضحة');
  const real = AG.faceCheck({ code: 'DR-900', face_ref_doc: 'DOC-1', face_ref_approved: 'admin — 2026-12-21' }, null, false);
  ok(real.ok === true, 'نفس الزوج لما بيحل لمستند حقيقي = مقبول');

  freshDb(); makeTables();
  addDriver({ code: 'DR-FAILOPEN', name: 'سواق بلا مستندات', license_exp: plus(200), national_id: NID_OK, face_ref_doc: 'DOC-1', face_ref_approved: 'admin' });
  mem.exec('DROP TABLE operations');
  const r = AG.check('DR-FAILOPEN', { today: T });
  ok(r.missing.includes('record') && r.missing.includes('insurance'), 'قراءة النقلات فشلت = السجل التجاري والتأمين مطلوبين (مش متخطيين)');
}

console.log((fail ? 'FAILED' : 'PASSED') + ' — ' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);