'use strict';
// UI-098 — وحدات النسب: كسر في التخزين، نسبة في العرض، تحويل صريح في الإدخال (pct.js الحقيقي).
const DIR = require('./_drill').mk('p03ui098-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03ui098');
const P = require('../pct');

H.ok(P.pctText(0.14) === '14٪', 'UI-098: العرض من الكسر لنسبة (0.14 → 14٪)', P.pctText(0.14));
H.ok(P.parsePctInput('14').ok === true && P.parsePctInput('14').value === 0.14, 'UI-098: إدخال «14» = 0.14 في التخزين', JSON.stringify(P.parsePctInput('14')));
const p014 = P.parsePctInput('0.14');
H.ok(p014.ok === true && p014.value === 0.0014 && /0\.0014/.test(String(p014.note)), 'UI-098: إدخال «0.14» بيتفسر نسبة ويتعرض اللي هيتخزن (مفيش تغيير صامت)', JSON.stringify(p014));
H.ok(P.parsePctInput('140').ok === false, 'UI-098: «140» مرفوض — مفيش قبول صامت', JSON.stringify(P.parsePctInput('140')));
H.ok(P.pctText(0.035, 1) === '3.5٪', 'UI-098: العرض بمنزلة عشرية (0.035 → 3.5٪)', P.pctText(0.035, 1));

H.done();
