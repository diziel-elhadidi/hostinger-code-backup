'use strict';
// patch: خط عربي + نص العلامة بحروف متاحة في الخط
const fs = require('fs');

// docmark.py: الخط
let py = fs.readFileSync('docmark.py', 'utf8');
const OLD_F = "FONT = '/usr/share/fonts/google-droid-sans-fonts/DroidSansFallbackFull.ttf'";
const NEW_F = "FONT = '/home/u203575446/domains/test.diziel.app/nodejs/fonts/NotoNaskhArabic-Regular.ttf'";
if (py.split(OLD_F).length !== 2) { console.error('STOP: FONT غير موجود مرة واحدة'); process.exit(3); }
fs.writeFileSync('docmark.py', py.replace(OLD_F, NEW_F));
console.log('OK: خط Noto Naskh');

// docacl.js: نص العلامة (لا • ولا - ولا #: الخط ليس فيها)
let s = fs.readFileSync('docacl.js', 'utf8');
const OLD_T = "  const cairo = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ');";
const NEW_T = "  const iso = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ');\n  const cairo = iso.slice(0, 10).replace(/-/g, '.') + ' الساعة ' + iso.slice(11, 16);";
if (s.split(OLD_T).length !== 2) { console.error('STOP: cairo غير موجود مرة واحدة'); process.exit(3); }
s = s.replace(OLD_T, NEW_T);
const OLD_T2 = "  const text = (who.name || who.username) + ' • ' + (ROLE_AR[who.role] || who.role) + ' • ' + cairo + ' (القاهرة) • طلب #' + requestId;";
const NEW_T2 = "  const text = (who.name || who.username) + '، ' + (ROLE_AR[who.role] || who.role) + '، ' + cairo + ' القاهرة، طلب رقم ' + requestId;";
if (s.split(OLD_T2).length !== 2) { console.error('STOP: text غير موجود مرة واحدة'); process.exit(3); }
fs.writeFileSync('docacl.js', s.replace(OLD_T2, NEW_T2));
console.log('OK: نص العلامة');
