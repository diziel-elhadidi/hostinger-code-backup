"use strict";
// CLIENT-THEME-SETTINGS — الثيم واللغة على الحساب
//   GET افتراضي فاتح/عربي · PUT بيحفظ · قراءة تانية بترجّعه · قيمة غلط ٤٠٠ · كل حساب لوحده · تدقيق.
const H = require('./_wallet');
H.setup('theme');
const D = require('../db');
const PO = require('../portal');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [['a', 'PT-TH-A', 'portal', 'th-a'], ['b', 'PT-TH-B', 'portal', 'th-b']]);
  const call = caller(PO);
  const g0 = await call(['portal', 'prefs'], 'GET', U.a);
  ok('الافتراضي فاتح وعربي', g0.status === 200 && g0.payload.theme === 'light' && g0.payload.lang === 'ar', JSON.stringify(g0.payload));
  const p1 = await call(['portal', 'prefs'], 'PUT', U.a, { theme: 'dark', lang: 'en' });
  ok('الحفظ رد ٢٠٠', p1.status === 200 && p1.payload.theme === 'dark' && p1.payload.lang === 'en', JSON.stringify(p1.payload || p1.error));
  const g1 = await call(['portal', 'prefs'], 'GET', U.a);
  ok('القراءة بترجّع المحفوظ', g1.payload.theme === 'dark' && g1.payload.lang === 'en', JSON.stringify(g1.payload));
  ok('ثيم غلط ⇒ ٤٠٠', (await call(['portal', 'prefs'], 'PUT', U.a, { theme: 'blue' })).status === 400);
  ok('لغة غلط ⇒ ٤٠٠', (await call(['portal', 'prefs'], 'PUT', U.a, { lang: 'fr' })).status === 400);
  const gb = await call(['portal', 'prefs'], 'GET', U.b);
  ok('حساب تاني مش متأثر', gb.payload.theme === 'light' && gb.payload.lang === 'ar', JSON.stringify(gb.payload));
  ok('التدقيق متسجل', D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='portal_prefs_update'").get().c >= 1);
  done('CLIENT-THEME-SETTINGS');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
