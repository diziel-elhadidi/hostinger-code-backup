'use strict';
// test/harness/gis-harness.cjs — هارنس jsdom لملف جوجل-لوجن (gis-login.js).
// التشغيل:
//   node test/harness/gis-harness.cjs <gis-login.js> <prod|test>
// prod = بيفتح https://dashboard.diziel.app/app/client/#id_token=FAKE_TOKEN_123 (محاكاة الرجوع من جوجل)
// test = بيفتح https://test.diziel.app/app/client/ (صفحة الدخول العادية — الزرار بيترسم)
// بيطبع: HOST= POST_CALLED= POST_CREDENTIAL= BUTTON_PRESENT= BUTTON_CLIENT= TEST_CLIENT_IN_DOM= BODY_TEXT=
// jsdom مش تبعية أساسية: npm i --no-save jsdom (أو JSDOM_PATH=/path/node_modules).
// هارنس jsdom لـ gis-login.js — بيحمّل الملف في دوم على هوست معيّن ويطبع سلوكه.
// الاستخدام: node gis-harness.cjs <path-to-gis-login.js> <prod|test>
const fs = require('node:fs');
function requireJsdom() {
  try { return require('jsdom'); } catch (e) {}
  try { return require((process.env.JSDOM_PATH || '/workspace/harness/node_modules') + '/jsdom'); } catch (e) {}
  console.log('NO_JSDOM'); process.exit(2);
}
const { JSDOM, VirtualConsole } = requireJsdom();

const FILE = process.argv[2];
const WHICH = process.argv[3] === 'test' ? 'test' : 'prod';
const HOST = WHICH === 'prod' ? 'dashboard.diziel.app' : 'test.diziel.app';
const SERVER_CLIENT = '46778932944-prodprodprodprodprodprodprod.apps.googleusercontent.com';
const TEST_CLIENT = '422196958857-b2s788nso89n5fmku6nf15gthrkn4eop.apps.googleusercontent.com';

const src = fs.readFileSync(FILE, 'utf8');
const vc = new VirtualConsole();
vc.on('jsdomError', () => {}); vc.on('error', () => {}); vc.on('warn', () => {});

const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  runScripts: 'outside-only',
  // برود: بنحاكي الرجوع من جوجل (#id_token=…). التيست: صفحة الدخول عادية عشان الزرار يترسم.
  url: 'https://' + HOST + '/app/client/' + (WHICH === 'prod' ? '#id_token=FAKE_TOKEN_123' : ''),
  virtualConsole: vc, pretendToBeVisual: true,
});
const w = dom.window;
const calls = [];
w.fetch = (u, o) => {
  const url = String(u), m = String((o && o.method) || 'GET').toUpperCase();
  calls.push({ url, method: m, body: (o && o.body) || null });
  const J = (o2) => Promise.resolve(Object.assign({ ok: true, status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(o2) }, o2));
  if (/\/api\/public/.test(url)) return J({ json: async () => ({ google_client_id: SERVER_CLIENT }) });
  if (/\/api\/login\/google/.test(url)) return J({ json: async () => ({ ok: true }), text: async () => '{"ok":true}' });
  if (/\/api\/me/.test(url)) return J({ ok: false, status: 401, json: async () => ({}) });
  return J({ json: async () => ({}) });
};

try { w.eval(src); } catch (e) { console.log('EVAL_ERR=' + e.message); }

setTimeout(() => {
  const post = calls.filter((c) => c.method === 'POST' && /\/api\/login\/google/.test(c.url));
  let cred = '';
  try { cred = JSON.parse(post[0].body || '{}').credential || ''; } catch (e) {}
  const anchors = Array.from(w.document.querySelectorAll('a[data-gis]'));
  const btn = anchors[0];
  const html = w.document.body.innerHTML;
  console.log('HOST=' + HOST);
  console.log('POST_CALLED=' + (post.length > 0));
  console.log('POST_CREDENTIAL=' + cred);
  console.log('BUTTON_PRESENT=' + anchors.length);
  console.log('BUTTON_CLIENT=' + (btn ? ((String(btn.href).match(/client_id=([^&]+)/) || [])[1] || '') : ''));
  console.log('TEST_CLIENT_IN_DOM=' + (html.indexOf(TEST_CLIENT) >= 0 || String(btn && btn.href).indexOf(TEST_CLIENT) >= 0));
  console.log('BODY_TEXT=' + w.document.body.textContent.replace(/\s+/g, ' ').trim().slice(0, 200));
  process.exit(0);
}, 1200);
