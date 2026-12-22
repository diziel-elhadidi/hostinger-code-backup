'use strict';
// test/wb-06-no-tel.test.js — WB-06 (الجزء اللي في الداشبورد)
// القاعدة: مفيش مكالمة تليفون خالص في ديزل — الوسيلة محادثة الرحلة.
// اللي اتحوّل: شاشة SOS · شاشة شحنة العميل · صفحة النقلة في التشغيل.
// اللي اتساب بقصد: حجوزات الويب (مفيش نقلة = مفيش محادثة) · telHref (رقم الشركة المعلن).
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ---------- ١) زرار المحادثة نفسه ----------
const iC = SRC.indexOf('function chatBtn(');
ok(iC > 0, 'دالة chatBtn موجودة');
const lineC = SRC.slice(iC, SRC.indexOf('\n', iC));
const chatBtn = new Function('h', lineC + '\nreturn chatBtn;')((tag, attrs, ...kids) => ({ tag, attrs, kids }));
const a = chatBtn('OP-123/أ');
ok(a.attrs.href === '/chat.html?op=OP-123%2F%D8%A3', 'بيفتح محادثة النقلة بمسار /chat.html?op=<الكود> مشفّر', a.attrs.href);
ok(String(a.kids.join('')).includes('محادثة الرحلة'), 'نصه «محادثة الرحلة»', a.kids);

// ---------- ٢) المواضع التلاتة بقت محادثة ----------
const around = (needle, span) => { const i = SRC.indexOf(needle); return i < 0 ? '' : SRC.slice(i, i + span); };
ok(/chatBtn\(d\.op\)/.test(SRC), 'SOS: زرار محادثة الرحلة بدل الاتصال');
ok(/chatBtn\(d\.code\)/.test(SRC), 'صفحة النقلة في التشغيل: محادثة الرحلة بدل الاتصال');
const ship = around('s.driver_phone ? h(\'div\', {}, h(\'span\', {}, \'تليفون السائق\')', 200);
ok(ship.includes("h('span', { dir: 'ltr' }, s.driver_phone)"), 'شحنة العميل: الرقم بقى نص مش رابط اتصال', ship.slice(0, 120));

// ---------- ٣) كل tel: لازم يكون في قايمة استثناءات **بسبب مكتوب** ----------
// القاعدة: مفيش مكالمة. أي استثناء جديد لازم يتكتب هنا بسبب، مش يتزحلق على عدد.
const TEL_ALLOW = [
  { why: 'حجوزات الويب: الحجز مش نقلة، مفيش op تفتح عليه محادثة — زرار ميت أسوأ من tel حقيقي (قرار محمد ٢٢ ديسمبر)', match: /web_bookings/ },
  { why: 'رقم الشركة المعلن على صفحة عامة للزوار — مش مكالمة سائق ولا عميل', match: /const telHref = / },
];
const telLines = SRC.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /['"]tel:['"]/.test(l));
const unexcused = telLines.filter(([, l]) => !TEL_ALLOW.some((a) => a.match.test(l)));
ok(unexcused.length === 0, 'كل tel: في app.js له سبب استثناء مكتوب', unexcused.map(([n, l]) => n + ': ' + l.trim().slice(0, 90)));
const stale = TEL_ALLOW.filter((a) => !telLines.some(([, l]) => a.match.test(l)));
ok(stale.length === 0, 'مفيش استثناء في القايمة بقى مش مستعمل (يتشال)', stale.map((a) => a.why.slice(0, 40)));

// ---------- ٤) الرقم نفسه لسه بيظهر للموظف ----------
ok(/السائق ' \+ d\.driver_phone/.test(SRC), 'رقم السائق لسه ظاهر في شاشة SOS كنص');
ok(/تليفون السائق/.test(SRC), 'عنوان «تليفون السائق» لسه موجود في شحنة العميل');

// ---------- ٥) مفيش واتساب للسواق (النص الحرفي للبند: «الوسيلة الوحيدة محادثة الرحلة») ----------
const waLines = SRC.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /waButton\(|waLink\(|wa\.me|whatsapp/i.test(l));
// ناقص: أول وسيط لـwaButton/waLink هو رقم السواق (مش أي سطر فيه كلمة driver — زي واتساب الشركة على شاشة السواق)
const driverWa = waLines.filter(([, l]) => /wa(Button|Link)\(\s*(t\.driver_phone|d\.driver\.phone|s\.driver_phone|d\.driver_phone)/.test(l));
ok(driverWa.length === 0, 'مفيش أي زرار واتساب على رقم السواق', driverWa.map(([n, l]) => n + ': ' + l.trim().slice(0, 80)));
ok(!/function driverWa\(/.test(SRC), 'دالة driverWa (واتساب السواق) اتشالت من الكود');
ok(!/واتساب السائق/.test(SRC), 'مفيش نص «واتساب السائق» في الواجهة');
// الواتساب الباقي لازم يكون لأطراف تانية (مورد/عميل/شركة) — مش للسواق
ok(waLines.length > 0, 'الواتساب لسه موجود لأطراف تانية (مش اتشال بالجملة)', waLines.length);

console.log('\nwb-06-no-tel: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
