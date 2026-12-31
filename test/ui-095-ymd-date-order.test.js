'use strict';
// test/ui-095-ymd-date-order.test.js — UI-095
// العيب: _ymd في public/app.js بتبني التاريخ YYYY-DD-MM (اليوم مكان الشهر)، فالفترة اللي بتتبعت للسيرفر
// (from/to) بتطلع غلط في أي يوم <= 12، والشاشة بتطلب فترة غير اللي الموظف شايفها.
// الإصلاح: الترتيب YYYY-MM-DD.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const start = SRC.indexOf('const _t = new Date(), _f = new Date(Date.now() - 365 * 86400000)');
const ymdAt = SRC.indexOf('_ymd = (x) =>', start);
const end = SRC.indexOf(';', ymdAt);
ok(start > 0 && ymdAt > start && end > ymdAt, 'the _ymd helper block is present in public/app.js');
let ymd = null;
if (start > 0 && ymdAt > start && end > ymdAt) {
  const block = SRC.slice(start, end);
  try { ymd = new Function(block + '; return _ymd;')(); } catch (e) { ok(false, 'the _ymd helper block parses', e.message); }
}

if (ymd) {
  ok(ymd(new Date(2026, 11, 25)) === '2026-12-25', '25 Dec 2026 -> 2026-12-25', ymd(new Date(2026, 11, 25)));
  ok(ymd(new Date(2026, 0, 5)) === '2026-01-05', '5 Jan 2026 -> 2026-01-05', ymd(new Date(2026, 0, 5)));
  ok(ymd(new Date(2026, 2, 3)) === '2026-03-03', '3 Mar 2026 -> 2026-03-03', ymd(new Date(2026, 2, 3)));
  ok(ymd(new Date(2026, 8, 30)) === '2026-09-30', '30 Sep 2026 -> 2026-09-30', ymd(new Date(2026, 8, 30)));
  const s = ymd(new Date(2026, 10, 7));
  ok(/^\d{4}-\d{2}-\d{2}$/.test(s) && Number(s.slice(5, 7)) <= 12 && Number(s.slice(5, 7)) === 11, 'month field carries the month, not the day', s);
}

console.log('\nui-095-ymd-date-order: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
