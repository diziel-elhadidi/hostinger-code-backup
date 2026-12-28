'use strict';
// ============================================================================
// notifbell.js — جرس العميل (بند 2653 CLIENT-BELL-NOTIFS)
//
// خمسة أنواع إشعار للعميل، كل واحد ليه عنوان ورابط صفحته بالكود (`ref_code`):
//   بوليصات · موافقة عربية · موافقة إقفال · مستند ناقص · عرض بيخلص
// كل نوع بيمر على `notify()` الموجود (بيسجّل في notifications + يبعت للجهاز)،
// والعدّاد بيتقاس من `notifications` نفسه (غير مقروء) — مفيش رقم مخترع.
// ============================================================================
const D = require('./db');

const TYPES = {
  bol: { kind: 'bol', label: 'بوليصة جديدة', url: (code) => '/client/#/bol/' + String(code || '') },
  truck: { kind: 'truck_approval', label: 'موافقة على العربية', url: (code) => '/client/#/shipment/' + String(code || '') },
  close: { kind: 'close_approval', label: 'موافقة على الإقفال', url: (code) => '/client/#/shipment/' + String(code || '') },
  docs: { kind: 'doc_missing', label: 'مستند ناقص', url: () => '/client/#/documents' },
  quote: { kind: 'quote_expiring', label: 'عرض سعر بيخلص', url: (code) => '/client/#/request/' + String(code || '') },
};

function recipients(partyCode) {
  try { return require('./notify').party(partyCode) || []; } catch (e) { return []; }
}

// يبعت نوع واحد لعميل واحد. بيرجّع عدد اللي اتبعتلهم.
function emit(type, partyCode, o) {
  const t = TYPES[type]; if (!t) return 0;
  const ids = recipients(partyCode); if (!ids.length) return 0;
  const x = o || {};
  const ref = String(x.code || '');
  const n = {
    title: x.title || t.label,
    body: x.body || '',
    url: t.url(ref),
    kind: t.kind,
    ref_type: x.ref_type || (type === 'quote' ? 'offers' : type === 'docs' ? 'parties' : 'operations'),
    ref_code: ref || null,
    tag: t.kind + '-' + (ref || 'x'),
  };
  try { return require('./notify').notify(ids, n) || 0; } catch (e) { return 0; }
}

// ---------- الأنواع الخمسة ----------
// ١) بوليصة صادرة على العميل
function bolIssued(o) {
  const x = o || {};
  return emit('bol', x.client, { code: x.code, ref_type: 'bols', title: 'بوليصة جديدة على شحنتك',
    body: 'البوليصة ' + String(x.bol_no || x.code || '') + ' صدرت' + (x.op_code ? ' على النقلة ' + x.op_code : '') + '. افتحها للمراجعة.' });
}
// ٢) عربية مستنية موافقة العميل
function truckApprovalNeeded(o) {
  const x = o || {};
  return emit('truck', x.client, { code: x.code, title: 'عربية مستنية موافقتك',
    body: 'اتسندت عربية على النقلة ' + String(x.code || '') + '. راجع بياناتها ووافق أو اعترض.' });
}
// ٣) إقفال مستني موافقة العميل — النوع ده كان موجود في notify.js (CLOSE_PARTY) وبنوحّده هنا
function closeApprovalNeeded(o) {
  const x = o || {};
  return emit('close', x.client, { code: x.code, title: 'النقلة جاهزة للإقفال — محتاجة موافقتك',
    body: 'النقلة ' + String(x.code || '') + ' وصلت لمرحلة الإقفال. راجع الحساب ووافق.' });
}
// ٤) مستند ناقص عند العميل
function docMissing(partyCode, missing) {
  const list = Array.isArray(missing) ? missing : (missing ? [missing] : []);
  if (!list.length) return 0;
  return emit('docs', partyCode, { code: String(partyCode || ''), title: 'مستند ناقص على حسابك',
    body: 'محتاجين: ' + list.join(' · ') + '. ارفعهم من صفحة المستندات عشان تقدر تعمل طلب نقل.' });
}
// ٥) عرض سعر قرب يخلص
function quoteExpiring(o) {
  const x = o || {};
  return emit('quote', x.client, { code: x.code, title: 'عرض السعر بيخلص',
    body: 'عرض السعر على طلبك ' + String(x.code || '') + ' قرب ينتهي' + (x.days_left != null ? ' (باقي ' + x.days_left + ' يوم)' : '') + '. راجعه قبل ما يقفل.' });
}

// ---------- العدّاد ----------
// غير المقروء للعميل من جدول notifications نفسه. مفيش رقم مخترع ومفيش كاش.
function counter(userId) {
  try { return Number(D.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=? AND read_at IS NULL').get(+userId).c) || 0; } catch (e) { return 0; }
}
function items(userId, limit) {
  try {
    return D.db.prepare('SELECT id, title, body, url, kind, ref_type, ref_code, at, read_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT ?')
      .all(+userId, Math.min(200, Math.max(1, +limit || 50)));
  } catch (e) { return []; }
}

module.exports = { TYPES, emit, bolIssued, truckApprovalNeeded, closeApprovalNeeded, docMissing, quoteExpiring, counter, items };
