'use strict';
// S14 (د): القيد على مستوى القاعدة — على **ملفات** قاعدة مؤقتة (مش في الذاكرة): التركيب، إعادة الفتح، integrity_check، الأدلة الأربعة، الرجوع.
// مالوش علاقة بـdb.js ولا قاعدة التيست (بيشتغل في أي مكان). النسخة الأولى كانت في الذاكرة فملحقتش خطأ «parser stack overflow» اللي بيظهر عند إعادة فتح الملف.
const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process'); const { DatabaseSync } = require('node:sqlite');
const P = require('../s14plates');
const T = { pass: 0, fail: [] }; const ok = (n, c, x) => { if (c) T.pass++; else T.fail.push(n + (x !== undefined ? ' :: ' + x : '')); };
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 's14-')); process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} });
let n = 0;
const mk = () => { const f = path.join(DIR, 't' + (++n) + '.db'); const d = new DatabaseSync(f); d.exec("CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT); CREATE TABLE trucks(id INTEGER PRIMARY KEY, code TEXT, head_plate TEXT, supplier TEXT, owner1 TEXT, owner2 TEXT, note TEXT)"); return { f, d }; };
const reopen = (x) => { x.d.close(); x.d = new DatabaseSync(x.f); return x.d; };
// نفس اللي D.insert/D.update بيعملوه: مفتاح اللوحة من JS
const hasPK = (d) => d.prepare('PRAGMA table_info(trucks)').all().some(c => c.name === 'plate_key');
const ins = (d, code, plate, sup, o1, o2) => hasPK(d) ? d.prepare('INSERT INTO trucks(code,head_plate,supplier,owner1,owner2,plate_key) VALUES(?,?,?,?,?,?)').run(code, plate, sup || null, o1 || null, o2 || null, P.keyOf(plate)) : d.prepare('INSERT INTO trucks(code,head_plate,supplier,owner1,owner2) VALUES(?,?,?,?,?)').run(code, plate, sup || null, o1 || null, o2 || null);
const upd = (d, code, patch) => { const cur = d.prepare('SELECT * FROM trucks WHERE code=?').get(code); const m = Object.assign({}, cur, patch); const sets = Object.keys(patch).concat(['plate_key']); const vals = Object.values(patch).concat([P.keyOf(m.head_plate)]); return d.prepare('UPDATE trucks SET ' + sets.map(k => k + '=?').join(',') + ' WHERE code=?').run(...vals, code); };
const thr = (f) => { try { f(); return null; } catch (e) { return e; } };
const dump = (d) => JSON.stringify(d.prepare('SELECT id,code,head_plate,supplier,owner1,owner2,note FROM trucks ORDER BY id').all());

// ١) تركيب على قاعدة فيها صفوف قديمة (٤٠٠ زي حجم التيست) — بروفة على نسخة، وصفر تعديل
let x = mk();
for (let i = 1; i <= 400; i++) x.d.prepare('INSERT INTO trucks(code,head_plate,supplier,owner1) VALUES(?,?,?,?)').run('TR-' + i, 'ن ق ل ' + (1000 + i), i % 2 ? 'S' + (i % 7) : null, 'O' + (i % 230));
const before = dump(x.d);
const rep = P.install(x.d, { file: x.f });
ok('التركيب نجح (بروفة + أصل)', rep.installed && rep.firstRun, JSON.stringify(rep));
ok('صفر تعارض في الموجود', rep.skipped && rep.skipped.length === 0, JSON.stringify(rep.skipped));
ok('الصفوف الأصلية بالحرف زي ما كانت (أعمدتها)', dump(x.d) === before);
ok('عمود plate_key على الصفوف القديمة لسه NULL (مفيش UPDATE)', x.d.prepare('SELECT COUNT(*) c FROM trucks WHERE plate_key IS NOT NULL').get().c === 0);
ok('العدّاد ثابت (400)', x.d.prepare('SELECT COUNT(*) c FROM trucks').get().c === 400);
ok('مفيش ملف بروفة متبقي', fs.readdirSync(DIR).filter(f => f.startsWith('.s14-preflight')).length === 0);
// أهم فحص: إعادة فتح الملف + integrity_check بعد إنشاء التريجرز
let d = reopen(x);
ok('إعادة الفتح + integrity_check = ok', d.prepare('PRAGMA integrity_check').get().integrity_check === 'ok');
ok('إعادة الفتح بتقرا الـschema (استعلام على sqlite_master)', d.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE name LIKE 'trg_s14%'").get().c === 3);
ok('الـintegrity بتاع الملف من اتصال جديد', P.integrity(x.f) === 'ok');
for (const r of d.prepare("SELECT name, sql FROM sqlite_master WHERE name LIKE 'trg_s14%'").all()) ok('عمق الأقواس في ' + r.name + ' ≤ ' + P.MAX_DEPTH, P.maxParenDepth(r.sql) <= P.MAX_DEPTH, P.maxParenDepth(r.sql));
ok('مفيش replace() ولا UNION في نص أي تريجر', !d.prepare("SELECT sql FROM sqlite_master WHERE name LIKE 'trg_s14%'").all().some(r => /replace\s*\(|union/i.test(r.sql)));
ok('إعادة التركيب آمنة', (() => { const r = P.install(d, { file: x.f }); return r.installed && !r.firstRun && dump(d) === before; })());

// ٢) الأدلة الأربعة
let e = thr(() => ins(d, 'TR-900', 'ن ق ل 1001', 'S1', 'O1'));
ok('(1) لوحة مكررة عند نفس المشغّل تترفض', e && P.isViolation(e), e && e.message);
ok('    والصف ماتسجّلش', d.prepare("SELECT COUNT(*) c FROM trucks WHERE code='TR-900'").get().c === 0);
e = thr(() => ins(d, 'TR-901', 'ن ق ل 1001', 'SX', 'OX'));
ok('(2) نفس اللوحة عند مشغّل تاني تعدّي', e === null, e && e.message);
ins(d, 'TR-902', 'أ ب ج 5');
e = thr(() => ins(d, 'TR-903', 'ا-ب-ج-٥'));
ok('(3) عربيتين من غير مشغّل بنفس اللوحة (بصيغة مختلفة) تترفض', e && P.isViolation(e), e && e.message);
e = thr(() => upd(d, 'TR-901', { head_plate: 'ن ق ل 1002' }));
ok('(4a) تعديل لوحة لقيمة عند مشغّل تاني تعدّي', e === null, e && e.message);
e = thr(() => upd(d, 'TR-901', { head_plate: 'ن ق ل 1003', owner1: 'O3', supplier: 'S3' }));
ok('(4b) تعديل لوحة+مشغّل لتصادم مع نفس المشغّل بيترفض', e && P.isViolation(e), e && e.message);
ok('    والصف رجع زي ما كان', d.prepare("SELECT head_plate FROM trucks WHERE code='TR-901'").get().head_plate === 'ن ق ل 1002');
// عربية قديمة (plate_key NULL): تغيير مشغّلها بيمرّ على القيد لأن D.update بيحسب المفتاح
ins(d, 'TR-910', 'ص ص ص 77', 'SA');
d.prepare("INSERT INTO trucks(code,head_plate,supplier) VALUES('OLD-1','ص ص ص 77','SB')").run();   // قديمة من غير plate_key، مشغّل تاني
e = thr(() => upd(d, 'OLD-1', { supplier: 'SA' }));
ok('(4c) تغيير مشغّل عربية قديمة لمشغّل عنده نفس اللوحة بيترفض', e && P.isViolation(e), e && e.message);
d.prepare("UPDATE trucks SET note='x' WHERE code='OLD-1'").run();
ok('تعديل عمود تاني على قديمة مبيشغّلش القيد', true);
d.prepare("DELETE FROM trucks WHERE code='TR-902'").run();
ok('حذف العربية بيحرّر لوحتها', thr(() => ins(d, 'TR-904', 'أ ب ج 5')) === null);

// ٣) تعارض قديم قبل التركيب: بيتبلّغ مش بيوقف
x = mk(); ins(x.d, 'A', 'س س س 1', 'S1'); ins(x.d, 'B', 'س س س 1', 'S1'); ins(x.d, 'C', 'س س س 2', 'S1');
const r3 = P.install(x.d, { file: x.f });
ok('تعارض قديم: التركيب بيكمّل ويبلّغ بالكود واللوحة', r3.installed && r3.skipped.length === 1 && r3.skipped[0].code === 'B', JSON.stringify(r3));
ok('تعديل عمود تاني على الصف المتعارض بيعدّي', thr(() => x.d.prepare("UPDATE trucks SET note='ok' WHERE code='B'").run()) === null);

// ٤) الرجوع بالسكربت الحقيقي على نسخة ملف + فحوصه الذاتية
x = mk(); for (let i = 1; i <= 30; i++) x.d.prepare('INSERT INTO trucks(code,head_plate,supplier) VALUES(?,?,?)').run('R' + i, 'ع ع ع ' + i, 'S1');
P.install(x.d, { file: x.f }); x.d.close();
const copy = path.join(DIR, 'copy.db'); fs.copyFileSync(x.f, copy);
const out = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'tools', 's14-rollback.js'), copy], { encoding: 'utf8' });
ok('سكربت الرجوع خرج 0 وطبع ROLLBACK OK', out.status === 0 && /ROLLBACK OK/.test(out.stdout), out.stdout + out.stderr);
const dc = new DatabaseSync(copy);
ok('بعد الرجوع: التريجرز والجدول اختفوا والقاعدة سليمة', !dc.prepare("SELECT 1 FROM sqlite_master WHERE name LIKE 'trg_s14%' OR name LIKE 'truck_plate_ops%'").get() && dc.prepare('PRAGMA integrity_check').get().integrity_check === 'ok');
ok('بعد الرجوع: التكرار بيعدّي والعدّاد ٣٠', thr(() => dc.prepare("INSERT INTO trucks(code,head_plate,supplier) VALUES('Z','ع ع ع 1','S1')").run()) === null && dc.prepare('SELECT COUNT(*) c FROM trucks').get().c === 31);
dc.close();
const orig = new DatabaseSync(x.f);
ok('الأصل (قبل الرجوع على النسخة) لسه فيه القيد', P.isViolation(thr(() => ins(orig, 'Y', 'ع ع ع 1', 'S1'))));
orig.close();

// ٥) بروفة بتفشل = مفيش تركيب على الأصل (محاكاة: ملف قراءة بس للمجلد مش بنقدر، فبنفشّلها بقاعدة من غير trucks)
x = mk(); x.d.exec('DROP TABLE trucks');
ok('من غير جدول trucks: مفيش تركيب ومفيش استثناء', P.install(x.d, { file: x.f }).installed === false);

if (T.fail.length) { console.error('FAIL', T.fail.length, '\n' + T.fail.join('\n')); process.exit(1); }
console.log('OK s14plate-db', T.pass, 'cases');
