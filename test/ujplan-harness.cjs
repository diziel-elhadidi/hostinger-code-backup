'use strict';
// حَمالة اختبارات موديول خطط النقل (UJ-PLAN-*) — قاعدة في الميموري وتبعيات بديلة، من غير سيرفر.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
// DOCS-GATE (٣١ ديسمبر ٢٠٢٦): transportplans.orderPlan بقى بينادي reqquote.assertClientDocs مباشرة
// (TRIP-01 — «اطلب بضغطة» كان بيتخطى بوابة أوراق العميل)، والبوابة بتقرا قاعدة التطبيق الحقيقية
// مش قاعدة الحَمالة في الميموري. فبنستبدلها هنا بستَب بيسمح — البوابة نفسها ليها تيستاتها
// (trip01-new-order · DEF-337 · ujv-split) ودي اختبارات منطق الخطط مش اختبارات البوابة.
const _rqPath = require.resolve(path.join(__dirname, '..', 'reqquote'));
if (!require.cache[_rqPath]) require.cache[_rqPath] = { id: _rqPath, filename: _rqPath, loaded: true, exports: { assertClientDocs: () => true } };
const TP = require(path.join(__dirname, '..', 'transportplans'));
const truckcap = require(path.join(__dirname, '..', 'truckcap'));

let pass = 0, fail = 0;
function ok(cond, name, extra) { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); } }
function throws(fn, name) { try { fn(); fail++; console.log('✗ ' + name + ' — مفيش رفض'); } catch (e) { pass++; console.log('✓ ' + name + ' (' + e.message + ')'); } }
function finish() { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(fail ? 1 : 0); }

function boot(extra) {
  const db = new DatabaseSync(':memory:');
  const clock = { t: '2026-12-20T09:00:00Z' };
  const audited = []; const offers = []; let seq = 0;
  db.exec("CREATE TABLE price_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, side TEXT, kind TEXT, party TEXT, party_name TEXT, offer TEXT, ref TEXT, from_place TEXT, to_place TEXT, cargo TEXT, tons REAL, trucks INTEGER, price REAL, basis TEXT, per_truck REAL, per_ton REAL, via TEXT, by TEXT, final INTEGER, currency TEXT)");
  db.exec("CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, client TEXT, from_place TEXT, to_place TEXT, cargo TEXT, truck_type TEXT, tons REAL, trucks_needed INTEGER, status TEXT, source TEXT, notes TEXT, date TEXT, plan_id INTEGER)");
  db.exec("CREATE TABLE client_contracts (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT, kind TEXT, trucks_count INTEGER, truck_type TEXT, duration TEXT, from_place TEXT, to_place TEXT, cargo TEXT, quantities TEXT, company TEXT, notes TEXT, status TEXT, price REAL, price_cur TEXT, price_note TEXT, price_by TEXT, price_at TEXT, created_at TEXT)");
  const pricing = {
    get: () => ({ enabled: true }),
    quote: (cfg, input) => { if (!input.tons || !input.from || !input.to) throw new Error('ناقص'); if (extra && extra.onRequest) return { on_request: true, label: 'معاينة', price: null }; return { price: Math.round(input.tons * 100), per_ton: 100, km: 220 }; },
    distance: () => ({ km: 220, exact: true }),
  };
  const settings = (extra && extra.settings) || { lists: { truck_types: ['تريلا ستارة', 'جامبو', 'فرداني', 'دينا'], permit_options: ['لا تصاريح', 'مطلوب تصريح نقل', 'مطلوب تصريح ميناء', 'مطلوب تصريح مصنع'] } };
  const p = TP.create({
    db, now: () => clock.t, settings: () => settings,
    saveSetting: (k, v) => { settings[k] = v; },
    audit: (by, action, entity, id, detail) => audited.push({ by, action, id, detail }),
    pricing, truckcap,
    // حَمالة على قاعدة في الميموري: البوابة الحقيقية بتقرا قاعدة التطبيق، فبنجرّب بوابتنا هنا
    guard: () => ({ ok: true }),
    insertOffer: (row, by) => {
      const code = 'OF' + (++seq); offers.push(row);
      db.prepare('INSERT INTO offers (code,client,from_place,to_place,cargo,truck_type,tons,trucks_needed,status,source,notes,date,plan_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(code, row.client, row.from_place, row.to_place, row.cargo, row.truck_type, row.tons, row.trucks_needed, row.status, row.source, row.notes, row.date, row.plan_id);
      return code;
    },
  });
  p.ensure();
  return { p, db, clock, audited, offers, settings };
}

const PLAN = { from_place: 'العاشر من رمضان', to_place: 'الإسكندرية', tons: 20, truck_type: 'تريلا ستارة', cargo_type: 'جاف' };

module.exports = { boot, ok, throws, finish, PLAN, truckcap, TP };
