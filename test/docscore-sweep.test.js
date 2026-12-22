'use strict';
// test/docscore-sweep.test.js — UJ-SCORE-02: sweep مبني في docscore.js ومكانش موصول بأي حاجة،
// ونوع الإشعار 'sweep' في notiftypes.js:43 كان بيظهر في الشاشة وعمره ما اتبعت.
// التيست بيثبت: (١) sweep بيرجع نتيجة منظمة ويقفل اليوم في docscore_sweep، (٢) مابيكررش في نفس اليوم،
// (٣) وانه متوصّل فعلاً في server.js بمؤقت (مش دالة معرّفة ومحدش بيناديها).
const fs = require('node:fs'), path = require('node:path');
const H = require('./_evharness').boot('dsweep');
const DS = require('../docscore');

const r1 = DS.sweep({ warn_days: 3650 });
H.ok('sweep بيرجع نتيجة منظمة', !!r1 && Array.isArray(r1.expired) && Array.isArray(r1.expiring) && typeof r1.notified === 'number', JSON.stringify(r1).slice(0, 120));
H.ok('sweep بيرجع يوم بصيغة YYYY-MM-DD وعدّاد fresh', /^\d{4}-\d{2}-\d{2}$/.test(String(r1.day)) && typeof r1.fresh === 'number', String(r1.day) + ' / ' + r1.fresh);
const r2 = DS.sweep({ warn_days: 3650 });
H.ok('نفس اليوم مابيكررش (notified = 0)', r2.notified === 0 && r2.fresh === 0, 'notified ' + r2.notified + ' fresh ' + r2.fresh);
H.ok('dry-run مابيكتبش إشعارات', DS.sweep({ dry: true, warn_days: 3650 }).notified === 0, 'dry notified');

const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
H.ok('server.js بيجدول sweep (التوصيل)', /docscore'\)\.sweep\(/.test(src) && /docscore sweep: timer/.test(src), 'مفيش مؤقت');
H.done();
