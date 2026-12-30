'use strict';
// test/29-stage3-no-500-and-docgate-zero.test.js — ٣٠ ديسمبر ٢٠٢٦
// (١) docs_gate_min_trucks=0 لازم يعدّي — الشرط كان `> 0` فالصفر كان بيترمي والبوابة تفضل ٧٠.
// (٢) المرحلة ٣ من المكتب كانت بترمي ٥٠٠ (PREV[3] مش موجود → has(code, undefined)).
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0; const fails = [];
const ok = (n, c, extra) => { if (c) pass++; else fails.push(n + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); };

// ---------- (١) بوابة المستندات: ٠ يعني ٠ ----------
const stub = (mod, exp) => { const p = require.resolve(path.join(ROOT, mod)); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; };
const mk = (settings) => { stub('db', { db: null, D: () => ({ getSettings: () => settings, setSetting: () => {} }), getSettings: () => settings, setSetting: () => {} }); delete require.cache[require.resolve(path.join(ROOT, 'docscore'))]; return require(path.join(ROOT, 'docscore')); };
let d0 = mk({ docs_gate_min_trucks: '0', docs_gate_min_drivers: '0' });
let g0 = d0.cfg().gates;
ok('الحد ٠ للعربيات بيتنفّذ (مش بيترمي)', g0.trucks.min === 0, g0.trucks);
ok('الحد ٠ للسواقين بيتنفّذ', g0.drivers.min === 0, g0.drivers);
let d1 = mk({ docs_gate_min_trucks: '70', docs_gate_min_drivers: '60' });
ok('الحد ٧٠ لسه شغال', d1.cfg().gates.trucks.min === 70);
let d2 = mk({});
ok('مفتاح غايب = الافتراضي ٧٠', d2.cfg().gates.trucks.min === 70);
ok('قيمة غير رقمية = الافتراضي', mk({ docs_gate_min_trucks: 'abc' }).cfg().gates.trucks.min === 70);

// ---------- (٢) المرحلة ٣: سابقة معرّفة + حارس ضد undefined ----------
const SRC = fs.readFileSync(path.join(ROOT, 'stages.js'), 'utf8');
ok('PREV فيه ٣ → ٢', /const PREV = \{ 3: 2,/.test(SRC));
ok('فحص السابقة محروس بـ PREV[st] &&', /st > 2 && PREV\[st\] && !has\(o\.code, PREV\[st\]\)/.test(SRC));
const prevM = SRC.match(/const PREV = \{([^}]*)\}/);
const prev = {}; if (prevM) prevM[1].split(',').forEach((kv) => { const m = kv.match(/(\d+)\s*:\s*(\d+)/); if (m) prev[+m[1]] = +m[2]; });
const offM = SRC.match(/const OFFICE_STAGES = \[([^\]]*)\]/);
const off = offM ? offM[1].split(',').map((x) => +x.trim()).filter((x) => x > 0) : [];
const missing = off.filter((st) => st > 2 && !prev[st]);
ok('كل مرحلة مكتب > ٢ لها سابقة معرّفة (مفيش undefined في has)', missing.length === 0, missing);
ok('٣ و١٤ لسه قابلين للتسجيل من المكتب', off.includes(3) && off.includes(14));

console.log('29-stage3-docgate-zero: ' + pass + ' passed, ' + fails.length + ' failed');
if (fails.length) { fails.forEach((f) => console.log('x ' + f)); process.exit(1); }
