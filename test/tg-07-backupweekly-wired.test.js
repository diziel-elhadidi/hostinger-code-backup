'use strict';
// ============================================================================
// test/tg-07-backupweekly-wired.test.js — TG-07 (تنبيه أسبوعي إن النسخة الاحتياطية شغالة)
//   العيب: ops/backupweekly.js كان مبني ومكتوب، ومفيش أي حاجة في الشجرة بتناديه —
//   يعني لو النسخ اليومي وقف، محدش في التشغيل كان هيعرف.
//   الإصلاح: تايمر في server.js بينادي maybeSend() كل ٦ ساعات + مرة بعد ٥ دقايق من البوت.
//   التيست بيثبت: (١) التوصيل موجود في server.js، (٢) النداء بيبعت مرة واحدة،
//   (٣) النداء التاني في نفس الأسبوع مايبعتش، (٤) نسخة فاشلة مايبعتش عنها «شغالة».
//   node test/tg-07-backupweekly-wired.test.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const H = require('./_evharness').boot('tg07wire');
const D = H.D;
const BW = require('../ops/backupweekly');

(async () => {
  // ١) التوصيل في server.js: نداء maybeSend جوه تايمر
  const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const wired = /require\('\.\/ops\/backupweekly'\)\.maybeSend\(\)/.test(src);
  H.ok('١) server.js بينادي ops/backupweekly.maybeSend()', wired, wired ? 'موجود' : 'مفيش نداء — الموديول لسه مش موصول');
  H.ok('١) النداء جوه setInterval (تايمر مش سطر عابر)', /setInterval\(_bw,/.test(src), /setInterval\(_bw,/.test(src) ? 'موجود' : 'مفيش تايمر');

  // ٢) النداء بيبعت مرة واحدة لما مفيش تنبيه سابق — الموديول بيقرا حالة النسخة من backup_auto
  const seed = (ok, at) => { try { D.db.prepare("INSERT OR REPLACE INTO backup_auto (id, last_ok, last_success_at, last_day, last_note) VALUES (1, ?, ?, ?, 'backup.tar.gz')").run(ok ? 1 : 0, at, String(at).slice(0, 10)); } catch (e) { console.log('seed ERR ' + (e && e.message)); } };
  seed(true, '2026-12-25T02:00:00Z');
  const sent = [];
  const send = (x) => { sent.push(x); return { sent: true, via: 'stub' }; };
  const r1 = await BW.maybeSend({ D, send, now: Date.parse('2026-12-25T10:00:00Z') });
  H.ok('٢) أول نداء بيبعت التنبيه', r1 && r1.sent === true && sent.length === 1, JSON.stringify(r1) + ' · بعت: ' + sent.length);
  H.ok('٢) التنبيه على غرفة التحكم بمفتاح النسخة الأسبوعي', !!(sent[0] && String(sent[0].key || '').indexOf('backup') >= 0), sent[0] && sent[0].key);

  // ٣) نداء تاني بعد ساعة: مايبعتش (مرة كل أسبوع)
  const r2 = await BW.maybeSend({ D, send, now: Date.parse('2026-12-25T11:00:00Z') });
  H.ok('٣) نداء تاني في نفس الأسبوع مايبعتش', r2 && r2.sent === false && sent.length === 1, JSON.stringify(r2) + ' · بعت: ' + sent.length);

  // ٤) نسخة فاشلة: مايبعتش «شغالة»
  seed(false, '2027-01-04T02:00:00Z');
  const r3 = await BW.maybeSend({ D, send, now: Date.parse('2027-01-05T10:00:00Z') });
  H.ok('٤) نسخة فاشلة مايبعتش تنبيه «شغالة»', r3 && r3.sent === false && sent.length === 1, JSON.stringify(r3) + ' · بعت: ' + sent.length);

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
