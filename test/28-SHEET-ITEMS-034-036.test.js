// test/28-SHEET-ITEMS-034-036.test.js — SHEET-ITEMS (٣٠ ديسمبر ٢٠٢٦)
// بيغطي: 0034 (الجداول + المزامنة + GET /api/items) · 0035 (حساب الخدمة + canceled + stale ٣ ساعات)
//        · 0036 (الحزم + الأدوار).
// السيرفر الحقيقي في نفس العملية (هارنس ev) + قاعدة حقيقية. المزامنة بتتنادى على مسارها الحقيقي،
// وجوجل نفسه مستبدل بـfetch وهمي — عشان مفيش شبكة في التيست، لكن الكود اللي بيتنفذ هو كود الإنتاج.
const crypto = require('node:crypto');
const H = require('./_evharness').boot('sheet-items-034');
const D = require('../db');
const S = require('../itemssync');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const GRID = [
  ['شيت خطة الإقفال — مقدمة', '', '', '', '', ''],
  ['', '', '', '', '', ''],
  ['الكود', 'البند', 'الدور', 'القسم', 'النوع', 'الحالة'],
  ['UJ-1', 'بند أول', 'أدمن', 'الصلاحيات', 'ميزة/شاشة', 'مفتوح'],
  ['UJ-2', 'بند تاني', 'عميل', 'الموقع', 'ميزة/شاشة', 'مقفول'],
  ['UJ-3', 'بند اتلغى', 'سواق', 'الموقع', 'ميزة/شاشة', 'ملغى'],
  ['UJ-4', 'بند مبني', 'أدمن', 'الصلاحيات', 'ميزة/شاشة', 'مفتوح'],
];
let lastGrid = GRID; let calls = [];
const fakeFetch = async (url, opt) => {
  calls.push(String(url));
  if (String(url).indexOf('oauth2.googleapis.com') >= 0) return { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 3600 }), text: async () => '{}' };
  if (String(url).indexOf('sheets.googleapis.com') >= 0) {
    const hdr = (opt && opt.headers) || {};
    if (String(hdr.Authorization || '') !== 'Bearer tok-test') return { ok: false, status: 401, json: async () => ({ error: 'bad token' }), text: async () => '{}' };
    return { ok: true, status: 200, json: async () => ({ values: lastGrid }), text: async () => '{}' };
  }
  return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
};
global.fetch = fakeFetch;

const SA = (() => { const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }); return JSON.stringify({ client_email: 'items@diziel-test.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }); })();

(async () => {
  try {
    const admin = H.user('items_admin', 'admin');
    const ops = H.user('items_ops', 'operations');
    const ckAdmin = H.sess(admin), ckOps = H.sess(ops);

    // ---- (١) مفيش إعداد الشيت ⇒ رفض صريح باسم المفتاح ----
    let e1 = null; try { await S.sync({ fetch: fakeFetch }); } catch (e) { e1 = e; }
    ok('١) مزامنة من غير items_sheet_id بترفض', !!e1 && /items_sheet_id/.test(e1.message), e1 && e1.message);
    ok('٢) رسالة الرفض ليها نسخة إنجليزية', !!e1 && !!e1.en, e1 && e1.en);

    D.setSetting('items_sheet_id', '1GUUtIHaNedSUv1tr2spFbhZtSwRNV42bwraWWKIro4Q');
    D.setSetting('items_sheet_name', 'خطة الإقفال النهائية');

    // ---- (٢) مفيش مفتاح حساب خدمة ⇒ رفض صريح باسم المفتاح في الخزنة ----
    let e2 = null; try { await S.sync({ fetch: fakeFetch }); } catch (e) { e2 = e; }
    ok('٣) من غير مفتاح الخزنة بترفض وتسمّي items_sheet_sa', !!e2 && /items_sheet_sa/.test(e2.message), e2 && e2.message);
    ok('٤) مفيش صفوف اتكتبت بعد الرفض', D.db.prepare('SELECT COUNT(*) c FROM sheet_items').get().c === 0);

    // ---- (٣) المزامنة الحقيقية بمفتاح + جوجل وهمي ----
    require('../secrets').set('items_sheet_sa', SA, { by: 'test' });
    const r1 = await S.sync({ fetch: fakeFetch, by: 'test' });
    ok('٥) المزامنة كتبت ٤ بنود', r1.rows === 4, r1);
    ok('٦) صف العناوين اتلقى لوحده (٣)', r1.header_row === 3, r1.header_row);
    ok('٧) الصفوف في الجدول', D.db.prepare('SELECT COUNT(*) c FROM sheet_items').get().c === 4);
    const s = (c) => D.db.prepare('SELECT status, state, package FROM sheet_items WHERE code=?').get(c);
    ok('٨) «مقفول» ⇒ closed', s('UJ-2').state === 'closed', s('UJ-2'));
    ok('٩) «ملغى» ⇒ canceled (مش closed)', s('UJ-3').state === 'canceled', s('UJ-3'));
    ok('١٠) «مفتوح» ⇒ open', s('UJ-1').state === 'open', s('UJ-1'));
    ok('١١) الحزمة اتاخدت من القسم (مفيش عمود حزمة)', s('UJ-1').package === 'الصلاحيات', s('UJ-1'));
    ok('١٢) توكن جوجل اتطلب مرة، والقراءة كانت بصلاحية القراءة', calls.filter((u) => u.indexOf('oauth2') >= 0).length === 1 && calls.some((u) => u.indexOf('values/') > 0), calls);

    // ---- (٤) مزامنة تانية بتحدّث مكانش بتكرّر ----
    lastGrid = GRID.map((r) => (r[0] === 'UJ-1' ? ['UJ-1', 'بند أول', 'أدمن', 'الصلاحيات', 'ميزة/شاشة', 'مقفول'] : r));
    const r2 = await S.sync({ fetch: fakeFetch });
    ok('١٣) مزامنة تانية مابتكرّرش الصفوف', D.db.prepare('SELECT COUNT(*) c FROM sheet_items').get().c === 4, r2.rows);
    ok('١٤) الحالة اتحدّثت في نفس الصف', s('UJ-1').state === 'closed', s('UJ-1'));

    // ---- (٥) فشل القراءة ⇒ مفيش تغيير ----
    const before = JSON.stringify(D.db.prepare('SELECT code, state FROM sheet_items ORDER BY code').all());
    const badFetch = async (u) => (String(u).indexOf('oauth2') >= 0 ? { ok: true, status: 200, json: async () => ({ access_token: 'tok-test', expires_in: 3600 }), text: async () => '{}' } : { ok: false, status: 500, json: async () => ({}), text: async () => '' });
    let e3 = null; try { await S.sync({ fetch: badFetch }); } catch (e) { e3 = e; }
    ok('١٥) فشل جوجل بيرمي خطأ', !!e3, e3 && e3.message);
    ok('١٦) البيانات ماتغيّرتش بعد الفشل', JSON.stringify(D.db.prepare('SELECT code, state FROM sheet_items ORDER BY code').all()) === before);
    ok('١٧) الخطأ اتسجل في sheet_sync_meta', /HTTP|فشلت/.test(String((S.meta() || {}).error || '')), S.meta());

    // ---- (٦) المسارات الحقيقية ----
    const all = await H.call('GET', '/api/items', { cookie: ckAdmin });
    ok('١٨) /api/items بيرجّع ٤ بنود', all.status === 200 && all.json && all.json.total === 4, all.status + ' ' + String(all.body).slice(0, 120));
    ok('١٩) العدادات: open/closed/canceled', all.json && all.json.counts.open === 1 && all.json.counts.closed === 2 && all.json.counts.canceled === 1, all.json && all.json.counts);
    ok('٢٠) آخر مزامنة معروضة والبيانات مش قديمة', all.json && all.json.sync && all.json.sync.synced_at && all.json.sync.stale === false, all.json && all.json.sync);

    const flt = await H.call('GET', '/api/items?role=' + encodeURIComponent('أدمن') + '&state=closed', { cookie: ckAdmin });
    ok('٢١) فلتر الدور + الحالة', flt.status === 200 && flt.json.total === 1 && flt.json.items[0].code === 'UJ-1', flt.json && flt.json.total);
    const lim = await H.call('GET', '/api/items?limit=2&offset=1', { cookie: ckAdmin });
    ok('٢٢) الصفحات: limit/offset', lim.status === 200 && lim.json.items.length === 2 && lim.json.total === 4, lim.json && { n: lim.json.items.length, t: lim.json.total });
    const badState = await H.call('GET', '/api/items?state=xxx', { cookie: ckAdmin });
    ok('٢٣) state غلط ⇒ 400', badState.status === 400, badState.status);

    const pk = await H.call('GET', '/api/items/packages', { cookie: ckAdmin });
    ok('٢٤) الحزم: حزمتين', pk.status === 200 && pk.json.count === 2, pk.json && pk.json.count);
    const pkSite = (pk.json.packages || []).find((p) => p.key === 'الموقع');
    ok('٢٥) حزمة «الموقع» فيها ٢ (واحد مقفول وواحد ملغى)', pkSite && pkSite.total === 2 && pkSite.closed === 1 && pkSite.canceled === 1, pkSite);

    const rl = await H.call('GET', '/api/items/roles', { cookie: ckAdmin });
    ok('٢٦) الأدوار: ٣ أدوار', rl.status === 200 && rl.json.count === 3, rl.json && rl.json.count);
    ok('٢٧) النسب بتجمع ١٠٠٪', rl.json && Math.abs(rl.json.roles.reduce((n, r) => n + r.pct, 0) - 100) < 0.2, rl.json && rl.json.roles.map((r) => r.pct));

    const noAuth = await H.call('GET', '/api/items');
    ok('٢٨) من غير جلسة ⇒ مرفوض', noAuth.status === 401 || noAuth.status === 403, noAuth.status);

    // المزامنة اليدوية: لغير المالك مرفوضة
    const syncOps = await H.call('POST', '/api/items/sync', { cookie: ckOps, body: {} });
    ok('٢٩) الزرار اليدوي لغير المالك ⇒ 403', syncOps.status === 403, syncOps.status + ' ' + String(syncOps.body).slice(0, 90));
    // وللمالك بيمشي (جوجل الوهمي شغال)
    const syncAdm = await H.call('POST', '/api/items/sync', { cookie: ckAdmin, body: {} });
    ok('٣٠) الزرار اليدوي للمالك ⇒ 200 وبيرجّع عدد', syncAdm.status === 200 && syncAdm.json && syncAdm.json.rows === 4, syncAdm.status + ' ' + String(syncAdm.body).slice(0, 120));

    // ---- (٧) الكرون بيسكت لو الشيت مش متظبط ----
    D.setSetting('items_sheet_id', '');
    const silent = await S.maybeRun();
    ok('٣١) الكرون بيسكت من غير إعداد (مش بيرمي)', silent === null, silent);
    D.setSetting('items_sheet_id', '1GUUtIHaNedSUv1tr2spFbhZtSwRNV42bwraWWKIro4Q');

    console.log('\n28-SHEET-ITEMS-034-036: ' + pass + ' passed, ' + fails.length + ' failed');
    if (fails.length) { for (const f of fails.slice(0, 20)) console.log('x ' + f); process.exitCode = 1; }
    H.done();
  } catch (e) { console.log('ERR ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } }
})();
