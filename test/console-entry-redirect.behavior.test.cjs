'use strict';
// قياس سلوكي: هل الكونسول القديم (public/app.js · شاشات مثل #/invites · #/dashboard) لسه بيتفتح لحساب ستاف؟
// الطريقة: حساب أدمن معلّم مالك حقيقي (owner_accounts) + متصفح حقيقي + /#/invites، ونشوف هو بيوصل لإيه.
// ليه ده مهم: كل بنود «عمود مفتوح» اللي شاشتها في الكونسول القديم، لو الكونسول مش بيتفتح يبقى لازم تتقاس في Flutter.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('consoleredir', { username: 'melhadidi' });
  // نعلّمه مالك من الجدول اللي backupx بيقرا منه
  try { s.D.db.prepare("INSERT INTO owner_accounts(username) VALUES('melhadidi')").run(); } catch (e) { console.log('  (owner_accounts: ' + String(e.message).slice(0, 60) + ')'); }

  const { browser, page } = await H.open(s, '/#/invites', { settle: 8000 });
  const meta = await H.api(page, '/api/meta');
  ok(meta.status === 200, '/api/meta 200 للجلسة', 'status=' + meta.status);
  const m = (meta.json && meta.json.meta) || meta.json || {};
  ok(!!(m.user && m.user.is_owner), 'الحساب مالك (is_owner)', JSON.stringify(m.user && m.user.is_owner));
  console.log('  (app=' + JSON.stringify(m.app) + ' role=' + (m.user && m.user.role) + ')');

  const url = page.url();
  const isFlutter = /\/app\/staff|\/staff\//.test(url);
  ok(isFlutter, 'الدخول على #/invites بيحوّل لتطبيق الستاف (Flutter)', url.replace(s.base, ''));
  const flutterView = await page.evaluate(() => !!document.querySelector('flutter-view, flt-glass-pane, flt-scene-host'));
  ok(flutterView, 'التطبيق اللي فتح فعلاً Flutter (مش كونسول HTML)', String(flutterView));
  const nav = await page.evaluate(() => !!document.querySelector('nav.side'));
  ok(!nav, 'مفيش قايمة كونسول قديم (nav.side) في الصفحة اللي وصلنالها', String(nav));

  await H.shot(page, '/downloads/console-entry-redirect.png');
  await browser.close(); await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' console-entry — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
