'use strict';
// UI-251 — إثبات سلوكي على الكود الحقيقي (public/tenders.js داخل DOM حقيقي بـjsdom، مش مسح نص).
// العيب: نافذة المناقصات كانت .tn-ov مستقلة، والضغط برّه النافذة كان بيقفل الفورم ويضيّع اللي اتكتب،
// وحذف البند كان بـconfirm() المتصفح، والاعتماد/الرفض من غير تأكيد.
// الفحص: نحمّل الملف الحقيقي، نفتح كارت مناقصة، ونضغط على الخلفية:
//   - لازم يسأل askConfirm قبل ما يقفل (مش يقفل على طول)
//   - لو المستخدم قال «لأ» النافذة تفضل مفتوحة واللي مكتوب فيها موجود
//   - لو قال «أيوه» تقفل
const fs = require('node:fs'), path = require('node:path');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ UI-251: ' + l); } else { fail++; console.log('✗ UI-251: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const tick = (n) => new Promise((r) => setTimeout(r, n || 15));

const TENDER = {
  code: 'TN-T251', title: 'مناقصة فحص', status: 'مسودة', ref_no: 'R-1', issuer: 'جهة', channel: 'مباشر',
  price_total: 100, cost_total: 80, margin_value: 20, deadline: '2026-12-31', review_state: '—',
  items: [{ id: 1, desc: 'بند أول', qty: 1, price: 100 }], docs: [], events: [], offers: [],
};

(async () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'tenders.js'), 'utf8');
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'outside-only', url: 'https://test.local/' });
  const w = dom.window;
  const asked = [];
  w.__answer = false;
  w.askConfirm = (msg) => { asked.push(String(msg)); return Promise.resolve(w.__answer); };
  w.S = { meta: { lists: {} } };
  w.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(JSON.stringify(TENDER))) });
  w.eval(src);

  ok(typeof w.tnOpen === 'function', 'الملف الحقيقي عرّف tnOpen على window');
  await w.tnOpen('TN-T251');
  await tick(30);
  const ov = w.document.querySelector('.tn-ov');
  ok(!!ov, 'كارت المناقصة فتح نافذة .tn-ov');
  const input = w.document.querySelector('.tn-ov input[type=text]');
  if (input) input.value = 'كلام اتكتب ومش عايزينه يضيع';

  asked.length = 0; w.__answer = false;
  ov.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await tick(30);
  ok(asked.length === 1, 'الضغط برّه النافذة سأل askConfirm قبل أي إغلاق', asked);
  ok(asked[0] && asked[0].indexOf('هيضيع') > -1, 'السؤال بيقول إن اللي اتكتب هيضيع', asked[0]);
  ok(!!w.document.querySelector('.tn-ov'), 'لما المستخدم قال «لأ» النافذة فضلت مفتوحة');
  const input2 = w.document.querySelector('.tn-ov input[type=text]');
  ok(input2 && input2.value === 'كلام اتكتب ومش عايزينه يضيع', 'اللي اتكتب فضل موجود', input2 && input2.value);

  w.__answer = true;
  w.document.querySelector('.tn-ov').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  await tick(30);
  ok(!w.document.querySelector('.tn-ov'), 'لما المستخدم قال «أيوه» النافذة اتقفلت');

  console.log('UI-251: ' + pass + ' ناجح · ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ UI-251: انهار — ' + (e && e.message)); process.exit(1); });
