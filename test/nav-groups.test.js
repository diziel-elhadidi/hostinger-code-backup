'use strict';
// بوابة: أي مفتاح في NAV.push لازم يكون مسجّل في NAV_GROUPS، وإلا الشاشة موجودة ومش ظاهرة.
// السبب: القايمة الجانبية بتترسم من NAV_GROUPS مش من NAV (عطل 2026-12-21 — ١٨ شاشة مخفية).
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const g = /const NAV_GROUPS = \[([\s\S]*?)\];/.exec(src);
if (!g) { console.error('FAIL: NAV_GROUPS مش موجود'); process.exit(1); }
const groups = new Set([...g[1].matchAll(/'([a-zA-Z0-9_-]+)'/g)].map((m) => m[1]));
const pushes = [...src.matchAll(/NAV\.push\(([\s\S]*?)\);/g)].map((m) => m[1]).join('');
const navKeys = [...pushes.matchAll(/\[(?:'([a-zA-Z0-9_-]+)'|"([a-zA-Z0-9_-]+)"),/g)].map((m) => m[1] || m[2]);
const hidden = [...new Set(navKeys)].filter((k) => !groups.has(k));
if (hidden.length) {
  console.error('FAIL: مفاتيح في NAV ومش في أي جروب (شاشات مخفية): ' + hidden.join(', '));
  process.exit(1);
}
console.log('OK — كل مفاتيح NAV مسجّلة في NAV_GROUPS (' + groups.size + ' مفتاح في ' + navKeys.length + ' سطر NAV)');
