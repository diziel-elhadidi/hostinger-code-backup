'use strict';
// صفحة طلب عرض السعر من إيميلات الحملة (/quote): زرار (اطلب عرض سعر) في الإيميل بيفتحها بكود العميل المحتمل.
// الطلب يُسجل تحديثًا على العميل المحتمل نفسه (أو العميل إن كان قد تحول)، وإن لم يوجد كود يُنشأ عميل محتمل جديد بوسم الحملة.
// الصفحة لا تعرض أي بيانات من النظام: اسم الشركة في الفورم يأتي من الرابط نفسه، فلا يمكن لأحد معرفة بيانات عميل من كوده.
//   POST /api/quote-request  { c, n, name, phone, from, to, cargo, trucks, date, note, src, website(فخ للروبوتات) }
const D = require('./db');
const M = require('./meta');

const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const hits = new Map();
function limited(ip) { const now = Math.floor(Date.now() / 600000); const h = hits.get(ip); if (!h || h[0] !== now) { hits.set(ip, [now, 1]); if (hits.size > 5000) hits.clear(); return false; } h[1]++; return h[1] > 5; }   // 5 طلبات لكل جهاز كل 10 دقايق
const SRC = 'حملة إيميل', TAG = 'حملة المصانع';

async function route({ req, res, p, method, send, readBody, bad, forbid, ip }) {
  if (p[0] !== 'quote-request' || method !== 'POST') return false;
  if (req.headers['x-requested-with'] !== 'app') throw forbid('طلب غير صالح');
  const b = await readBody(req, 20000); if (b.website) return send(res, 200, { ok: true }), true;   // خانة مخفية: إن امتلأت فهو روبوت
  if (limited(ip)) throw bad('طلبات كتير من نفس الجهاز، جرّب بعد شوية أو كلّمنا على الواتساب 01000192313');
  const name = clean(b.name).slice(0, 100), phone = clean(b.phone).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\d+]/g, '').slice(0, 20);
  if (name.length < 2) throw bad('اكتب اسم الشركة أو اسمك');
  if (phone.replace(/\D/g, '').length < 8) throw bad('اكتب رقم موبايل صحيح');
  const f = (k, n) => clean(b[k]).slice(0, n);
  const extra = [['من', f('from', 80)], ['إلى', f('to', 80)], ['البضاعة', f('cargo', 120)], ['عدد العربيات', f('trucks', 10)], ['التأمين', f('ins', 20)], ['الميعاد', f('date', 40)], ['ملاحظات', f('note', 600)]].filter(([, v]) => v);
  const body = ['📩 طلب عرض سعر من إيميل الحملة', `الاسم: ${name}`, `الموبايل: ${phone}`].concat(extra.map(([k, v]) => `${k}: ${v}`)).join('\n');
  const code0 = /^LD-\d{1,6}$/.test(String(b.c || '')) ? b.c : null; const ld = code0 ? D.getRow('leads', code0) : null;
  let ref, url;
  D.tx(() => {
    if (ld) {
      ref = ld.client ? ['parties', ld.client] : ['leads', ld.code];
      D.db.prepare('INSERT INTO comments(ref_e,ref_code,body,created_at,created_by_id,created_by) VALUES(?,?,?,?,?,?)').run(ref[0], ref[1], body, new Date().toISOString(), null, 'نموذج طلب عرض السعر');
      D.bump();
    } else {
      const ls = D.getSettings().lists || {}; const src = (ls.lead_sources || M.DEFAULT_LISTS.lead_sources || []).includes(SRC) ? SRC : 'الموقع';
      const adm = D.db.prepare("SELECT employee FROM users WHERE active=1 AND role='admin' AND employee IS NOT NULL ORDER BY id LIMIT 1").get();   // الطلب الجديد بيتسجّل على الأدمن، والإشعار للأدمن بس
      const code = D.insert('leads', { name, contact: name, phone, stage: 'جديدة', source: src, sales_emp: adm ? adm.employee : null, tag: (ls.lead_tags || []).includes(TAG) ? TAG : null, notes: body }, 'نموذج طلب عرض السعر');
      ref = ['leads', code];
    }
  });
  url = ref[0] === 'leads' ? '/staff/#/leads/' + ref[1] : '/staff/#/party/' + ref[1];
  try {
    const N = require('./notify');
    const to = N.staffExact(['admin']);   // طلبات الصفحة بتروح للأدمن على طول
    N.safe(() => N.notify(to.length ? to : N.staff(['admin', 'executive']), { title: '📩 طلب عرض سعر من الإيميل', body: `${name} · ${phone}${extra.length ? ' · ' + extra.slice(0, 3).map(([, v]) => v).join(' ← ') : ''}`, url, tag: 'qr-' + ref[1] }));
  } catch {}
  try { require('./site').bump('quote_email'); } catch {}
  return send(res, 200, { ok: true }), true;
}
module.exports = { route };
