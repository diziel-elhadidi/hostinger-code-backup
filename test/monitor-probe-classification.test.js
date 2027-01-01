'use strict';
// test/monitor-probe-classification.test.js — تصنيف ردود الفحص + سلوك «مش متاح».
// قرار main 2026-12-22:
//   200 = سليم · 401/403 = سليم (المسار محمي وبيدافع عن نفسه) · 5xx = فشل · غير كده = فشل
//   timeout = «غير معروف» وميتفتحش عليه تنبيه غير بعد ٣ مرات متتالية
//   مفيش PUBLIC_URL = الفحص الخارجي «مش متاح»، مش فاشل (كان بيضرب 127.0.0.1:3000 على LiteSpeed)
const path = require('node:path');
const P = require(path.join(__dirname, '..', 'monitor', 'probe.js'));

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const fakeD = { DATA_DIR: '/tmp/dz-probe-test', db: { prepare() { throw new Error('no db in test'); } } };
const byId = (r, id) => (r.checks || []).find((c) => c.id === id) || {};

// fetch مزيّف بيردّ حسب المسار
function mkFetch(map) {
  return async (url) => {
    const u = String(url);
    const key = u.indexOf('/api/health') >= 0 ? 'health' : u.indexOf('/api/meta') >= 0 ? 'meta' : 'page';
    const spec = map[key];
    return {
      status: spec.status,
      headers: { get: () => spec.ct || 'text/html; charset=utf-8' },
      text: async () => spec.body,
    };
  };
}

(async () => {
  // ١) الحالة السليمة: 200 للتلاتة (المسار مفتوح وردّ)
  const healthy = await P.run({
    D: fakeD, baseUrl: 'https://example.test',
    fetch: mkFetch({ health: { status: 200, body: '{"ok":true,"status":"ok"}' }, meta: { status: 200, body: '{}' }, page: { status: 200, body: 'x'.repeat(900), ct: 'text/html' } }),
  });
  ok(byId(healthy, 'http_health').ok === true, 'health 200 → سليم');
  ok(byId(healthy, 'http_page').ok === true, 'الصفحة 200 html → سليم');
  ok(byId(healthy, 'http_api_guard').ok === true, 'الحارس ردّ 200 → سليم (المسار مفتوح وردّ)');

  // ٢) المسار محمي: 401
  const guarded = await P.run({
    D: fakeD, baseUrl: 'https://example.test',
    fetch: mkFetch({ health: { status: 200, body: '{"status":"ok"}' }, meta: { status: 401, body: '' }, page: { status: 200, body: 'x'.repeat(900), ct: 'text/html' } }),
  });
  ok(byId(guarded, 'http_api_guard').ok === true, 'الحارس ردّ 401 → سليم (محمي)');
  ok(byId(guarded, 'http_api_guard').status === 401, 'الحارس بيسجّل الرد 401', byId(guarded, 'http_api_guard').status);

  // ٣) 5xx = فشل
  const broken = await P.run({
    D: fakeD, baseUrl: 'https://example.test',
    fetch: mkFetch({ health: { status: 503, body: '' }, meta: { status: 500, body: '' }, page: { status: 500, body: '', ct: 'text/html' } }),
  });
  ok(byId(broken, 'http_api_guard').ok === false, 'الحارس ردّ 500 → فشل');
  ok(byId(broken, 'http_health').ok === false, 'health 503 → فشل');

  // ٤) من غير baseUrl صريح: الفحص بيمشي على الدومين الحقيقي (DEFAULT_BASE) — مش بيتخطّى في صمت.
  //    (تعديل وقت الدمج: الموحّد بقى فيه DEFAULT_BASE بدل ما كان الفحص بيتعطّل لما مفيش PUBLIC_URL،
  //     فالسكوت اللي الفرع كان بيمنعه بقى مستحيل من أصله — التيست بقى يثبت ده.)
  const defBase = await P.run({
    D: fakeD,
    fetch: mkFetch({ health: { status: 200, body: '{"ok":true,"status":"ok"}' }, meta: { status: 200, body: '{}' }, page: { status: 200, body: 'x'.repeat(900), ct: 'text/html' } }),
  });
  ok(defBase.base_url === P.DEFAULT_BASE, 'من غير baseUrl صريح: الفحص على الدومين الحقيقي (' + P.DEFAULT_BASE + ')', defBase.base_url);
  for (const id of ['http_health', 'http_page', 'http_api_guard']) {
    ok(byId(defBase, id).ok === true, 'من غير baseUrl صريح: ' + id + ' اتنفّذ فعلًا (مش متخطّى)', byId(defBase, id).ok);
  }
  ok(defBase.failed.filter((x) => /^http_/.test(x)).length === 0, 'من غير baseUrl صريح: مفيش فشل في فحوص الـHTTP', defBase.failed);

  // ٥) timeout: أول مرتين «غير معروف»، التالتة فشل — بنفس نسخة الموديول (العدّاد جوه run)
  const boom = async () => { throw new Error('ETIMEDOUT'); };
  let r1, r2, r3;
  for (let i = 1; i <= 3; i++) {
    const r = await P.run({ D: fakeD, baseUrl: 'https://example.test', fetch: boom });
    if (i === 1) r1 = r; if (i === 2) r2 = r; if (i === 3) r3 = r;
  }
  ok(byId(r1, 'http_health').ok === null, 'timeout مرة ١ = غير معروف', byId(r1, 'http_health').ok);
  ok(byId(r2, 'http_health').ok === null, 'timeout مرة ٢ = غير معروف', byId(r2, 'http_health').ok);
  ok(byId(r3, 'http_health').ok === false, 'timeout مرة ٣ = فشل', byId(r3, 'http_health').ok);

  console.log(fails ? '\nFAILED (' + fails + ')' : '\nALL OK');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + e.message); process.exit(1); });
