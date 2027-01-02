'use strict';
// ============================================================================
// OP-CREATE-500 — إنشاء نقلة من عرض «تم الاتفاق» كان بيفشل
// ----------------------------------------------------------------------------
// السبب: server.js:1074-1076 كان بيكتب out.price وout.price_source على operations، والعمودين
//   مش موجودين (db.js/meta.js) ⇒ D.insert بيرفض الصف كله (DINSERT-UNKNOWN-COLUMN) ⇒ ٥٠٠ لكل نقلة
//   من عرض «تم الاتفاق».
// الإصلاح (قرار main): عمود واحد `agreed_price` — نسخة السعر وقت الإنشاء (snapshot)، مش تلاتة.
//
// node test/OP-CREATE-500-AGREED-PRICE.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = path.join(__dirname, '..');
const srv = fs.readFileSync(path.join(R, 'server.js'), 'utf8');
const meta = fs.readFileSync(path.join(R, 'meta.js'), 'utf8');

console.log('\n=== ١) مفيش كتابة على أعمدة مش موجودة');
ok(!/out\.price\s*=\s*full\.price\s*=\s*Number\(of_\.price\)/.test(srv), 'server.js مابيكتبش out.price على النقلة (مسار العرض)');
ok(!/out\.price_source\s*=/.test(srv), 'server.js مابيكتبش out.price_source');
ok(/out\.agreed_price\s*=\s*full\.agreed_price/.test(srv), 'server.js بيكتب agreed_price (عمود واحد)');

console.log('\n=== ٢) العمود معرّف في المصدرين');
ok(/F\('agreed_price'/.test(meta), 'agreed_price معرّف في meta.entities.operations');
const db = fs.readFileSync(path.join(R, 'db.js'), 'utf8');
ok(/"agreed_price"\s*,\s*"REAL"/.test(db), 'agreed_price موجود في قايمة أعمدة operations في db.js');

console.log('\n=== ٣) السلوك: صف نقلة فيه agreed_price بيتكتب فعلًا');
const d = new DatabaseSync(':memory:');
d.exec('CREATE TABLE operations (code TEXT PRIMARY KEY, truck TEXT, agreed_price REAL, status TEXT)');
d.prepare('INSERT INTO operations (code,truck,agreed_price,status) VALUES (?,?,?,?)').run('OP-AP-1', 'TRK-1', 12500, 'جاري التنفيذ');
const row = d.prepare('SELECT agreed_price FROM operations WHERE code=?').get('OP-AP-1');
ok(Number(row.agreed_price) === 12500, 'السعر المتفق عليه اتخزن على النقلة (١٢٥٠٠)', row);

console.log('\n=== ٤) snapshot: تعديل العرض بعدها ما بيغيّرش النقلة');
d.exec('CREATE TABLE offers (code TEXT PRIMARY KEY, price REAL)');
d.prepare('INSERT INTO offers (code,price) VALUES (?,?)').run('OF-1', 12500);
d.prepare('UPDATE offers SET price=? WHERE code=?').run(15000, 'OF-1');
const still = d.prepare('SELECT agreed_price FROM operations WHERE code=?').get('OP-AP-1');
ok(Number(still.agreed_price) === 12500, 'سعر النقلة فضل ١٢٥٠٠ بعد ما العرض اتغيّر لـ١٥٠٠٠', still);

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
