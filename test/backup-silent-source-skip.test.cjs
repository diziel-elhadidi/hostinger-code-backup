'use strict';
// test/backup-silent-source-skip.test.cjs — BACKUP-SILENT-SOURCE-SKIP (٢٥ ديسمبر ٢٠٢٦).
// العيب: بناء الأرشيف كان بيضيف المصادر (files / apps) بـ`if (fs.existsSync(...))` — المصدر المفقود
// بيتشال من الأرشيف في صمت، والأرشيف بيطلع «ناجح» بعدد ملفات صفر، ومحدش يعرف إن النسخة ناقصة.
// الإصلاح: بيان مصادر (sourceManifest) بيتكتب جوه الأرشيف (sources.json) وفي latest.json وفي التدقيق.
const H = require('./_ujops');
const { D, DIR } = H.boot('bkpskip');
const t = H.harness();
const fs = require('node:fs');
const path = require('node:path');
const BA = require('../backuparchive');

t.ok(typeof BA.sourceManifest === 'function', 'بيان المصادر موجود (sourceManifest) ومصدَّر', typeof BA.sourceManifest);

const have = path.join(DIR, 'exists-dir'); fs.mkdirSync(have, { recursive: true });
const missing = path.join(DIR, 'no-such-dir');
let m = [];
try { m = BA.sourceManifest([{ key: 'files', path: missing }, { key: 'apps', path: have }]); } catch (e) { m = []; }
t.ok(Array.isArray(m) && m.length === 2, 'البيان بيرجّع صف لكل مصدر', JSON.stringify(m));
const f = m.find((x) => x.key === 'files') || {};
const a = m.find((x) => x.key === 'apps') || {};
t.ok(f.included === false && !!f.reason, 'المصدر المفقود بيتسجل متخطي بسبب مكتوب', JSON.stringify(f));
t.ok(a.included === true && a.reason === null, 'المصدر الموجود بيتسجل داخل', JSON.stringify(a));

const src = H.read('backuparchive.js');
t.ok(/sources\.json/.test(src), 'البيان بيتكتب جوه الأرشيف كملف sources.json', 'مفيش');
t.ok(/sources_skipped:\s*sources\.filter/.test(src), 'البيان بيتسجل في latest.json (sources_skipped)', 'مفيش');
t.ok(/audit\(true, name, \{[^}]*sources_skipped/.test(src), 'التخطي بيتسجل في التدقيق', 'مفيش');
t.ok(!/if \(fs\.existsSync\(filesDir\)\) args\.push/.test(src), 'مفيش إضافة للمصادر بشرط صامت في بناء الـtar', 'لسه موجود');
t.done();
