'use strict';
// ============================================================================
// ٢٥ ديسمبر ٢٠٢٦ — مراجعة كلود على 44d2f024 · بند-١ (تريجر نوع الطرف)
// المشكلة: تريجر التعديل كان بيرفض أي تعديل على طرف نوعه فاضي، حتى لو التعديل
//   مش لامس النوع (docverify.js:153 · keyaccounts.js:317 بيكتبوا الصف كله).
// المطلوب: يمنع بس لما نوع كان مكتوب وبيتفرّغ — ومفيش منع على صف نوعه فاضي أصلًا.
// فاشل على 44d2f024 · ناجح على الإصلاح.
//   node test/party-type-update-not-blocked.test.cjs
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const PT = require('../partytype');
let n = 0, bad = 0;
const t = (ok, m, x) => { n++; if (ok) console.log('  ✓ ' + m); else { bad++; console.log('✗ ' + m + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, type TEXT)');
db.prepare("INSERT INTO parties(code,name,type) VALUES('LEGACY1','طرف قديم بلا نوع','')").run();
db.prepare("INSERT INTO parties(code,name,type) VALUES('LEGACY2','طرف قديم NULL',NULL)").run();
db.prepare("INSERT INTO parties(code,name,type) VALUES('OK1','طرف بنوع','عميل مباشر')").run();
t(PT.install(db) === 2, 'البوابة اتركبت (إنشاء + تعديل)');

let e1 = null;
try { db.prepare("UPDATE parties SET name='اسم متعدل', type=type WHERE code='LEGACY1'").run(); } catch (e) { e1 = e.message; }
t(e1 === null, '١) تعديل صف نوعه فاضي (من غير ما النوع يتلمس) بيعدي', e1);
t(db.prepare("SELECT name FROM parties WHERE code='LEGACY1'").get().name === 'اسم متعدل', '١ب) والقيمة اتكتبت فعلًا');

let e2 = null;
try { db.prepare("UPDATE parties SET name='اسم متعدل ٢', type=NULL WHERE code='LEGACY2'").run(); } catch (e) { e2 = e.message; }
t(e2 === null, '٢) نفس الحالة لما الـUPDATE بيمرر type=NULL والقديم NULL — بيعدي', e2);

let e3 = null;
try { db.prepare("UPDATE parties SET type='' WHERE code='OK1'").run(); } catch (e) { e3 = e.message; }
t(!!e3 && /نوع الطرف مطلوب/.test(e3), '٣) تفريغ نوع كان مكتوب بيترفض برسالة عربية', e3);
t(db.prepare("SELECT type FROM parties WHERE code='OK1'").get().type === 'عميل مباشر', '٣ب) والقيمة ما اتغيّرتش بعد الرفض');

let e4 = null;
try { db.prepare("UPDATE parties SET type=NULL WHERE code='OK1'").run(); } catch (e) { e4 = e.message; }
t(!!e4 && /نوع الطرف مطلوب/.test(e4), '٤) وNULL كمان بيترفض لو كان فيه نوع', e4);

let e5 = null;
try { db.prepare("UPDATE parties SET type='مورد' WHERE code='OK1'").run(); } catch (e) { e5 = e.message; }
t(e5 === null && db.prepare("SELECT type FROM parties WHERE code='OK1'").get().type === 'مورد', '٥) تغيير النوع من نوع لنوع بيعدي', e5);

let e6 = null;
try { db.prepare("INSERT INTO parties(code,name,type) VALUES('NEW1','طرف جديد','')").run(); } catch (e) { e6 = e.message; }
t(!!e6 && /نوع الطرف مطلوب/.test(e6), '٦) الإنشاء من غير نوع لسه ممنوع (متراجعش)', e6);

const src = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
const upd = (src.split('\n').find((l) => l.indexOf('parties_type_required_upd') > -1) || '');
t(/OLD\.type/.test(upd), '٧) db.js: تريجر التعديل بيشترط إن القديم كان فيه نوع', upd.slice(0, 160));
t(/DROP TRIGGER IF EXISTS parties_type_required_upd/.test(upd), '٨) db.js: بيمسح القديم قبل الإنشاء (وإلا القواعد الشغالة تفضل على السلوك القديم)');

console.log(bad ? '\nFAILED ' + bad + '/' + n : '\nOK ' + n + '/' + n);
process.exit(bad ? 1 : 0);
