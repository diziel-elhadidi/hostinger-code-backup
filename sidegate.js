'use strict';
// sidegate.js — الشاشات المسموحة لأنواع الحسابات الطرفية، من الداتا مش من الدور.
// 2026-12-30 (قرار محمد عبر main): كل حسابات المالك/الوكيل/السواق على برود role='portal' أو 'driver'،
//   وقوايم البوابة في server.js كانت بتقفل شاشاتهم قبل ما الطلب يوصل للموديول.
// القاعدة: النوع بيتحدد من الداتا (صفوف الربط)، والشاشة المسموحة من خريطة واحدة هنا.
// مفيش أي توسيع لدور ستاف: الخريطة دي للأنواع الطرفية بس.
const D = require('./db');

const P = (u) => String((u && (u.party || u.client)) || '').trim();

function has(table, where, val) {
  if (!val) return false;
  try { return !!D.db.prepare(`SELECT 1 AS x FROM ${table} WHERE ${where}=? LIMIT 1`).get(val); } catch (e) { return false; }
}

// الأنواع — كلها من الداتا
function kindOf(u) {
  if (!u) return null;
  const p = P(u);
  if (!p) return null;
  // مالك: ربط عربيات نشط، وإلا طرف OW-%
  try { if (D.db.prepare("SELECT 1 AS x FROM truck_owner_links WHERE owner_party=? AND status='نشط' LIMIT 1").get(p)) return 'owner'; } catch (e) { }
  if (/^OW-/i.test(p) && has('parties', 'code', p)) return 'owner';
  // وكيل: صف في agents بطرفه أو بحسابه
  try { if (D.db.prepare("SELECT 1 AS x FROM agents WHERE own_party=? OR user_id=? LIMIT 1").get(p, u.id || -1)) return 'agent'; } catch (e) { }
  // سواق: صف في drivers بكوده أو بحسابه
  try { if (D.db.prepare("SELECT 1 AS x FROM drivers WHERE code=? OR user_id=? LIMIT 1").get(p, u.id || -1)) return 'driver'; } catch (e) { }
  // عميل / مورد من نوع الطرف
  try {
    const row = D.db.prepare('SELECT type FROM parties WHERE code=?').get(p);
    if (row) { const t = String(row.type || ''); if (/عميل/.test(t)) return 'client'; if (/مورد|ورش/.test(t)) return 'supplier'; }
  } catch (e) { }
  if (/^CD-/i.test(p)) return 'client';
  if (/^SP-/i.test(p)) return 'supplier';
  return null;
}

// خريطة: شاشة (p[0]) → الأنواع المسموحة
const MAP = {
  'maint-orders': ['owner', 'agent'],
  'truck-maint': ['owner', 'driver'],
  'workshop-quotes': ['owner', 'supplier'],
  'workorders': ['owner'],
  'insure-renewals': ['owner'],
  'truck-money': ['owner', 'agent'],
  // OWNER-SELF-TRUCK (١ يناير ٢٠٢٧): صور العربية بالزوايا — المالك يرفعها لعربيته.
  //   الحارس الحقيقي جوه truckphotos.js (canUpload = ملكية الوحدة أو ستاف)، فالخريطة هنا بتفتح الشاشة بس.
  'truck-photos': ['owner'],
  'agent-wa': ['agent'],
  'operations': ['driver'],
  'doc-view': ['driver', 'client'],
  'portal': ['client'],
  'requests': ['client'],
  'offers': ['client'],
};

function allow(screen, u) {
  const k = kindOf(u);
  if (!k) return false;
  const list = MAP[String(screen || '')];
  return !!list && list.includes(k);
}

module.exports = { kindOf, allow, MAP, P };
