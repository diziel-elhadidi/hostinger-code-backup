'use strict';
// test/UJ-NEW-23-OFFLINE-PACK.test.js — بريف ١٨ · جزء السيرفر من الخرائط الأوفلاين (٣٠ ديسمبر ٢٠٢٦)
//   من غير شبكة ومن غير PMTiles حقيقي: الباني بيتحقن، والقاعدة stub.
//   node test/UJ-NEW-23-OFFLINE-PACK.test.js
const crypto = require('crypto');
const O = require('../offlinepack');

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (a, b, n) => ok(a === b, n, a);

const SECRET = 'offline-key-1';
const NOW = Date.parse('2026-12-30T10:00:00Z');
function fakeDb() {
  const t = { offline_packs: [], offline_downloads: [] };
  return {
    _t: t,
    exec() { return true; },
    prepare(sql) {
      const s = sql.replace(/\s+/g, ' ').trim();
      return {
        run(...a) {
          if (/^INSERT INTO offline_packs/i.test(s)) {
            const row = { code: a[0], region: a[1], bbox: a[2], path: a[3], bytes: a[4], sha256: a[5], built_at: a[6], active: 1 };
            const i = t.offline_packs.findIndex((x) => x.code === a[0]);
            if (i >= 0) t.offline_packs[i] = row; else t.offline_packs.push(row);
            return { changes: 1 };
          }
          if (/^INSERT INTO offline_downloads/i.test(s)) { t.offline_downloads.push({ driver: a[0], pack: a[1], at: a[2], bytes: a[3], ip: a[4] }); return { lastInsertRowid: t.offline_downloads.length }; }
          return { changes: 0 };
        },
        get(...a) { if (/FROM offline_packs WHERE region=\?/i.test(s)) { const rows = t.offline_packs.filter((x) => x.region === a[0] && x.active); return rows[rows.length - 1] || undefined; } return undefined; },
        all() { return t.offline_packs; }
      };
    }
  };
}
const dep = (db, extra) => Object.assign({ db, secret: SECRET, now: '2026-12-30T10:00:00Z', now_ms: NOW }, extra || {});

// ١) الإعدادات: الحد الأقصى ٤٠٠ ميجا افتراضيًا
{
  const c = O.cfgOf({});
  eq(c.max_mb, 400, '١) الحد الأقصى للباك ٤٠٠ ميجا افتراضيًا');
  eq(O.cfgOf({ offline_pack_max_mb: 250 }).max_mb, 250, '٢) الحد من الإعدادات (٢٥٠)');
}
// ٢) بناء الباك: بصمة وحجم
{
  const db = fakeDb();
  const buf = Buffer.from('PMTILES-FAKE-'.repeat(1000));
  const r = O.buildRegion('alex', { minLat: 31, minLng: 29, maxLat: 31.3, maxLng: 30 }, dep(db, { build: () => buf }));
  eq(r.bytes, buf.length, '٣) حجم الباك = حجم الملف الناتج');
  eq(r.sha256, crypto.createHash('sha256').update(buf).digest('hex'), '٤) البصمة sha256 للملف');
  ok(/^PK-ALEX-/.test(r.code), '٥) كود الباك فيه المنطقة', r.code);
}
// ٣) التقسيم: منطقة أكبر من الحد بتتقسم
{
  const big = 900 * 1024 * 1024;
  const p = O.splitPlan(big, {});
  ok(p.oversized === true && p.parts > 1, '٦) منطقة ٩٠٠ ميجا بتتقسم لأجزاء', p);
  const small = O.splitPlan(100 * 1024 * 1024, {});
  eq(small.parts, 1, '٧) منطقة ١٠٠ ميجا جزء واحد');
  eq(O.splitPlan(0, {}).parts, 0, '٨) باك فاضي = صفر أجزاء');
}
// ٤) الرابط الموقّع
{
  const db = fakeDb();
  O.buildRegion('alex', {}, dep(db, { build: () => Buffer.from('x'.repeat(5000)) }));
  const L = O.linkFor('DR-1', 'alex', dep(db));
  ok(/sig=[0-9a-f]{64}/.test(L.url) && /exp=\d+/.test(L.url), '٩) الرابط فيه توقيع وانتهاء', L.url.slice(0, 60));
  ok(!!L.sha256 && L.bytes === 5000, '١٠) الرابط معاه البصمة والحجم');
  const parts = L.url.split('?')[1].split('&');
  const exp = Number(parts.find((x) => x.startsWith('exp=')).slice(4));
  const sig = parts.find((x) => x.startsWith('sig=')).slice(4);
  const code = decodeURIComponent(L.url.split('/packs/')[1].split('?')[0]);
  ok(O.verifyLink(code, exp, sig, 'DR-1', dep(db)).ok === true, '١١) الرابط الصحيح بيتقبل');
  eq(O.verifyLink(code, exp, sig, 'DR-2', dep(db)).reason, 'bad_sig', '١٢) نفس الرابط لسواق تاني = مرفوض');
  eq(O.verifyLink(code, exp, sig, 'DR-1', dep(db, { now_ms: NOW + 2 * 3600 * 1000 })).reason, 'expired', '١٣) بعد انتهاء المهلة = expired');
  eq(O.verifyLink(code, exp, 'deadbeef', 'DR-1', dep(db)).reason, 'bad_sig', '١٤) توقيع غلط = مرفوض');
  eq(O.cfgOf({ offline_link_ttl_min: 5 }).link_ttl_min, 5, '١٥) مدة الرابط من الإعدادات');
}
// ٥) مفيش تنزيل من غير بصمة
{
  const db = fakeDb();
  db._t.offline_packs.push({ code: 'PK-NOHASH', region: 'nowhere', bytes: 100, sha256: null, built_at: '2026-12-30T09:00:00Z', active: 1 });
  let threw = null;
  try { O.linkFor('DR-1', 'nowhere', dep(db)); } catch (e) { threw = e; }
  ok(!!threw && threw.status === 409, '١٦) باك من غير sha256 = مفيش رابط (٤٠٩)', threw && threw.message);
}
// ٦) تسجيل التنزيل
{
  const db = fakeDb();
  O.buildRegion('alex', {}, dep(db, { build: () => Buffer.from('y'.repeat(2048)) }));
  const r = O.record('DR-1', 'PK-ALEX-1', 2048, '41.0.0.1', dep(db));
  eq(db._t.offline_downloads.length, 1, '١٧) التنزيل اتسجل');
  eq(r.driver, 'DR-1', '١٨) السواق مسجل');
  eq(r.bytes, 2048, '١٩) الحجم مسجل');
}

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
