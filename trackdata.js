'use strict';
// trackdata.js — بيانات الخط الزمني للعميل (UJ-TRACK-CLIENT-ONE-TIMELINE)
// الحجب في **بناء الرد** مش في الشاشة: رقم اللوحة مش بيتحط في الرد قبل «تم الاتفاق».
const AGREED = ['تم الاتفاق', 'مقفول', 'مقفلة مالياً', 'تم التسليم'];
function isAgreed(offer) { return AGREED.indexOf(String((offer && offer.status) || '').trim()) >= 0; }
function timeline(offer, ops, opts) {
  const o = offer || {}; const o2 = opts || {};
  const agreed = o2.agreed === true || isAgreed(o);
  const list = Array.isArray(ops) ? ops.filter(Boolean) : [];
  const withTruck = list.filter((x) => String(x.truck || '').trim());
  const first = withTruck[0] || null;
  const at = (x) => (x && (x.at || x.start_date || x.updated_at)) || null;
  const findSt = (st) => list.find((x) => String(x.status || '') === st) || null;
  const stages = [];
  stages.push({ key: 'created', at: o.created_at || o.date || null, note: o.channel ? ('طلب من ' + o.channel) : '' });
  stages.push({ key: 'review', at: o.approved_at || null });
  stages.push({ key: 'quote', at: o.price_at || null, note: o.price != null ? ('السعر ' + o.price) : '' });
  if (first) {
    const note = (agreed && first.plate) ? ('عربية ' + first.plate) : (o2.anon_label || 'عربية مخصّصة');
    stages.push({ key: 'assign', at: at(first), note });
  } else stages.push({ key: 'assign', at: null });
  stages.push({ key: 'load', at: at(findSt('تم التحميل')) });
  stages.push({ key: 'deliver', at: at(findSt('تم التسليم')) });
  stages.push({ key: 'close', at: at(findSt('مقفلة مالياً')) });
  const current = (stages.filter((s) => s.at).pop() || {}).key || 'created';
  const out = { code: o.code || '', status: o.status || '', agreed, current, stages };
  if (!agreed) out.stages = out.stages.map((s) => { const c = Object.assign({}, s); delete c.plate; return c; });
  return out;
}
module.exports = { timeline, isAgreed, AGREED };
