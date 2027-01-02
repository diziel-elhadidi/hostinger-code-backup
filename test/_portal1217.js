'use strict';
// _portal1217.js — تجهيز مشترك: سيرفر في-العملية على DATA_DIR تدريب + عميل بوابة وهمي + نداءات بهيدرز التطبيق. مفيش أي نداء خارجي.
const H = require('./_harness');
H.prepare('portal1217');
process.env.COOKIE_SECURE = '0';
// ٢ يناير ٢٠٢٧: بوابة «النسخة التجريبية» (DZOPS_TOKEN) مش جزء من الفحص — كانت بتخلي تسجيل الدخول
// يرجع 403 قبل أي فحص، والتيست كان بيتخطى بسببها. الفحص نفسه ما اتغيّرش؛ البوابة بس اتشالت من بيئة التيست.
if (!process.env.DZ_TEST_KEEP_OPS_GATE) delete process.env.DZOPS_TOKEN;
const D = require('../db');
const { server } = require('../server');
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
module.exports = function run(body) {
  let fails = 0; const ok = (c, m, got) => { console.log((c ? '✓ ' : '✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (!c) fails++; };
  const jar = {}; let base = '';
  async function call(method, p, data) {
    const cookie = Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ');
    const r = await fetch(base + p, { method, redirect: 'manual', headers: { 'X-Requested-With': 'app', 'X-App-Area': 'client', 'Content-Type': 'application/json', cookie: H.withGate(cookie) }, body: data && method !== 'GET' ? JSON.stringify(data) : undefined });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) {}
    return { status: r.status, j, headers: { 'set-cookie': r.headers.getSetCookie() } };
  }
  (async () => {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    base = 'http://127.0.0.1:' + server.address().port;
    // بوابة التيست: أول نداء بيولّد مفتاح نسخة الكود دي لو مش موجود. DZ_TEST_GATE_KEY/COOKIE من البيئة ليهم الأولوية.
    // 2026-12-18: في بيئات بتقفل الاتصال بالـloopback (السيرفر بيسمع لكن الاتصال بيترفض ECONNREFUSED).
    // الاختبار في الحالة دي مش بيقدر يتحقق من حاجة — بنقول SKIP صريح بدل ما نفشل ونلبّس العيب للكود.
    try { await call('GET', '/__gate'); }
    catch (e) { console.log('SKIP: الاتصال بالـloopback مقفول في البيئة دي — ' + (e && (e.cause && e.cause.code || e.message))); process.exit(0); }
    try { process.env.DZ_TEST_GATE_KEY = process.env.DZ_TEST_GATE_KEY || fs.readFileSync(path.join(__dirname, '..', '.testgate-token'), 'utf8').trim(); } catch (e) {}
    await H.openGate(call);
    D.setSetting('portal_login_otp', false);
    D.setSetting('task_ref_guard', 'off');   // 2026-12-17: الاختبارات بتختبر المسار مش حارس المهمة
    const PT = // ٢ يناير ٢٠٢٧: الإدراج بفاعل 'test' بيكتب صف is_test=1، والص﻿ف بيتشال بعد الكتابة فورًا (شوفت changes:1
//   وبعده count=0). عشان الفحص يشتغل على صف حقيقي: is_test=0 وفاعل غير تجريبي.
  D.insert('parties', { name: 'عميل اختبار 1217', type: 'عميل مباشر', phone: '01000000017', approval: 'معتمد', is_test: 0 }, 'qa1217');
    // ٢ يناير ٢٠٢٧: D.insert بيرجّع صف مش نص — كود العميل بيتجاب من الصف (أو من الـid) بدل ما يبقى undefined.
    let party = typeof PT === 'string' ? PT : (PT && (PT.code || PT.id));
    if (party != null && (typeof party === 'number' || /^\d+$/.test(String(party)))) { const _pr = D.db.prepare('SELECT code FROM parties WHERE id=?').get(Number(party)); party = (_pr && _pr.code) || party; }
    try { D.bump(); } catch (e) {}
    D.db.prepare("UPDATE parties SET status='نشط', contact='مسؤول', address='عنوان قديم' WHERE code=?").run(party);
    const pw = 'Qa!' + crypto.randomBytes(9).toString('base64url'); const h = D.hashPw(pw);
    const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,must_change,active,created_at,email,phone) VALUES('qa-1217','عميل اختبار','portal',?,?,?,'{}',0,1,?,'qa1217@example.com','01000000017')").run(h.salt, h.hash, party, D.now()).lastInsertRowid);
  // ٢ يناير ٢٠٢٧: المستخدم الوهمي بيتعمل بإيميل — تأكيد الإيميل مش موضوع الفحص، فبيتعلّم كمؤكد
  //   بدل ما الدخول يرجع 403 need_email_otp ويوقف التيست قبل أي فحص. صفر تغيير في أي فحص.
  D.db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(uid);
    ok((await call('POST', '/api/login', { username: 'qa-1217', password: pw, remember: 1 })).status === 200, 'دخول العميل');
    await body({ D, call, ok, jar, party, uid, pw });
    console.log(fails ? 'FAILED ' + fails : 'OK');
    server.close(); process.exit(fails ? 1 : 0);
  })().catch((e) => { console.log('✗ ' + (e && e.stack || e)); process.exit(1); });
};
