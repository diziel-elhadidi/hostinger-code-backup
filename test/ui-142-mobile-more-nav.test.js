'use strict';
// UI-142: على الموبايل كل أقسام تطبيق العميل لازم يكون لها طريق — تاب «المزيد».
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const navStart = app.indexOf('function portalNav()');
const nav = app.slice(navStart, navStart + 3000);
const shell = app.slice(app.indexOf("isClient\n      ? h('nav'"));

console.log('UI-142 — كل الأقسام لها طريق على الموبايل');
t(/items\.push\(\['room', 'غرفتي'/.test(nav), '«غرفتي» في أقسام تطبيق العميل');
t(/items\.push\(\['deficit', 'العجز والشكاوي'/.test(nav), '«العجز والشكاوي» في الأقسام');
t(/items\.push\(\['plans', 'خطط النقل'/.test(nav), '«خطط النقل» في الأقسام');
t(/items\.push\(\['contracts', 'عقودي'/.test(nav), '«عقودي» في الأقسام');
t(/items\.push\(\['places', 'الأماكن والعناوين'/.test(nav), '«الأماكن» في الأقسام');
t(/const more = h\('button'/.test(shell) && /المزيد/.test(shell), 'فيه زرار «المزيد» في تاب بار الموبايل');
t(/items\.filter\(\(x\) => !shown\.has\(x\[0\]\)\)/.test(shell), '«المزيد» بيجمع كل الأقسام اللي مش في الأربعة');
t(/acctItem/.test(shell.slice(0, 1200)), 'كشف الحساب كمان بيظهر في «المزيد»');
t(/first4\.map\(link\), more/.test(shell), 'الأربعة الأساسيين لسه زي ما هم (مفيش ميزة اتشالت)');
t(/href: '#\/' \+ k/.test(shell), 'كل عنصر في «المزيد» بينقّل للشاشة بتاعته');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
