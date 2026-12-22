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

// ---------- ٣) مفيش tel: تاني غير المستثنى بقصد ----------
const lines = SRC.split('\n');
const telLines = lines.map((l, i) => [i + 1, l]).filter(([, l]) => /['"]tel:['"]/.test(l));
const allowed = telLines.filter(([, l]) => /web_bookings/.test(l) || /const telHref = /.test(l));
ok(telLines.length === allowed.length, 'مفيش tel: غير حجوزات الويب ورقم الشركة المعلن', telLines.map(([n]) => n));
ok(allowed.length === 2, 'الاستثناءات اتنين بالظبط (حجوزات ويب · telHref)', allowed.map(([n]) => n));

// ---------- ٤) الرقم نفسه لسه بيظهر للموظف ----------
ok(/السائق ' \+ d\.driver_phone/.test(SRC), 'رقم السائق لسه ظاهر في شاشة SOS كنص');
ok(/تليفون السائق/.test(SRC), 'عنوان «تليفون السائق» لسه موجود في شحنة العميل');

console.log('\nwb-06-no-tel: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
