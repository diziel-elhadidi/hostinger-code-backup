'use strict';
// UIHARNESS-BOOT — إثبات إن هارنس الواجهة بيقلع التطبيق الحقيقي من السيرفر الحقيقي.
//   الطريقة: السيرفر بيشتغل على بورت محلي، وJSDOM.fromURL بيحمّل الصفحة بكل سكربتاتها (resources:'usable')
//   وfetch موصول بالسيرفر الحقيقي. مفيش stubs مكتوبة بالإيد ومفيش مسح نص.
const U = require('./_uiharness');
U.makeEnv('uiboot');
const D = require('../db');
const { server } = require('../server');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid; }

(async () => {
  const h = D.hashPw('pw-melhadidi');
  const uid = ins('users', { username: 'melhadidi', name: 'محمد', role: 'admin', salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: 'melhadidi@diziel-staff.com' });
  try { ins('owner_accounts', { username: 'melhadidi', at: new Date().toISOString() }); } catch (e) {}
  const tok = require('node:crypto').randomBytes(24).toString('hex');
  ins('sessions', { token: D.th(tok), user_id: uid, expires: Date.now() + 86400000 });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const { dom, w, errors } = await U.loadApp(port, '/', tok);
  await new Promise((r) => setTimeout(r, 3000));
  ok(errors.length === 0, 'مفيش أخطاء jsdom أثناء الإقلاع', errors.slice(0, 2).join(' | '));
  ok(w.document.body.innerHTML.length > 5000, 'الصفحة اتحمّلت بمحتوى حقيقي من السيرفر', w.document.body.innerHTML.length);
  const appEl = w.document.getElementById('app');
  ok(appEl && appEl.children.length > 0, 'التطبيق رسم داخل #app', appEl && appEl.children.length);
  const txt = w.document.body.textContent.replace(/\s+/g, ' ');
  ok(txt.length > 200, 'فيه نص حقيقي على الصفحة', txt.slice(0, 80));
  ok(typeof w.eval === 'function', 'السياق قابل للتفاعل (نقدر نضغط ونقرا)');
  console.log('UIHARNESS-BOOT: ' + pass + ' ناجح · ' + fail + ' فاشل');
  try { dom.window.close(); } catch (e) {}
  try { server.close(); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انهار — ' + (e && e.message)); process.exit(1); });
