'use strict';
// ============================================================================
// test/p484-cargo-one-source.test.js — بند ٤٨٤: مصدر واحد لأنواع البضاعة
//   قبل: cargo.js (٢١) · meta.js (١٣) · i18n.js (١٤) — المطابق بينهم ٢
//   بعد: cargotypes.js هو المصدر، والتلاتة بيقروا منه
//   node test/p484-cargo-one-source.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const CT = require('../cargotypes');

// ---------- ١) سلامة المصدر ----------
ok(Array.isArray(CT.CANON) && CT.CANON.length >= 21, 'المصدر فيه ٢١ نوع أساسي على الأقل', 'العدد: ' + CT.CANON.length);
const ars = CT.CANON.map(x => x[1]), codes = CT.CANON.map(x => x[0]);
ok(new Set(ars).size === ars.length, 'مفيش اسم عربي مكرر', 'المكرر: ' + ars.filter((a, i) => ars.indexOf(a) !== i).join(' · '));
ok(new Set(codes).size === codes.length, 'مفيش كود مكرر', 'المكرر: ' + codes.filter((a, i) => codes.indexOf(a) !== i).join(' · '));
ok(CT.CANON.every(x => x[1] && x[2] && Array.isArray(x[3]) && x[3].length > 0), 'كل نوع له اسم عربي وإنجليزي ومقطورات مقبولة');
ok(CT.CANON.every(x => /^[A-Z_]+$/.test(x[0])), 'كل كود بحروف إنجليزي كبيرة');

// ---------- ٢) الأنواع القديمة ما اختفتش ----------
const OLD_META = ['بضائع عامة', 'حديد ومعادن', 'أسمنت ومواد بناء', 'أجولة ورمل وزلط', 'أغذية ومشروبات', 'أدوية ومستلزمات طبية', 'أسمدة ومحاصيل', 'أجهزة ومعدات', 'موبيليا وأخشاب', 'ورق وكرتون', 'بلاستيك وخامات', 'حاويات', 'بطاطس'];
const OLD_I18N = ['بضائع عامة', 'حديد ومعادن', 'أسمنت ومواد بناء', 'أجولة ورمل وزلط', 'أغذية ومشروبات', 'أدوية ومستلزمات طبية', 'أسمدة ومحاصيل', 'أجهزة ومعدات', 'موبيليا وأخشاب', 'ورق وكرتون', 'بلاستيك وخامات', 'حاويات', 'بطاطس', 'أخرى'];
const missingMeta = OLD_META.filter(x => !CT.byAr(x));
const missingI18n = OLD_I18N.filter(x => !CT.byAr(x));
ok(missingMeta.length === 0, 'كل أنواع meta.js القديمة موجودة في المصدر', 'ناقص: ' + missingMeta.join(' · '));
// «أخرى» في i18n القديمة مش نوع بضاعة بمعنى الشحن — مسجلة هنا للمراجعة بس
ok(missingI18n.filter(x => x !== 'أخرى').length === 0, 'كل أنواع i18n القديمة موجودة في المصدر', 'ناقص: ' + missingI18n.join(' · '));
if (missingI18n.includes('أخرى')) console.log('  (ملاحظة: «أخرى» مش نوع بضاعة — مش مضمّنة، وقرار محمد لو عايزها)');

// ---------- ٣) التلات ملفات بتقرا من المصدر ----------
const cargo = fs.readFileSync(path.join(ROOT, 'cargo.js'), 'utf8');
ok(/SEED_CARGO\s*=\s*require\('\.\/cargotypes'\)\.seedRows\(\)/.test(cargo), 'cargo.js بياخد القايمة من cargotypes');
ok(!/const SEED_CARGO = \[\s*\n\s*\['/.test(cargo), 'cargo.js مفيهوش قايمة مكتوبة بخط اليد');

const meta = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
ok(/cargo_types:\s*require\('\.\/cargotypes'\)\.arList\(\)/.test(meta), 'meta.js بياخد القايمة من cargotypes');
ok(!/cargo_types:\s*\['بضائع عامة'/.test(meta), 'meta.js مفيهوش قايمة مكتوبة بخط اليد');

const i18n = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
ok(/cargo_types:\s*require\('\.\/cargotypes'\)\.i18nMap\(\)/.test(i18n), 'i18n.js بياخد القايمة من cargotypes');
ok(!/'حديد ومعادن':\s*\['STEEL_METALS'/.test(i18n), 'i18n.js مفيهوش قايمة مكتوبة بخط اليد');

// ---------- ٤) الشكل اللي بيطلع للتطبيقات ----------
const list = CT.arList(), map = CT.i18nMap(), rows = CT.seedRows();
ok(list.length === CT.CANON.length, 'arList بنفس عدد الأنواع');
ok(Object.keys(map).length === CT.CANON.length, 'i18nMap فيه كل الأنواع');
ok(rows.length === CT.CANON.length && rows.every(r => r.length === 4), 'seedRows بيرجع صفوف [كود, عربي, إنجليزي, مقطورات]');
ok(list.every(ar => Array.isArray(map[ar]) && map[ar][0] && map[ar][1]), 'كل نوع في الخريطة له كود وإنجليزي');
ok(CT.byCode('HAZMAT').ar === 'مواد خطرة', 'byCode بيرجع النوع الصح');
ok(CT.enOf('بضائع عامة') === 'General cargo', 'enOf بيرجع الترجمة');

// ---------- ٥) الترجمة في الويب ----------
const win = {};
const src = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
new Function('window', src)(win);
const EN = win.I18N_EN || {};
const noEn = list.filter(ar => !EN[ar]);
ok(noEn.length === 0, 'كل أنواع البضاعة ليها ترجمة إنجليزية في public/i18n-en.js', 'ناقص: ' + noEn.slice(0, 6).join(' · '));

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
