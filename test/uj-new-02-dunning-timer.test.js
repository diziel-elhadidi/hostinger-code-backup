'use strict';
// ============================================================================
// test/uj-new-02-dunning-timer.test.js — UJ-NEW-02
//   تذكير السداد الآلي المتدرّج (dunning): جوب بيولّد التذكيرات المستحقة من نفسه،
//   مرة كل ٢٠ ساعة على الأقل، ووقت آخر تشغيل متسجل — مش بيتكرر مع إعادة التشغيل.
//   الدليل: على release 5cb92cf480 مفيش payremindtick أصلاً ومفيش حاجة بتنادي التوليد آليًا.
//   node test/uj-new-02-dunning-timer.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs'); const path = require('node:path');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE settings(k TEXT PRIMARY KEY, v TEXT)');
const D = { db, setSetting: (k, v) => { db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)); } };

let T;
try { T = require(process.env.PAYREMINDTICK_JS || '../payremindtick'); } catch (e) { console.log('✗ تحميل payremindtick فشل: ' + e.message); process.exit(1); }
ok(typeof T.tick === 'function' && typeof T.start === 'function', '٠) payremindtick موجود (على الكود القديم مش موجود)');
if (typeof T.tick !== 'function') { console.log('\nFAILED: ' + fails); process.exit(1); }

let calls = 0, throwNow = false;
const payremind = { generate: () => { calls++; if (throwNow) throw new Error('قاعدة مشغولة'); return { date: '2026-12-22', created_count: 3, created: [1, 2, 3], stopped: [9], skipped_count: 1 }; } };

// ١) أول تشغيل: بيولّد فعلًا وبيسجل الوقت
const t0 = Date.parse('2026-12-22T05:00:00.000Z');
{ const r = T.tick({ db: D, now: t0, payremind });
  ok(r.ran === true && calls === 1, '١) أول تشغيل ولّد التذكيرات', JSON.stringify(r));
  ok(r.created === 3, '١) رجّع عدد التذكيرات المتولدة', String(r.created));
  ok(T.lastRun(D) === t0, '١) وقت آخر تشغيل اتسجل في الإعدادات'); }

// ٢) تشغيل تاني بعد ساعة: مايعملش حاجة
{ const r = T.tick({ db: D, now: t0 + 3600 * 1000, payremind });
  ok(r.ran === false && calls === 1, '٢) مابيتكررش خلال ٢٠ ساعة', JSON.stringify(r)); }

// ٣) بعد ٢١ ساعة: بيولّد تاني
{ const r = T.tick({ db: D, now: t0 + 21 * 3600 * 1000, payremind });
  ok(r.ran === true && calls === 2, '٣) بيعمل دورة جديدة بعد ٢٠ ساعة', JSON.stringify(r)); }

// ٤) لو التوليد وقع، الجوب مايوقعش
{ throwNow = true;
  const r = T.tick({ db: D, now: t0 + 45 * 3600 * 1000, payremind });
  ok(r.ran === true && /قاعدة مشغولة/.test(String(r.error)), '٤) خطأ التوليد بيترجع كنص مش استثناء', JSON.stringify(r));
  throwNow = false; }

// ٥) start() بيحط تايمر (مرة عند الإقلاع + فحص كل نص ساعة) ومابيسيبش العملية معلقة
{ const o = T.start({ db: D, now: t0 + 90 * 3600 * 1000, payremind, log: () => {}, delay_ms: 5, interval_ms: 1000000 });
  ok(o && typeof o.stop === 'function', '٥) start بيرجع إيقاف');
  o.stop(); }

// ٦) السيرفر بينادي الجوب فعلاً في التشغيل
{ const src = fs.readFileSync(process.env.SERVER_JS || path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/require\('\.\/payremindtick'\)\.start\(/.test(src), '٦) server.js بيشغّل جوب التذكير الآلي');
  ok(/pay-reminders/.test(src), '٦) راوت التذكيرات لسه متوصل'); }

console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
