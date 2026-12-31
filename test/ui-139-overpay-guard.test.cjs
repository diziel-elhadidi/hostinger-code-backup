'use strict';
// UI-139 — «لما المبلغ يزيد عن المتبقي الواجهة تقول هيتسجل رصيد ليك والسيرفر يرفضها».
//   الفحص سلوكي على بوابة العميل الحقيقية: عميل + مستحق حقيقي + شاشة الدفع، وبعدين نكتب مبلغ أكبر من المتبقي.
//   المطلوب: رسالة إن المبلغ أكبر من المتبقي، وزرار التأكيد مقفول (مش وعد برصيد).
const H = require('./_browserharness.js');
const crypto = require('node:crypto');
let pass = 0, bad = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n + (x ? '  [' + x + ']' : '')); } else { bad++; console.log('  FAIL ' + n + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('ui139'); const D = s.D, db = D.db, now = new Date().toISOString();
  const cols = (t) => new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map(r => r.name));
  const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return db.prepare('INSERT INTO "' + t + '" (' + k.map(x => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map(x => o[x])).lastInsertRowid; };
  const h = D.hashPw('pw-ui139');
  const uid = ins('users', { username: 'cl1', name: 'عميل', role: require('../portal').ROLE, salt: h.salt, hash: h.hash, active: 1, must_change: 0, party: 'CL-1' });
  const tok = crypto.randomBytes(24).toString('hex');
  ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 });
  ins('parties', { code: 'CL-1', name: 'عميل فحص', type: 'عميل مباشر', status: 'نشط', created_at: now, updated_at: now });
  ins('offers', { code: 'OF-1', client: 'CL-1', party: 'CL-1', status: 'مقبول', created_at: now, updated_at: now });
  ins('operations', { code: 'OP-1', offer: 'OF-1', party: 'CL-1', status: 'منفذة', created_at: now, updated_at: now });
  ins('bols', { bol_no: 'BOL-1', status: 'valid', op_code: 'OP-1', seal_no: 'S1', verify_code: 'V1', issued_by: 'admin', issued_at: now, snapshot: JSON.stringify({ money: { client_prevat: 10000 } }), created_at: now });
  D.setSetting('client_pay_enabled', 1);   // بيانات/إعدادات دريل فقط — مش برود

  const { browser, page } = await H.open(s, '/client/', { settle: 4000 });
  await page.evaluate(t => { document.cookie = 'sid=' + t + ';path=/'; }, tok);
  await page.goto(s.base + '/client/', { waitUntil: 'domcontentloaded' }); await H.sleep(5000);
  await page.evaluate(() => { const a = [...document.querySelectorAll('a,button,div,span')].find(e => e.textContent.trim() === 'الدفع'); if (a) a.click(); });
  await H.sleep(3000);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button')].find(e => e.textContent.trim() === 'ادفع الآن'); if (b) b.click(); });
  await H.sleep(3500);
  await page.evaluate(() => { const b = [...document.querySelectorAll('button,a,div,span')].find(e => /إيزي كاش/.test(e.textContent) && e.textContent.trim().length < 40); if (b) b.click(); });
  await H.sleep(3500);

  const hasAmt = await page.evaluate(() => document.querySelectorAll('input.dz-amt').length);
  ok('فورم المبلغ ظهر', hasAmt === 1, 'inputs=' + hasAmt);

  if (hasAmt) {
    await page.click('input.dz-amt');
    await page.keyboard.type('20000', { delay: 40 });
    await H.sleep(1200);
    const st = await page.evaluate(() => {
      const inp = document.querySelector('input.dz-amt');
      let root = inp; while (root && root.parentElement && root.parentElement.querySelectorAll('input.dz-amt').length === 1) root = root.parentElement;
      const txt = (document.body.innerText || '').replace(/\s+/g, ' ');
      const btns = [...root.querySelectorAll('button')].map(b => ({ t: b.textContent.trim().slice(0, 24), d: !!b.disabled }));
      const go = [...document.querySelectorAll('button')].filter(b => /تأكيد|ادفع/.test(b.textContent)).pop();
      return { msg: /المبلغ أكبر من المتبقي/.test(txt), promise: /هتتسجل رصيد|رصيد ليك/.test(txt), disabled: go ? !!go.disabled : null, btns, goText: go ? go.textContent.trim().slice(0, 30) : null, snippet: (txt.match(/المبلغ أكبر من المتبقي[^.]{0,40}/) || [''])[0] };
    });
    ok('الواجهة بتقول «المبلغ أكبر من المتبقي»', st.msg, st.snippet || 'مفيش رسالة');
    ok('الواجهة ما بتوعدش برصيد', !st.promise);
    ok('زرار التأكيد مقفول عند الزيادة', st.disabled === true, 'disabled=' + st.disabled + ' btns=' + JSON.stringify(st.btns).slice(0, 80));
    await H.shot(page, '/downloads/ui-139-overpay.png');
  }
  await browser.close(); await s.close();
  console.log('\nنجح ' + pass + ' · فشل ' + bad);
  if (pass + bad === 0) { console.log('صفر فحوص = دليل غير صالح'); process.exit(1); }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.log('FAIL ' + (e && e.message)); process.exit(1); });
