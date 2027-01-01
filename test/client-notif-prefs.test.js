"use strict";
// CLIENT-NOTIF-PREFS — تفضيلات الإشعارات لكل نوع
//   القايمة بتيجي بأنواعها وحالتها · إيقاف نوع بيحفظ · القراءة بترجّع الإيقاف · نوع مجهول ٤٠٠ · تدقيق.
const H = require('./_wallet');
H.setup('notifprefs');
const D = require('../db');
const PO = require('../portal');
const NT = require('../notify');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [['a', 'PT-NP-A', 'portal', 'np-a']]);
  const call = caller(PO);
  const g = await call(['portal', 'notif-prefs'], 'GET', U.a);
  ok('القايمة ردّت ٢٠٠', g.status === 200 && Array.isArray(g.payload.events) && g.payload.events.length > 0, JSON.stringify(g.payload && g.payload.events && g.payload.events.length));
  ok('كل نوع معاه حالته', (g.payload.events || []).every((e) => typeof e.on === 'boolean'));
  const key = g.payload.events[0].key;
  const off = await call(['portal', 'notif-prefs'], 'POST', U.a, { key, on: false });
  ok('الإيقاف اتحفظ', off.status === 200 && off.payload.on === false, JSON.stringify(off.payload || off.error));
  const g2 = await call(['portal', 'notif-prefs'], 'GET', U.a);
  ok('القراءة بترجّع الإيقاف', (g2.payload.events.find((e) => e.key === key) || {}).on === false);
  ok('نوع مجهول ⇒ ٤٠٠', (await call(['portal', 'notif-prefs'], 'POST', U.a, { key: 'nope', on: false })).status === 400);
  ok('التدقيق متسجل', D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='portal_notif_pref'").get().c >= 1);
  done('CLIENT-NOTIF-PREFS');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
