'use strict';
// test/uj-auth-03-reset-link-30min.test.js — UJ-AUTH-03 (٢٥ ديسمبر ٢٠٢٦)
// البند: «لينك استرجاع ٣٠ دقيقة + /reset.html».
// العقد: لينك الإيميل صالح ٣٠ دقيقة بالظبط، استخدام واحد، وصفحة /reset.html موجودة وبتقرا التوكن.
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_ujops');
const { D } = H.boot('auth03');
const t = H.harness();

// -------- stub البريد: نمسك نص الرسالة عشان نطلّع منه اللينك --------
const mp = require.resolve('../mail');
const sent = [];
require.cache[mp] = {
  id: mp, filename: mp, loaded: true, exports: {
    EMAIL_RE: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    render: (s, lines) => ({ text: lines.join('\n'), html: lines.join('<br>') }),
    send: async (msgs) => { sent.push(msgs[0]); return { sent: true }; },
  },
};
const PWR = require('../pwreset');
const mkUser = (un, em) => D.db.prepare("INSERT INTO users(username,name,role,active,email,salt,hash) VALUES(?,?,?,1,?,?,?)").run(un, un, 'operations', em, 's', 'h');
const tokOf = (m) => (String(m.text).match(/t=([a-f0-9]{48})/) || [])[1];
const PW = 'Dz!2026#Strong9';

(async () => {
  console.log('== المصدر: مدة اللينك ٣٠ دقيقة ==');
  const src = H.read('pwreset.js');
  const m = src.match(/LINK_TTL\s*=\s*([0-9]+)\s*\*\s*60\s*\*\s*1000/);
  t.ok('LINK_TTL = 30 * 60 * 1000', !!m && Number(m[1]) === 30, m && m[1]);
  t.ok('الرسالة بتقول ٣٠ دقيقة', /صالح 30 دقيقة/.test(src));
  t.ok('التوكن بيتحفظ بصلاحية lexp', /lexp\s*=\s*now \+ LINK_TTL|now \+ LINK_TTL/.test(src));

  console.log('== لينك صالح قبل الـ٣٠ دقيقة: بيعدي ==');
  mkUser('qa03a', 'qa03a@example.com');
  const r1 = await PWR.request('qa03a');
  t.ok('الطلب بيرجّع الرد العام', !!r1 && !!r1.msg);
  const link1 = tokOf(sent[sent.length - 1]);
  t.ok('الإيميل فيه توكن لينك ٤٨ حرف', !!link1);
  const row1 = D.db.prepare('SELECT lexp FROM pw_reset WHERE ltoken=?').get(require('crypto').createHash('sha256').update(link1).digest('hex'));
  const mins = row1 ? Math.round((row1.lexp - Date.now()) / 60000) : -1;
  t.ok('الصلاحية المسجلة ٣٠ دقيقة (٢٩–٣٠)', mins >= 29 && mins <= 30, mins);
  const c1 = await PWR.confirm(link1, PW, PW);
  t.ok('اللينك بيغيّر كلمة السر', !!c1 && c1.ok === true, c1);
  const c1b = await PWR.confirm(link1, PW, PW);
  t.ok('نفس اللينك مايشتغلش تاني (استخدام واحد)', !!c1b && !!c1b.error, c1b);

  console.log('== لينك بعد الـ٣٠ دقيقة: مرفوض ==');
  mkUser('qa03b', 'qa03b@example.com');
  await PWR.request('qa03b');
  const link2 = tokOf(sent[sent.length - 1]);
  t.ok('توكن تاني اتولّد', !!link2 && link2 !== link1);
  D.db.prepare('UPDATE pw_reset SET lexp=? WHERE ltoken=?').run(Date.now() - 1000, require('crypto').createHash('sha256').update(link2).digest('hex'));
  const c2 = await PWR.confirm(link2, PW, PW);
  t.ok('لينك منتهي بيرجّع خطأ', !!c2 && !!c2.error, c2);

  console.log('== لينك صالح ٢٩ دقيقة لسه بيعدي (الحد مش أصغر من المطلوب) ==');
  mkUser('qa03c', 'qa03c@example.com');
  await PWR.request('qa03c');
  const link3 = tokOf(sent[sent.length - 1]);
  D.db.prepare('UPDATE pw_reset SET lexp=? WHERE ltoken=?').run(Date.now() + 29 * 60 * 1000, require('crypto').createHash('sha256').update(link3).digest('hex'));
  const c3 = await PWR.confirm(link3, PW, PW);
  t.ok('٢٩ دقيقة لسه صالح', !!c3 && c3.ok === true, c3);

  console.log('== /reset.html موجود وبيقرا التوكن ==');
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'reset.html'), 'utf8');
  t.ok('صفحة reset.html موجودة', html.length > 200);
  t.ok('بتقرا التوكن من الرابط (t)', /[?&]t=|searchParams|get\(['"]t['"]\)/.test(html));
  t.ok('بتبعت على pwreset/confirm', /pwreset\/confirm/.test(html));

  t.done();
})();
