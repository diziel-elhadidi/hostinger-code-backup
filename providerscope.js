'use strict';
// providerscope.js — ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): «مزود الخدمة» دور مستقل، مش مورد ناقل.
//
// المشكلة اللي الملف ده بيقفلها:
//   مزود الخدمة متسجل كطرف type='مورد' وsupplier_class='خدمة'، فكان بيرث صف المورد كامل في partyroles
//   (quote · fleet · fuel_wallet · approve_shipment · accountant · finance_read) — يعني مزود قطع غيار
//   يقدر يوافق على شحنة ويشوف ماليات، وسوق النقل كان بيوصلّه طلبات عروض سعر نقل.
//
// القاعدة هنا:
//   • صلاحيات مزود الخدمة في partyroles.js: أقل ما يمكن — يشوف عربياته المربوطة وطلباته وكشفه هو.
//   • علاقة «مزود ↔ عربية» مش في trucks.supplier (العمود ده للمورد الناقل) — ليها جدول ربط واحد:
//     provider_truck_links. وكل مسار بوابة بيسأل «العربية دي بتاعت الطرف ده؟» لازم يمر من truckInScope.
//   • المورد الناقل والمالك سلوكهم زي ما هو بالحرف (عمود trucks.supplier و linking.ownsTruck).
//
// صفر requires وقت التحميل: قاعدة البيانات بتتطلب أول استخدام بس، عشان الملف يتقرا ويتقاس لوحده.

const PROVIDER_CLASS = 'خدمة';

let _db = null;
const DB = () => { if (!_db) _db = require('./db').db; return _db; };

// ---- تمييز الدور من صف الطرف ----
const isServiceProvider = (p) => !!p && String(p.supplier_class == null ? '' : p.supplier_class).trim() === PROVIDER_CLASS;
// المورد الناقل: نوعه «مورد» ومش مزود خدمة. ده اللي بيدخل سوق النقل وبياخد صلاحيات المورد.
const isCarrierSupplier = (p) => !!p && String(p.type == null ? '' : p.type).trim() === 'مورد' && !isServiceProvider(p);

// ---- جدول الربط ----
let ready = false;
function ensure() {
  if (ready) return;
  DB().exec(`CREATE TABLE IF NOT EXISTS provider_truck_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT, provider_party TEXT NOT NULL, truck TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'مربوط', note TEXT,
    created_at TEXT, created_by TEXT, ended_at TEXT, ended_by TEXT, is_test INTEGER NOT NULL DEFAULT 0)`);
  DB().exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_provider_truck ON provider_truck_links(provider_party, truck)');
  ready = true;
}

// عربيات مزود الخدمة المربوطة (مصدر واحد — نفس فكرة ownerTruckSet في linking.js)
function providerTruckSet(providerParty) {
  const p = String(providerParty == null ? '' : providerParty).trim(); const out = new Set();
  if (!p) return out;
  try { ensure(); for (const r of DB().prepare("SELECT truck FROM provider_truck_links WHERE provider_party=? AND status='مربوط'").all(p)) if (r && r.truck) out.add(String(r.truck)); } catch (e) {}
  return out;
}

function providerOwnsTruck(truck, providerParty) {
  const p = String(providerParty == null ? '' : providerParty).trim();
  const k = String((truck && truck.code) || truck || '').trim();
  if (!p || !k) return false;
  try { ensure(); return !!DB().prepare("SELECT 1 FROM provider_truck_links WHERE truck=? AND provider_party=? AND status='مربوط' LIMIT 1").get(k, p); } catch (e) { return false; }
}

// ربط/فك ربط (بيفضل استدعاء صريح من شاشة الإدارة — مفيش ربط تلقائي)
function link(providerParty, truck, by, note) {
  const p = String(providerParty == null ? '' : providerParty).trim();
  const k = String((truck && truck.code) || truck || '').trim();
  if (!p || !k) throw Object.assign(new Error('ربط مزود الخدمة محتاج كود المزود وكود العربية'), { status: 400 });
  ensure();
  const D = require('./db'); const now = D.now ? D.now() : new Date().toISOString();
  DB().prepare("INSERT INTO provider_truck_links(provider_party,truck,status,note,created_at,created_by) VALUES(?,?,'مربوط',?,?,?) ON CONFLICT(provider_party,truck) DO UPDATE SET status='مربوط', ended_at=NULL, ended_by=NULL").run(p, k, String(note || ''), now, String(by || ''));
  try { D.audit(by, 'provider_truck_link', 'provider_truck_links', p + '|' + k, { provider: p, truck: k, note: String(note || '') }); } catch (e) {}
  try { D.bump && D.bump(); } catch (e) {}
  return { provider: p, truck: k, status: 'مربوط' };
}

function unlink(providerParty, truck, by, reason) {
  const p = String(providerParty == null ? '' : providerParty).trim();
  const k = String((truck && truck.code) || truck || '').trim();
  if (!p || !k) throw Object.assign(new Error('فك الربط محتاج كود المزود وكود العربية'), { status: 400 });
  ensure();
  const D = require('./db'); const now = D.now ? D.now() : new Date().toISOString();
  DB().prepare("UPDATE provider_truck_links SET status='منتهي', ended_at=?, ended_by=?, note=COALESCE(?,note) WHERE provider_party=? AND truck=? AND status='مربوط'").run(now, String(by || ''), String(reason || '') || null, p, k);
  try { D.audit(by, 'provider_truck_unlink', 'provider_truck_links', p + '|' + k, { provider: p, truck: k, reason: String(reason || '') }); } catch (e) {}
  try { D.bump && D.bump(); } catch (e) {}
  return { provider: p, truck: k, status: 'منتهي' };
}

// ---- نطاق العربية حسب الدور ----
// kind: 'supplier' (ناقل) · 'service_provider' · 'owner'. ownerSet اختياري (linking.ownerTruckSet)
// عشان الشاشات اللي بتحسبه مرة واحدة متكررش القراءة لكل عربية.
function truckInScope(kind, party, truck, ownerSet) {
  if (!truck || !party) return false;
  const code = String((truck && truck.code) || truck || '').trim();
  if (!code) return false;
  const own = String(party.code == null ? '' : party.code).trim();
  if (!own) return false;
  if (kind === 'service_provider') return providerOwnsTruck(code, own);
  if (kind === 'supplier') return String((typeof truck === 'object' && truck.supplier) || '').trim() === own;
  if (kind === 'owner') {
    if (ownerSet && ownerSet.has && ownerSet.has(code)) return true;
    try { return require('./linking').ownsTruck(code, own); } catch (e) { return false; }
  }
  return false;
}

function trucksInScope(c, kind, party, ownerSet) {
  const all = (c && c.R && c.R.trucks) || [];
  if (!party) return [];
  if (kind === 'service_provider') { const s = providerTruckSet(party.code); return all.filter((t) => s.has(String(t && t.code))); }
  return all.filter((t) => truckInScope(kind, party, t, ownerSet));
}

module.exports = { PROVIDER_CLASS, isServiceProvider, isCarrierSupplier, ensure, providerTruckSet, providerOwnsTruck, truckInScope, trucksInScope, link, unlink };
