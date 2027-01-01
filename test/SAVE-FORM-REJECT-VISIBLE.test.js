'use strict';
// ============================================================================
// test/SAVE-FORM-REJECT-VISIBLE.test.js — ٢ يناير ٢٠٢٧
//   TRIP-NEW-SAVE-SILENT-FAIL · PLACE-FIELD-TYPED-NOT-SELECTED-SILENT
//
//   السيرفر بيرد بوضوح («مكان التحميل: الكود 1 غير موجود» · «الشاحنة: الكود … غير موجود») —
//   العيب كان في الشاشة: حقل المكان كان بيبعت نص/رقم حر بدل كود من دفتر الأماكن، ورسالة الرفض
//   كانت بتتكتب في سطر جوّه الفورم بيتحرّك مع السكرول + توست بيطير.
//
//   التيست ده بيشتغل على السيرفر الحقيقي (نفس العملية، schema كامل) وعلى الشاشة الحقيقية
//   (public/app.js في jsdom، وكل نداء fetch بيروح للسيرفر الحقيقي) ويثبت:
//     ١) السيرفر بيرفض بكود مش موجود وبيرجّع النص اللي الشاشة لازم تعرضه بالحرف.
//     ٢) حقل المكان بقى اقتراحات إجبارية من /api/places (مش نص حر).
//     ٣) نص حر مش مكان ⇒ الحفظ بيقف، مفيش أي إرسال، والرسالة بتسمّي الحقل.
//     ٤) رفض السيرفر ⇒ الرسالة ظاهرة في شريط ثابت فوق زرار الحفظ، الحقل المتهم متعلّم،
//        وكل القيم اللي المستخدم كتبها باقية.
//     ٥) المكان بيتبعت كود (PL-001) مش id رقمي.
//
//   التشغيل: node test/SAVE-FORM-REJECT-VISIBLE.test.js [public/app.js]
//   دليل الأحمر: نفس الملف على الشجرة قبل الإصلاح (git show <قبل>:public/app.js).
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }

const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const H = need('./_evharness').boot('saveform');
const { JSDOM } = need('jsdom');
const APP_SRC = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const PLACES = [
  { code: 'PL-001', name: 'العاشر من رمضان', addr_desc: 'مصنع', lat: 30.3, lng: 31.7, kind: 'تحميل' },
  { code: 'PL-002', name: 'الإسكندرية', addr_desc: 'ميناء', lat: 31.2, lng: 29.9, kind: 'تنزيل' },
];

async function screen(ck, hash) {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>',
    { url: 'https://test.diziel.app/staff/' + (hash || '#/operations/new'), runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; const posts = [];
  W.fetch = async (u, o) => {
    const url = String(u), m = ((o && o.method) || 'GET').toUpperCase(); let body = null; try { body = o && o.body ? JSON.parse(o.body) : null; } catch (e) { }
    if (m === 'POST' && /\/api\/operations$/.test(url)) posts.push(body);
    const r = await H.call(m, url.replace(/^https?:\/\/[^/]+/, ''), { cookie: ck, body: body === null ? undefined : body, headers: { 'x-requested-with': 'app', 'x-app-area': 'staff' } });
    return { ok: r.status >= 200 && r.status < 300, status: r.status, headers: { get: (k) => (r.headers && (r.headers[String(k).toLowerCase()] || r.headers[k])) || null }, json: async () => r.json || {}, text: async () => r.body };
  };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(APP_SRC, ctx, { filename: 'app.js' });
  await new Promise((r) => setTimeout(r, 2500));
  return { run: (c) => vm.runInContext(c, ctx), posts };
}

const waitFor = async (run, expr, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 4000)) { if (run(expr) === true) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

(async () => {
  const uid = H.user('sf.admin', 'admin');
  const ck = H.sess(uid);
  for (const p of PLACES) H.ins('places', p);

  // ===== أ) السيرفر: النص اللي الشاشة لازم تعرضه بالحرف =====
  const srvBadPlace = await H.call('POST', '/api/operations', { cookie: ck, body: { from_place_id: '1', to_place_id: 'PL-002' } });
  t('١) السيرفر بيرفض id رقمي في مكان التحميل بـ400 وبيرجّع نص بيسمّي الحقل',
    srvBadPlace.status === 400 && /^مكان التحميل:/.test(String((srvBadPlace.json || {}).error || '')), srvBadPlace.json);
  const MSG_PLACE = String((srvBadPlace.json || {}).error || '');

  const srvBadTruck = await H.call('POST', '/api/operations', { cookie: ck, body: { from_place_id: 'PL-001', to_place_id: 'PL-002', truck: 'TR-X' } });
  const MSG_TRUCK = String((srvBadTruck.json || {}).error || '');
  t('٢) والسيرفر بيرفض كود شاحنة مش موجود بـ400 ونصه بيسمّي «الشاحنة»',
    srvBadTruck.status === 400 && /^الشاحنة:/.test(MSG_TRUCK), srvBadTruck.json);

  const srvPlaces = await H.call('GET', '/api/places', { cookie: ck });
  const srvRows = (srvPlaces.json && srvPlaces.json.rows) || [];
  t('٣) دفتر الأماكن بيرجّع أكواد وأسماء — دي مصدر الاقتراحات',
    srvPlaces.status === 200 && srvRows.some((r) => r.code === 'PL-001' && r.name === 'العاشر من رمضان'), srvRows.map((r) => r.code));

  // ===== ب) الشاشة الحقيقية =====
  const S = await screen(ck);
  const F = (l) => `[...document.querySelectorAll('.field')].find(f=>String((f.querySelector('label')||{}).textContent||'').startsWith(${JSON.stringify(l)}))`;

  // ٤) اقتراحات حقل المكان
  const sug = S.run(`(() => { const f = ${F('مكان التحميل')}; const i = f.querySelector('.rc input'); i.dispatchEvent(new Event('focus')); i.value='العاشر'; i.dispatchEvent(new Event('input',{bubbles:true})); return JSON.stringify([...f.querySelectorAll('.rc-it')].map(x=>x.textContent)); })()`);
  const sugList = JSON.parse(sug || '[]');
  t('٤) حقل مكان التحميل بيقترح الأماكن المسجّلة (مش خانة نص حر فاضية)', sugList.some((x) => /PL-001/.test(x)), sugList);

  // ٥) نص حر مش مكان ⇒ الحفظ يقف قبل الإرسال وبيسمّي الحقل
  S.run(`(() => { const f1=${F('مكان التحميل')}, f2=${F('مكان التنزيل')}; const i1=f1.querySelector('.rc input'), i2=f2.querySelector('.rc input'); i1.value='مكان وهمي'; i1.dispatchEvent(new Event('input',{bubbles:true})); i2.value='PL-002 — الإسكندرية'; i2.dispatchEvent(new Event('input',{bubbles:true})); const d=[...document.querySelectorAll('.field input[type=date]')][0]; if(d){d.value='2027-01-05'; d.dispatchEvent(new Event('input',{bubbles:true}));} })()`);
  S.run(`(() => { const b=[...document.querySelectorAll('.actions button')].find(x=>/^حفظ/.test(String(x.textContent||'').trim())); if (b) b.click(); })()`);
  await waitFor(S.run, "(() => { const e=document.querySelector('.save-err'); return !!(e && String(e.textContent||'').trim()); })()", 4000);
  const bar1 = S.run(`(() => { const e=document.querySelector('.save-err'); return JSON.stringify({txt: e?String(e.textContent):'', foot: !!(e&&e.closest('.rec-foot')), above: !!(e && e.closest('.rec-foot') && e.closest('.rec-foot').nextElementSibling && /actions/.test(String(e.closest('.rec-foot').nextElementSibling.className)))}); })()`);
  const b1 = JSON.parse(bar1 || '{}');
  t('٥) مكان مش مسجّل ⇒ الحفظ وقف ومفيش أي إرسال للسيرفر', S.posts.length === 0, S.posts.length);
  t('٦) والرسالة ظاهرة في الشريط الثابت فوق زرار الحفظ وبتسمّي «مكان التحميل»',
    /مكان التحميل/.test(String(b1.txt || '')) && b1.foot === true && b1.above === true, b1);
  const mark1 = JSON.parse(S.run(`JSON.stringify([...document.querySelectorAll('.field-bad')].map(f=>({l:String((f.querySelector('label')||{}).textContent||''), n:String((f.querySelector('.field-bad-t')||{}).textContent||'')})))`) || '[]');
  t('٧) والحقل نفسه متعلّم وبيحمل نص الرسالة', mark1.some((m) => /مكان التحميل/.test(m.l) && m.n === b1.txt), mark1);

  // ٦) رفض السيرفر (كود شاحنة غلط) ⇒ نفس الشريط + الحقل المتهم + القيم باقية
  S.run(`(() => { const f1=${F('مكان التحميل')}; const i1=f1.querySelector('.rc input'); i1.value='العاشر من رمضان'; i1.dispatchEvent(new Event('input',{bubbles:true})); const ft=${F('الشاحنة')}; const it=ft.querySelector('.rc input'); it.value='TR-X'; it.dispatchEvent(new Event('input',{bubbles:true})); })()`);
  S.run(`(() => { const b=[...document.querySelectorAll('.actions button')].find(x=>/^حفظ/.test(String(x.textContent||'').trim())); if (b) b.click(); })()`);
  await waitFor(S.run, "(() => { const e=document.querySelector('.save-err'); return !!(e && String(e.textContent||'').trim() === " + JSON.stringify(MSG_TRUCK) + "); })()", 4000);
  const bar2 = JSON.parse(S.run(`(() => { const e=document.querySelector('.save-err'); return JSON.stringify({txt: e?String(e.textContent):'', foot: !!(e&&e.closest('.rec-foot'))}); })()`) || '{}');
  t('٨) الطلب راح للسيرفر فعلاً والسيرفر رفضه', S.posts.length === 1 && S.posts[0].truck === 'TR-X', S.posts);
  t('٩) ونص السيرفر معروض بالحرف في نفس الشريط', String(bar2.txt || '') === MSG_TRUCK && bar2.foot === true, { shown: bar2.txt, server: MSG_TRUCK });
  const mark2 = JSON.parse(S.run(`JSON.stringify([...document.querySelectorAll('.field-bad')].map(f=>({l:String((f.querySelector('label')||{}).textContent||''), n:String((f.querySelector('.field-bad-t')||{}).textContent||'')})))`) || '[]');
  t('١٠) وحقل «الشاحنة» هو اللي متعلّم — مش أي حقل', mark2.length === 1 && /الشاحنة/.test(mark2[0].l) && mark2[0].n === MSG_TRUCK, mark2);
  const vals = JSON.parse(S.run(`(() => { const f1=${F('مكان التحميل')}, f2=${F('مكان التنزيل')}, ft=${F('الشاحنة')}; return JSON.stringify({p1:f1.querySelector('input').value, p2:f2.querySelector('input').value, tr:ft.querySelector('input').value, open: !!document.querySelector('.recpage')}); })()`) || '{}');
  t('١١) والقيم اللي المستخدم كتبها كلها باقية والفورم مفتوح (مفيش إعادة إدخال)',
    /العاشر/.test(vals.p1) && /الإسكندرية/.test(vals.p2) && vals.tr === 'TR-X' && vals.open === true, vals);
  t('١٢) والمكان اتبعت كود من دفتر الأماكن (PL-001) مش id رقمي', String((S.posts[0] || {}).from_place_id) === 'PL-001' && String(S.posts[0].to_place_id) === 'PL-002', S.posts[0]);

  // ١٣) رسالة السيرفر لسه بتوصل زي ما هي في حالة الرفض اللي السيرفر شافها في الأول
  t('١٣) نص رفض المكان من السيرفر نفسه بيسمّي الحقل — ده اللي الشاشة بتترجمه لعلم على الحقل', /^مكان التحميل:/.test(MSG_PLACE), MSG_PLACE);

  // ===== ج) فورم تاني بنفس المسار المشترك (العملاء): رفض السيرفر ⇒ نفس الشريط ونفس التعليم =====
  const srvParty = await H.call('POST', '/api/parties', { cookie: ck, body: { type: 'عميل مباشر' } });
  const MSG_PARTY = String((srvParty.json || {}).error || '');
  t('١٤) السيرفر بيرفض عميل من غير اسم بـ400 ونصه بيسمّي «الاسم»', srvParty.status === 400 && /^الاسم:/.test(MSG_PARTY), srvParty.json);

  const C = await screen(ck, '#/clients/new');
  C.run(`(() => { const b=[...document.querySelectorAll('.actions button')].find(x=>/^حفظ/.test(String(x.textContent||'').trim())); if (b) b.click(); })()`);
  await waitFor(C.run, "(() => { const e=document.querySelector('.save-err'); return !!(e && String(e.textContent||'').trim()); })()", 4000);
  const bar3 = JSON.parse(C.run(`(() => { const e=document.querySelector('.save-err'); return JSON.stringify({txt: e?String(e.textContent):'', foot: !!(e&&e.closest('.rec-foot'))}); })()`) || '{}');
  t('١٥) شاشة العملاء: نص السيرفر ظاهر بالحرف في الشريط فوق الزرار', String(bar3.txt || '') === MSG_PARTY && bar3.foot === true, { shown: bar3.txt, server: MSG_PARTY });
  const mark3 = JSON.parse(C.run(`JSON.stringify([...document.querySelectorAll('.field-bad')].map(f=>({l:String((f.querySelector('label')||{}).textContent||''), n:String((f.querySelector('.field-bad-t')||{}).textContent||'')})))`) || '[]');
  t('١٦) وخانة «الاسم» هي اللي متعلّمة بنفس النص', mark3.some((m) => /الاسم/.test(m.l) && m.n === MSG_PARTY), mark3);
  t('١٧) والفورم مفتوح (مفيش قفل ولا تصفير)', C.run("!!document.querySelector('.recpage')") === true);

  H.done(null, { pass, fail });
})();
