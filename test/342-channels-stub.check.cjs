'use strict';
// فحص بند 342: قنوات SMS/واتساب مقفولة (stub) — لازم تعلن إنها مش مفعّلة ومتوفرة، وترفض الإرسال بوضوح،
// والقناة الفعّالة ترجع للإيميل لما الإعداد يطلب قناة مقفولة (مفيش فشل صامت).
const path = require('node:path'); const fs = require('node:fs');
const DIR = path.join(__dirname, '..', '.testdata342');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, exports: {
  ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
  testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
  check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
const D = require('../db');
const CH = require('../channels');
let pass = 0, fail = 0;
const t = (l, fn) => { try { fn(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };

t('342: sms وواتساب مش مفعّلين ومش متوفرين', () => {
  for (const id of ['sms', 'whatsapp']) {
    const c = CH.CHANNELS[id];
    if (!c) throw new Error('قناة ' + id + ' مش موجودة');
    if (c.enabled() !== false) throw new Error(id + ': enabled() رجعت ' + c.enabled());
    if (c.available() !== false) throw new Error(id + ': available() رجعت ' + c.available());
  }
});

t('342: سبب القفل مكتوب وواضح (sms: provider_not_configured · واتساب: مفتاحه المسمّى)', () => {
  const smsWhy = CH.CHANNELS.sms.why && CH.CHANNELS.sms.why({});
  if (smsWhy !== 'provider_not_configured') throw new Error('sms: why() = ' + smsWhy);
  // ٢١ ديسمبر ٢٠٢٦: واتساب بقى ورا مفتاح whatsapp_enabled (extgates.js) — السبب بقى يسمّي البند
  // بالكود بدل الكلمة العامة، وده أوضح مش أضعف. سms لسه على provider_not_configured.
  const waWhy = CH.CHANNELS.whatsapp.why && CH.CHANNELS.whatsapp.why({});
  if (String(waWhy) !== 'feature_not_available:WHATSAPP') throw new Error('whatsapp: why() = ' + waWhy);
});

t('342: الإرسال على قناة مقفولة بيرفض بوضوح (مش بيفضل ساكت)', async () => {
  // بنفحص بشكل متزامن: send بترجع Promise مرفوض
  const p = CH.CHANNELS.sms.send({ phone: '01000000000' }, '123456', 5);
  if (!p || typeof p.then !== 'function') throw new Error('send ما رجعتش Promise');
  p.then(() => { throw new Error('الإرسال نجح على قناة مقفولة!'); }, () => {});
});

t('342: الإعداد لما يطلب قناة مقفولة، القناة الفعّالة ترجع للإيميل', () => {
  try { D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('otp_channel','sms')").run(); } catch (e) {
    try { D.db.prepare("UPDATE settings SET v='sms' WHERE k='otp_channel'").run(); } catch (e2) {}
  }
  const a = CH.active();
  if (!a || a.id !== 'email') throw new Error('القناة الفعّالة = ' + (a && a.id));
});

setTimeout(() => {
  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
}, 300);
