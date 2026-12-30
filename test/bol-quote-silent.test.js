'use strict';
// ============================================================================
// test/bol-quote-silent.test.js — BOL-QUOTE-SILENT
//   العيب: bol.js buildSnapshot() كان بيدمج عرض السعر في `try { … } catch (e) {}` فاضي —
//   لو قراءة العرض فشلت، البوليصة كانت تتطبع باسم شاحن/مسار/صنف/سعر ناقص في السكوت.
//   الحل: الفشل بيتسجل (procsafe) وبيظهر على المستند في snapshot.missing.
//   node test/bol-quote-silent.test.js
// ============================================================================
const D0 = require('./_drill').mk('bolquote');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };
const LABEL = /تعذّرت قراءة العرض/;

(async () => {
  try {
    const { DatabaseSync } = require('node:sqlite');
    const path = require('node:path');
    const db = new DatabaseSync(path.join(D0, 'app.db'));
    // ١) عرض السعر مش موجود كجدول ⇒ القراءة تفشل (بنحمّل الموديول الأول لأنه بيعمل جداوله)
    const BOL = require('../bol');
    db.exec('DROP TABLE IF EXISTS offers');
    const trip = { code: 'OP-BOL-1', offer: 'OF-BOL-1', truck: 'TR-1', driver: 'DR-1' };
    const s1 = BOL.buildSnapshot(trip);
    const miss1 = (s1 && s1.missing) || [];
    ok('١) فشل قراءة العرض بيظهر في missing', miss1.some((m) => LABEL.test(String(m))), JSON.stringify(miss1.slice(0, 4)));
    ok('١) snapshot رجع فعلًا', !!s1 && typeof s1 === 'object', String(s1).slice(0, 80));

    // ٢) الحالة السليمة: الجدول موجود والسطر موجود ⇒ مفيش العلامة
    db.exec('CREATE TABLE offers (code TEXT PRIMARY KEY, client TEXT, from_place TEXT, to_place TEXT, cargo TEXT, distance_km REAL)');
    db.prepare('INSERT INTO offers (code, client, from_place, to_place, cargo) VALUES (?,?,?,?,?)').run('OF-BOL-1', 'CL-1', 'القاهرة', 'الإسكندرية', 'بضائع عامة');
    const s2 = BOL.buildSnapshot(trip);
    const miss2 = (s2 && s2.missing) || [];
    ok('٢) عرض موجود = مفيش علامة فشل', !miss2.some((m) => LABEL.test(String(m))), JSON.stringify(miss2.filter((m) => LABEL.test(String(m)))));

    // ٣) قايمة الناقص لسه بتشتغل لباقي الحقول (مفيش انحدار)
    ok('٣) باقي الناقص لسه بيتسجل', miss2.length > 0, JSON.stringify(miss2.slice(0, 3)));

    console.log('bol-quote-silent: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
