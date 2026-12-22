'use strict';
// test/boot-schema-restore.test.js — ٢٢ ديسمبر ٢٠٢٦
// المرجع: أمر main (221762140 — التيستات على قاعدة نضيفة) + جرد جاهزية الاسترجاع.
// اللي بيثبته: على قاعدة فاضية، بعد الإقلاع، كل الجداول اللي الكود بيستخدمها موجودة —
// ومفيش قارئ (journal/compute) بيرجع صفر صامت عشان جدول ناقص.
const path = require('node:path');
const H = require('./_ujops');
const { D } = H.boot('bootschema');
const h = H.harness();
require('../server');
const BS = require('../bootschema');

const has = (t) => { try { return !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t); } catch (e) { return false; } };
const r = BS.ensure(D.db);
h.ok(r.failed.length === 0, 'كل الـ' + r.tables + ' DDL اتنفّذت من غير فشل', r.failed.join(' | '));

const TABLES = BS.DDL.map((q) => (/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(\w+)/i.exec(q) || [])[1]).filter(Boolean);
const missing = TABLES.filter((t) => !has(t));
h.ok(BS.DDL.length === 44 && missing.length === 0, 'كل الجداول الـ٤٤ موجودة بعد الإقلاع على قاعدة فاضية', 'ناقص: ' + missing.join(' · '));

// القارئين من بره موديولهم: لازم ميعملوش no such table ولا يرجعوا صفر صامت بسبب جدول ناقص
let jErr = null;
try { const J = require('../journal'); if (typeof J.trial === 'function') J.trial('2026-12'); } catch (e) { jErr = e && e.message; }
h.ok(!jErr || !/no such table/i.test(jErr), 'journal على قاعدة فاضية: مفيش no such table', jErr);

let cErr = null;
try { const C = require('../compute'); if (typeof C.computeAll === 'function') C.computeAll(); } catch (e) { cErr = e && e.message; }
h.ok(!cErr || !/no such table/i.test(cErr), 'compute على قاعدة فاضية: مفيش no such table', cErr);

// الترتيب: credit_notes قبل القارئين — الجدول موجود حتى لو حد قراه الأول
h.ok(has('credit_notes') && has('debt_plans'), 'جداول journal/compute موجودة قبل أي شاشة');

h.done();
