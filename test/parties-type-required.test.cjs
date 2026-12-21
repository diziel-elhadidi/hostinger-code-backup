'use strict';
// 2026-12-19 (أمر محمد): نوع الطرف إجباري على مستوى القاعدة — رسالة عربية مفهومة، مش كود قاعدة بيانات.
const { DatabaseSync } = require('node:sqlite');
const PT = require('../partytype');
let n = 0, bad = 0;
const t = (ok, m, x) => { n++; if (ok) console.log('  ✓ ' + m); else { bad++; console.log('✗ ' + m + (x ? ' — ' + JSON.stringify(x) : '')); } };
const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, type TEXT)");
t(PT.install(db) === 2, 'البوابة اتركبت (إنشاء + تعديل)');
t(PT.installed(db) === 2, 'عدد الـtriggers = 2');
let e1 = null; try { db.prepare("INSERT INTO parties(code,name,type) VALUES('P1','طرف','')").run(); } catch (e) { e1 = e.message; }
t(!!e1 && /نوع الطرف مطلوب/.test(e1), 'إدخال من غير نوع بيترفض برسالة عربية', e1);
let e2 = null; try { db.prepare("INSERT INTO parties(code,name) VALUES('P2','طرف')").run(); } catch (e) { e2 = e.message; }
t(!!e2 && /نوع الطرف مطلوب/.test(e2), 'إدخال بـNULL بيترفض', e2);
let okIns = null; try { db.prepare("INSERT INTO parties(code,name,type) VALUES('P3','طرف','عميل مباشر')").run(); okIns = 'ok'; } catch (e) { okIns = e.message; }
t(okIns === 'ok', 'إدخال بنوع صح بيعدي', okIns);
let e3 = null; try { db.prepare("UPDATE parties SET type='' WHERE code='P3'").run(); } catch (e) { e3 = e.message; }
t(!!e3 && /نوع الطرف مطلوب/.test(e3), 'تعديل النوع لفراغ بيترفض', e3);
t(db.prepare("SELECT type FROM parties WHERE code='P3'").get().type === 'عميل مباشر', 'القيمة ما اتغيّرتش بعد الرفض');
console.log(bad ? '\nFAILED ' + bad + '/' + n : '\nOK ' + n + '/' + n);
process.exit(bad ? 1 : 0);
