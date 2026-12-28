'use strict';
// BOL-FIXED-LIABILITY-BOX — قرار محمد: البوليصة تطبع نص مسؤولية واحد من الإعدادات،
// مش صندوق ثابت مدفون في الكود. البند محتاج بناء: الصندوق لسه في bol.js.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x ? ' :: ' + String(x).slice(0, 180) : '')); } };
let src = '';
try { src = fs.readFileSync(path.join(ROOT, 'bol.js'), 'utf8'); } catch (e) { }
t('BOL-FIXED-LIABILITY-BOX · ملف البوليصة موجود', !!src, 'bol.js مش موجود');
const FIXED = 'قبل التوقيع — حدود مسؤولية ديزل';
const hits = src.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => l.includes(FIXED));
t('BOL-FIXED-LIABILITY-BOX · الصندوق الثابت اتشال من الكود', hits.length === 0, hits.length ? 'سطر ' + hits[0][0] + ': ' + hits[0][1].trim().slice(0, 120) : '');
const fromSettings = /getSettings\(\)[^\n]*(liability|مسؤولية)/.test(src) || /liability_text|bol_liability/.test(src);
t('BOL-FIXED-LIABILITY-BOX · نص المسؤولية بيتقرا من الإعدادات', fromSettings, 'مفيش أي قراءة لنص المسؤولية من الإعدادات');
const oneText = (src.match(/حدود مسؤولية ديزل/g) || []).length;
t('BOL-FIXED-LIABILITY-BOX · نص مسؤولية واحد مش نسختين', oneText <= 1, 'النص متكرر ' + oneText + ' مرة');
console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
