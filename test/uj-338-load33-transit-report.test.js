'use strict';
// test/uj-338-load33-transit-report.test.js — بند ٣٣٨ (UJ-LOAD-33): بلاغ العميل أو الوكيل في الطريق.
//   نموذج بلاغ في التطبيق: النوع + التفاصيل + الصور، وبيتسجل في النزاعات والحوادث على النقلة ومرحلتها.
//   الاختبار بينادي مسار البوابة نفسه (portal.route) على قاعدة تدريب — من غير سيرفر ولا بورت.
//   node test/uj-338-load33-transit-report.test.js
const S = require('./_ujseed');
const { D, client, op } = S('uj338');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const portal = require('../portal');
const h = D.hashPw('Qa!338-portal-pass');
const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,must_change,active,created_at) VALUES('qa-338','عميل بلاغ','portal',?,?,?,0,1,?)").run(h.salt, h.hash, client, D.now()).lastInsertRowid);
const U = { id: uid, username: 'qa-338', name: 'عميل بلاغ', role: 'portal', party: client };

const call = async (p, method, body) => {
  let out = null;
  const ctx = {
    req: { headers: {}, method: method, url: '/api/' + p.join('/') }, res: {}, url: new URL('http://x/api/' + p.join('/')),
    p: p, method: method, u: U,
    send: (res, code, b) => { out = { code: code, body: b }; return true; },
    readBody: async () => body,
    bad: (m) => { const e = new Error(m); e.status = 400; throw e; },
    forbid: (m) => { const e = new Error(m); e.status = 403; throw e; },
    nf: (m) => { const e = new Error(m); e.status = 404; throw e; },
  };
  try { await portal.route(ctx); } catch (e) { out = { code: e.status || 500, body: { error: e.message } }; }
  return out;
};

(async () => {
  const LS = (D.getSettings() || {}).lists || {};
  const types = LS.client_report_types || LS.incident_types || ['أخرى'];
  const type = types[0];

  // ===== ١) بلاغ من التطبيق بيتسجل في النزاعات والحوادث =====
  const r = await call(['portal', 'reports'], 'POST', { type: type, details: 'الشحنة اتأخرت ساعتين على الطريق والعربية واقفة' });
  ok(r && r.code === 200 && r.body && r.body.code, 'العميل سجّل بلاغ من التطبيق وطلع له كود', r);
  const row = r && r.body && r.body.code ? D.db.prepare('SELECT * FROM incidents WHERE code=?').get(r.body.code) : null;
  ok(!!row, 'البلاغ موجود في جدول النزاعات والحوادث');
  ok(row && row.party === client, 'البلاغ مربوط بالطرف اللي بعته');
  ok(row && String(row.details || '').includes('اتأخرت'), 'تفاصيل البلاغ محفوظة زي ما اتكتبت', row && row.details);
  ok(row && /من التطبيق/.test(String(row.reported_by || '')), 'مسجل إن البلاغ جه من التطبيق', row && row.reported_by);
  ok(row && row.status === 'مفتوح', 'البلاغ بيفتح بحالة «مفتوح»', row && row.status);
  ok(row && String(row.type || '') === String(type), 'نوع البلاغ من قايمة الإعدادات', row && row.type);

  // ===== ٢) بلاغ من غير تفاصيل مرفوض =====
  const bad = await call(['portal', 'reports'], 'POST', { type: type, details: 'س' });
  ok(bad && bad.code === 400, 'بلاغ من غير تفاصيل كافية مرفوض', bad && bad.code);

  // ===== ٣) صور البلاغ بتتحفظ مع البلاغ =====
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const withPhoto = await call(['portal', 'reports'], 'POST', { type: type, details: 'صورة للعربية الواقفة على الطريق', photos: [{ name: 'road.png', data: png }] });
  ok(withPhoto && withPhoto.code === 200 && withPhoto.body && withPhoto.body.photos === 1, 'البلاغ بالصورة اتحفظ وصورته اتخزنت', withPhoto && withPhoto.body);
  const ph = withPhoto && withPhoto.body && withPhoto.body.code ? D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='incidents' AND ref_code=?").get(withPhoto.body.code).c : 0;
  ok(ph === 1, 'صورة البلاغ مربوطة بالبلاغ نفسه', ph);

  // ===== ٤) بلاغ على رحلة مش بتاعته مرفوض =====
  const mine = await call(['portal', 'reports'], 'POST', { type: type, details: 'بلاغ على رحلتي أنا على الطريق', shipment: op });
  ok(mine && mine.code === 200, 'العميل يقدر يبلّغ على رحلته هو', mine && mine.code);
  const other = await call(['portal', 'reports'], 'POST', { type: type, details: 'بلاغ على رحلة مش موجودة', shipment: 'OP-NOT-MINE' });
  ok(other && other.code === 404, 'بلاغ على رحلة مش على حسابه مرفوض', other && other.code);

  // ===== ٥) البلاغ بيظهر في بلاغات العميل =====
  const home = await call(['portal', 'home'], 'GET', null);
  const list = (home && home.body && home.body.reports) || [];
  ok(list.some((x) => x.code === (r && r.body && r.body.code)), 'البلاغ ظاهر في بلاغات العميل في التطبيق', list.length);

  console.log('\n' + (fail ? '✗' : '✓') + ' 338 (UJ-LOAD-33): ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
