'use strict';
// بند 65: اختيار قناة إرسال كود الدخول — الإيميل شغال، SMS/واتساب مقفولين لحد ما يتوفر مزود.
// الاختبار بيثبت إن الشاشة موجودة وبتتبعت القناة الصح، وإن السيرفر بيرفض أي قناة غير مفعّلة.
// ملاحظة: بنقرا الملفات نصًّا بدل ما نعمل require لـchannels.js، لأن require بيسحب db.js
// والـenv guard بيرفض أي نسخة كود برّه شجرة تيست (والاختبار لازم يشتغل على الفرع كمان).
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert');
const ROOT = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const chs = fs.readFileSync(path.join(ROOT, 'channels.js'), 'utf8');
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ' — ' + e.message); } };

t('channels: email enabled, sms/whatsapp are disabled stubs', () => {
  // ٢١ ديسمبر ٢٠٢٦: واتساب طلع من stub ميت لمفتاح whatsapp_enabled (extgates.js) — مقفول افتراضيًا
  // برضه، بس السبب بقى مسمّى بالبند. الشكل الجديد: { email, sms: stub('sms'), whatsapp }.
  assert.ok(/const CHANNELS = \{ email, sms: stub\('sms'\), whatsapp \}/.test(chs), 'channel registry changed shape');
  assert.ok(/const stub = \(id\) => \(\{ id, enabled: \(\) => false/.test(chs), 'stub is not disabled by default');
  assert.ok(/id: 'email', enabled: \(\) => true/.test(chs), 'email is not enabled');
  assert.ok(/id: 'whatsapp',\s*\n?\s*enabled: \(\) => EXT\.enabled\('WHATSAPP'\)/.test(chs), 'whatsapp is not behind its gate');
  assert.ok(/const EXT = require\('\.\/extgates'\)/.test(chs), 'whatsapp gate module missing');
});

t('settings screen has the channel select with the three options', () => {
  assert.ok(/const otpChSel = h\('select'/.test(app), 'select missing');
  assert.ok(/\['email', 'إيميل'\]/.test(app), 'email option missing');
  assert.ok(/\['sms', 'SMS \(مقفول\)'\]/.test(app), 'sms option missing');
  assert.ok(/\['whatsapp', 'واتساب \(مقفول\)'\]/.test(app), 'whatsapp option missing');
  assert.ok(/قناة إرسال كود الدخول/.test(app), 'panel title missing');
});

t('the settings save sends otp_channel from the select', () => {
  assert.ok(/otp_channel: otpChSel\.value/.test(app), 'PUT body does not carry otp_channel');
});

t('server: otp_channel is a known setting and comes back in meta', () => {
  const known = srv.match(/const KNOWN = \[([\s\S]*?)\];/);
  assert.ok(known && known[1].includes("'otp_channel'"), 'not in KNOWN whitelist');
  assert.ok(/otp_channel: S\.otp_channel \|\| 'email'/.test(srv), 'not returned in meta');
});

t('server: only admin, only a known channel, and a disabled channel is rejected', () => {
  const v = srv.match(/if \('otp_channel' in b\) \{([^\n]*)\}/);
  assert.ok(v, 'validator missing');
  const body = v[1];
  assert.ok(/u\.role !== 'admin'/.test(body), 'no admin guard');
  assert.ok(/\['email','sms','whatsapp'\]\.includes\(v\)/.test(body), 'no channel whitelist');
  assert.ok(/!\(c && c\.enabled\(\)\)/.test(body), 'disabled channels are not rejected');
});

console.log('RESULT ' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
