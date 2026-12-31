'use strict';
// test/def-058-csp-inline.test.js — DEF-058 (مسار العيوب، ٣١ ديسمبر ٢٠٢٦)
// هيدر CSP على / فيه script-src 'self' (من غير unsafe-inline)، والصفحة كان فيها ٤ <script> inline
// + هاندلر onerror inline، فالمتصفح كان بيرفضهم كلهم ⇒ الثيم ولغة الصفحة وتنضيف الـSW وسكربت
// الـfallback بتاع app.js مكانوش بيشتغلوا خالص.
// الاختبار بيشغّل السيرفر الحقيقي ويقرا اللي بيتبعت فعليًا (مش grep على الملفات):
//   ١) مفيش <script> من غير src ومفيش on*= في HTML اللي بيتخدم
//   ٢) كل ملف خارجي بديل بيترجع 200 و content-type جافاسكريبت
//   ٣) الهيدر لسه script-src 'self' (يعني الإصلاح مش بفتح unsafe-inline)
const path = require('path'), { spawn } = require('child_process');
const DIR = require('./_drill').mk('d58-');
const PORT = String(3500 + (process.pid % 90));
const BASE = 'http://127.0.0.1:' + PORT;
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { DATA_DIR: DIR, PORT, ADMIN_PASSWORD: 'D58!pass1234', FEATURE_2FA: '0', DIZIEL_BREAKGLASS: '1' }), stdio: ['ignore', 'pipe', 'pipe'] });
let out = ''; srv.stdout.on('data', d => { out += d; }); srv.stderr.on('data', d => { out += d; });
const stop = () => { try { srv.kill('SIGKILL'); } catch (e) { } };
process.on('exit', stop);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  let ready = false;
  for (let i = 0; i < 90; i++) { try { const r = await fetch(BASE + '/'); if (r.status) { ready = true; break; } } catch (e) { } await sleep(1000); }
  ok(ready, '١) السيرفر الحقيقي قام', out.slice(-400));
  if (!ready) { stop(); process.exit(1); }
  const r = await fetch(BASE + '/');
  const html = await r.text();
  ok(r.status === 200, '٢) / = 200');
  // JSON-LD (type="application/ld+json") بلوكات بيانات مش كود — الـCSP ما بيمنعها ومش بتتنفذ.
  const inline = (html.match(/<script(?![^>]*\bsrc=)[^>]*>/gi) || [])
    .filter(t => !/type\s*=\s*"(application\/ld\+json|application\/json|text\/template)"/i.test(t));
  ok(inline.length === 0, '٣) مفيش <script> كود من غير src في الصفحة المخدومة', inline.slice(0, 3).join(' | '));
  const handlers = (html.match(/\son[a-z]+\s*=\s*"/gi) || []).filter(h => !/^on(click)?$/i.test(h));
  ok(handlers.length === 0, '٤) مفيش هاندلر inline (onerror/onclick/...)', handlers.slice(0, 3).join(' | '));
  const csp = r.headers.get('content-security-policy') || '';
  ok(/script-src 'self'/.test(csp) && !/unsafe-inline/.test(csp.split(';').filter(s => /script-src/.test(s)).join(';')), '٥) CSP لسه script-src \'self\' من غير unsafe-inline', csp.slice(0, 120));
  for (const f of ['/lang-init.js', '/sw-boot.js', '/appjs-fallback.js', '/theme-init.js']) {
    const fr = await fetch(BASE + f);
    const ct = String(fr.headers.get('content-type') || '');
    ok(fr.status === 200 && /javascript/.test(ct), '٦) ' + f + ' بيتخدم 200 كجافاسكريبت', fr.status + ' ' + ct);
  }
  // ٧) الثيم واللغة بقوا في ملفات خارجية وبيتحمّلوا قبل أي حاجة بترسم
  ok(/<script src="\/theme-init\.js/.test(html), '٧) theme-init.js متحمّل من الـhead');
  ok(/<script src="\/lang-init\.js/.test(html), '٨) lang-init.js متحمّل');
  stop();
  if (fail) { console.log('FAIL ' + fail); process.exit(1); }
  console.log('PASS 8/8');
  process.exit(0);
})();
