'use strict';
// test/uj-notif-typed.test.js — UJ-NOTIF-TYPED (قسم ١ العميل)
//   الحارس: كل نداء إشعار لازم يبقى معاه نوعه (type). السجل بيطابق notify.js نفسه (file:line).
//   الإصلاح (٢٥ ديسمبر ٢٠٢٦): `audit().ok` كان مابيشوفش `untyped` — كان بيرجّع «سليم» وهو شايف
//   ٢٢ مُرسِل بلا نوع. دلوقتي `untyped` جزء من الحكم، والسجل بيعلن نوع كل مُرسِل من الكود.
//   مُرسِل مالوش نوع واضح مش بنخترع له نوع — بيفضل في `untyped` والحارس يقول ناقص.
//   node test/uj-notif-typed.test.js
const fs = require('node:fs'); const path = require('node:path');
const NT = require('../notiftypes');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const a = NT.audit();
ok(!!a && typeof a === 'object', 'UJ-NOTIF-TYPED: سجل أنواع الإشعارات موجود', JSON.stringify(a).slice(0, 100));
ok(a.total > 0 && a.typed > 0, 'UJ-NOTIF-TYPED: السجل فيه مُرسِلين وأنواع', JSON.stringify({ t: a.total, ty: a.typed }));
ok(Array.isArray(a.missing) && a.missing.length === 0, 'UJ-NOTIF-TYPED: كل مُرسِل موجود فعلًا في notify.js', JSON.stringify(a.missing));
ok(Array.isArray(a.dup) && a.dup.length === 0, 'UJ-NOTIF-TYPED: مفيش مُرسِل مكرر في السجل', JSON.stringify(a.dup));
ok(Array.isArray(a.no_cat) && a.no_cat.length === 0, 'UJ-NOTIF-TYPED: كل مُرسِل ليه تصنيف', JSON.stringify(a.no_cat));

const untyped = a.untyped || [];
ok(a.ok === (untyped.length === 0), 'UJ-NOTIF-TYPED: الحكم بيتبع عدد المُرسِلين بلا نوع (مش بيتجاهله)', JSON.stringify({ ok: a.ok, untyped: untyped.length }));
ok(a.typed + untyped.length === a.total, 'UJ-NOTIF-TYPED: كل مُرسِل إما بنوعه أو في قايمة الناقص', JSON.stringify({ typed: a.typed, untyped: untyped.length, total: a.total }));

const KNOWN_UNTYPED = ['offerTask'];
ok(JSON.stringify(untyped) === JSON.stringify(KNOWN_UNTYPED), 'UJ-NOTIF-TYPED: الناقص معروف بالاسم (مفيش نوع مخترع)', JSON.stringify(untyped));

const nt = fs.readFileSync(path.join(__dirname, '..', 'notify.js'), 'utf8');
const fromNotify = (NT.SENDERS || []).filter((x) => String(x.src || '').startsWith('notify.js:') && x.type).map((x) => x.type);
const invented = [...new Set(fromNotify)].filter((t) => nt.indexOf("type: '" + t + "'") < 0);
ok(invented.length === 0, 'UJ-NOTIF-TYPED: كل نوع في السجل موجود حرفيًا في notify.js', JSON.stringify(invented));

const noSrc = (NT.SENDERS || []).filter((s) => !/\.js:\d+/.test(String(s.src || '')));
ok(noSrc.length === 0, 'UJ-NOTIF-TYPED: كل مُرسِل معاه مكانه في الكود (file:line)', JSON.stringify(noSrc.map((s) => s.s)));

const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/notiftypes/.test(srv), 'UJ-NOTIF-TYPED: السجل متوصل في السيرفر', 'مش متوصل');

console.log('\nuj-notif-typed: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
