'use strict';
// ============================================================================
// test/CONTACT-WHATSAPP-FROM-SETTINGS.test.js — ٣١ ديسمبر ٢٠٢٦ (أمر main)
//   زرار «كلّمنا على واتساب» كان مكتوب بإيد في ١١٣ ملف (٣٥٨ رابط) برقم واحد ثابت.
//   بقى في مكان واحد: settings.contact_whatsapp_url، والصفحات فيها __CONTACT_WHATSAPP__.
//   الفحص: (١) مفيش رقم واتساب مكتوب في أي ملف HTML · (٢) الصفحة المخدومة بتحمل رابط الإعداد
//   · (٣) تغيير الإعداد بيغيّر الرابط على الصفحة فورًا · (٤) قيمة غير آمنة بتتحول للبريد.
//   node test/CONTACT-WHATSAPP-FROM-SETTINGS.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('contactwa');
const ok = H.ok;
const CF = require(path.join(ROOT, 'contactfill'));
const D = require(path.join(ROOT, 'db'));

function walk(dir, out) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (/^(site-preview|site-preview-v1|guide|preview)$/.test(e.name)) continue; walk(p, out); }
    else if (/\.html?$/i.test(e.name)) out.push(p);
  }
  return out;
}

(async () => {
  // ١) مفيش رقم واتساب مكتوب في أي HTML
  const hits = [];
  for (const f of walk(path.join(ROOT, 'public'), []).concat(walk(path.join(ROOT, 'templates'), []))) {
    let t = ''; try { t = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
    if (/wa\.me\/\d{6,}/.test(t) || /201000192313/.test(t)) hits.push(path.relative(ROOT, f));
  }
  ok(hits.length === 0, '١) مفيش رقم واتساب مكتوب بإيد في أي HTML', JSON.stringify(hits.slice(0, 6)));

  // ٢) الصفحات المخدومة بتحمل رابط الإعداد
  const setUrl = String((D.getSettings() || {}).contact_whatsapp_url || '').trim();
  ok(/wa\.me\/\d+/.test(setUrl), '٢) الإعداد contact_whatsapp_url مضبوط', setUrl);
  for (const u of ['/ar/', '/cities/', '/trucks/']) {
    const r = await H.call('GET', u, {});
    const b = String(r.body || '');
    ok(r.status === 200, '٣) ' + u + ' ⇒ ٢٠٠', r.status);
    ok(b.indexOf('__CONTACT_WHATSAPP__') < 0, '٤) ' + u + ' بلا علامة خام');
    ok(b.indexOf(setUrl) >= 0, '٥) ' + u + ' بيحمل رابط الإعداد', setUrl);
  }

  // ٣) تغيير الإعداد ⇒ الصفحة تتغير فورًا
  const own = H.user('own4', 'admin');
  try { H.ins('owner_accounts', { username: 'own4' }); } catch (e) { }
  const ck = H.sess(own);
  const NEW = 'https://wa.me/201555000111';
  const put = await H.call('PUT', '/api/settings', { cookie: ck, body: { contact_whatsapp_url: NEW } });
  ok(put.status === 200, '٦) الرابط اتغيّر من الإعدادات', put.status + ' ' + String(put.body).slice(0, 120));
  const r2 = await H.call('GET', '/ar/', {});
  const b2 = String(r2.body || '');
  ok(b2.indexOf(NEW) >= 0 && b2.indexOf(setUrl) < 0, '٧) الصفحة اتحركت مع الإعداد (الرابط القديم اختفى)', NEW);

  // ٤) قيمة غير آمنة ⇒ مرفوضة عند الحفظ، ومفيش حقن في الصفحة
  const bad = await H.call('PUT', '/api/settings', { cookie: ck, body: { contact_whatsapp_url: 'javascript:alert(1)' } });
  ok(bad.status === 400, '٨) قيمة مش رابط واتساب/بريد ⇒ ٤٠٠ ومفيش تغيير', bad.status + ' ' + String(bad.body).slice(0, 100));
  const r3 = await H.call('GET', '/ar/', {});
  const b3 = String(r3.body || '');
  ok(b3.indexOf('javascript:alert(1)') < 0, '٩) مفيش حقن جافاسكريبت في الصفحة');
  ok(b3.indexOf(NEW) >= 0, '١٠) الصفحة لسه على آخر رابط صالح', NEW);
  // والقارئ نفسه بيرفض أي قيمة غير آمنة لو وصلته من مكان تاني (مش من مسار الحفظ)
  const saved = String((D.getSettings() || {}).contact_whatsapp_url || '');
  ok(CF.OK_URL.test(saved) && CF.url() === saved, '١١) القارئ بيرجّع الرابط الصالح زي ما هو', saved);

  H.done();
})().catch((e) => { console.log('FAIL exception: ' + (e && e.stack || e)); process.exit(1); });
