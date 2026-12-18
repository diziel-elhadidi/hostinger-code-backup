'use strict';
// أزرار واتساب/اتصال للموظفين (قرار محمد 64621500): الموظف (admin / executive / operations) يتواصل مع العميل والسائق وصاحب العربية والوكيل
// من شاشة الطلب ومن سجل المستخدم. كل ضغطة بتتسجل في audit: من، مين، إمتى (at)، أي قناة، من أي شاشة. الرقم بيتجاب من السيرفر ومش من المتصفح.
const D = require('./db');
const ROLES = ['admin', 'executive', 'operations'];
const one = (sql, ...a) => { try { return D.db.prepare(sql).get(...a) || null; } catch { return null; } };
const party = (code) => code ? one('SELECT code,name,type,phone,phone2 FROM parties WHERE code=?', code) : null;   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — وليس قائمة ولا عدّادًا
const KIND = { 'عميل مباشر': 'عميل', 'عميل باطن': 'عميل', 'مورد': 'مورد', 'بروكر': 'بروكر', 'مالك فرد': 'صاحب عربية' };
const mk = (ent, kind, r) => r ? { entity: ent, code: r.code, kind, name: r.name || r.code, phone: String(r.phone || r.phone2 || '').trim() } : null;
function targets(entity, code) {
  if (entity === 'parties') { const p = party(code); return p ? [mk('parties', KIND[p.type] || 'طرف', p)] : null; }
  if (entity === 'drivers') { const r = one('SELECT code,name,phone,phone2 FROM drivers WHERE code=?', code); return r ? [mk('drivers', 'سائق', r)] : null; }
  if (entity === 'agents') { const r = one('SELECT code,name,phone FROM agents WHERE code=?', code); return r ? [mk('agents', 'وكيل', r)] : null; }
  if (entity === 'operations') {
    const o = one('SELECT code,offer,driver,broker,supplier_snap,owner1_snap,owner2_snap FROM operations WHERE code=?' + D.noTest('operations'), code); if (!o) return null;
    const of = o.offer ? one('SELECT client FROM offers WHERE code=?', o.offer) : null; const out = [];
    if (of && of.client) out.push(mk('parties', 'عميل', party(of.client)));
    const dr = o.driver ? one('SELECT code,name,phone,phone2 FROM drivers WHERE code=?', o.driver) : null; out.push(mk('drivers', 'سائق', dr));
    for (const [k, c] of [['صاحب عربية', o.owner1_snap], ['صاحب عربية', o.owner2_snap], ['مورد', o.supplier_snap], ['بروكر', o.broker]]) { if (c && !out.some(x => x && x.code === c)) out.push(mk('parties', k, party(c))); }
    return out.filter(Boolean);
  }
  return null;
}
async function route({ req, res, p, method, u, send, readBody, bad, forbid }) {
  if (p[0] === 'contacts' && p[1] && p[2] && method === 'GET') {
    if (!ROLES.includes(u.role)) throw forbid('أزرار التواصل للموظفين فقط');
    const t = targets(p[1], p[2]); if (!t) throw bad('غير موجود');
    send(res, 200, { targets: t }); return true;
  }
  if (p[0] === 'contact-log' && method === 'POST') {
    if (!ROLES.includes(u.role)) throw forbid('أزرار التواصل للموظفين فقط');
    const b = await readBody(req, 4000); const ch = b.channel === 'call' ? 'call' : b.channel === 'whatsapp' ? 'whatsapp' : null; if (!ch) throw bad('قناة غير صحيحة');
    const ent = ['parties', 'drivers', 'agents'].includes(b.entity) ? b.entity : null; if (!ent || !b.code) throw bad('الطرف غير محدد');
    const t = targets(ent, String(b.code).slice(0, 40)); if (!t || !t[0]) throw bad('الطرف غير موجود');
    const screen = String(b.screen || '').slice(0, 60), op = b.op ? String(b.op).slice(0, 40) : null;
    D.audit(u.username, 'contact_' + ch, ent, t[0].code, { target: t[0].name, kind: t[0].kind, channel: ch, screen, operation: op, phone_tail: t[0].phone.slice(-3) });
    send(res, 200, { ok: true }); return true;
  }
  return false;
}
module.exports = { route, ROLES };
