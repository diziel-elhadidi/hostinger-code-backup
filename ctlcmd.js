'use strict';
// سطر أوامر غرفة محمد — طبقة النوايا: تفهم الأمر بالعربي، تعرض سطر تأكيد واحد، وتنفّذ.
// قواعد: أي أمر يغيّر شيئًا يُسجَّل في التدقيق **قبل** التنفيذ. القراءة فقط ترجع بيانات فورًا.
const D = require('./db');
const AP = require('./approve');
const QT = require('./quotes');
const DF = require('./deficit');
const TR = require('./track');
const AS = require('./assist');

const norm = (s) => String(s || '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[\u064B-\u0652\u0640]/g, '').replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)))
  .replace(/\s+/g, ' ').trim().toLowerCase();
const has = (n, ...ws) => ws.some((w) => n.includes(w));

function parse(text) {
  const n = norm(text);
  if (!n) return { intent: 'none' };
  if (has(n, 'عرض سعر', 'سعر للعميل', 'تسعير', 'عرضسعر')) return { intent: 'quote' };
  if (has(n, 'نسخه احتياطيه', 'نسخه احتياطى', 'باك اب', 'backup')) return { intent: 'backup' };
  if (has(n, 'متاخر', 'تحصيل', 'مديونيه', 'مستحقات')) return { intent: 'late' };
  if (has(n, 'عربيات', 'شاحنات', 'على الطريق', 'أين الشاحن', 'التراك')) return { intent: 'trucks' };
  if (has(n, 'مستني', 'يحتاج قرارًا', 'موافقات', 'معلق', 'مستنيه')) return { intent: 'waiting' };
  return { intent: 'ask' };
}

function num(x) { return x == null || x === '' ? '—' : String(x); }

function pendingDevices() {
  try { return D.db.prepare("SELECT COUNT(*) c FROM registered_devices WHERE status='pending'").get().c; } catch (e) { return null; }
}

function waiting(u) {
  const lines = [];
  let approvals = null, quotes = null, devices = pendingDevices();
  try { approvals = AP.count(u); } catch (e) { approvals = null; }
  try { const q = QT.count(u); quotes = typeof q === 'number' ? q : (q && (q.count != null ? q.count : null)); } catch (e) { quotes = null; }
  if (approvals != null) lines.push(num(approvals) + ' موافقة مستنية (تسجيلات وطلبات)');
  if (devices != null) lines.push(num(devices) + ' جهاز مستني موافقة على الدخول');
  if (quotes != null) lines.push(num(quotes) + ' عرض سعر مستني رد الموردين');
  return { title: 'مستني منك', lines: lines.length ? lines : ['لا يوجد شيء في انتظارك الآن'] };
}

function late(u) {
  let col = null;
  try { col = DF.collection(u); } catch (e) { col = null; }
  const t = (col && (col.totals || col.counts)) || {};
  const lines = [];
  if (t.total != null) lines.push('مستحق تحصيله: ' + Number(t.total).toLocaleString('en-US') + ' ج.م');
  if (t.overdue != null) lines.push('متأخرات: ' + Number(t.overdue).toLocaleString('en-US') + ' ج.م');
  if (t.clients != null) lines.push('عملاء عليهم متأخر: ' + num(t.clients));
  const rows = (col && (col.rows || col.clients || [])) || [];
  const top = rows.filter((r) => r && (r.overdue || r.over || r.late)).slice(0, 5);
  for (const r of top) lines.push('· ' + String(r.name || r.party || r.client || '—') + ' — ' + Number(r.overdue || r.over || r.late).toLocaleString('en-US'));
  return { title: 'التحصيل والمتأخرات', lines: lines.length ? lines : ['لا توجد بيانات تحصيل متاحة لهذا الحساب'] };
}

function trucks() {
  // ملاحظة: track.live() يعمل على عملية واحدة، لا دالة تجلب القائمة كلها من الموديول
  return { title: 'العربيات على الطريق', lines: ['القائمة غير موصولة بسطر الأوامر بعد — وشاشة التتبع (#/tracking) فيها الرحلات المفتوحة'] };
}

// استخراج أطراف الأمر: العميل + من/إلى + الوزن (بيتعامل مع «القاهرة–الإسكندرية» و«من القاهرة إلى الإسكندرية»)
function quoteFields(text) {
  const raw = String(text || '').replace(/[\u2013\u2014]/g, '-');
  const tons = raw.match(/(\d+(?:[.,]\d+)?)\s*(?:طن|tons?)/i);
  const noTons = raw.replace(/(\d+(?:[.,]\d+)?)\s*(?:طن|tons?)/gi, ' ').replace(/\s+/g, ' ');
  const clientM = noTons.match(/(?:للعميل|لعميل|العميل)\s+([^\n,،]+?)(?=\s+(?:نقل|من)(?:\s|$))/);
  const client = clientM ? clientM[1].trim() : '';
  const afterN = (noTons.split(/\sنقل\s/)[1] || '').trim();
  const src = afterN || noTons;
  let from = '', to = '';
  const dash = src.match(/([^\s-]+(?:\s+[^\s-]+){0,2})\s*-\s*([^\s-]+(?:\s+[^\s-]+){0,2})/);
  const ft = src.match(/(?:من\s+)?([^\s]+(?:\s+[^\s]+){0,2})\s+(?:الي|إلى|ل)\s+([^\s]+(?:\s+[^\s]+){0,2})/);
  if (dash) { from = dash[1].trim(); to = dash[2].trim(); }
  else if (ft) { from = ft[1].trim(); to = ft[2].trim(); }
  return { client, from, to, tons: tons ? tons[1] : '' };
}

function preview(u, text) {
  const p = parse(text);
  if (p.intent === 'none') return { text, intent: 'none', kind: 'answer', title: 'اكتب أمرك', lines: ['مثال: اعمل عرض سعر للعميل عسكر نقل القاهرة–الإسكندرية'] };
  if (p.intent === 'waiting') return Object.assign({ text, intent: 'waiting', kind: 'query' }, waiting(u));
  if (p.intent === 'late') return Object.assign({ text, intent: 'late', kind: 'query' }, late(u));
  if (p.intent === 'trucks') return Object.assign({ text, intent: 'trucks', kind: 'query' }, trucks());
  if (p.intent === 'quote') {
    const f = quoteFields(text);
    const lines = ['العميل: ' + (f.client || '—'), 'من: ' + (f.from || '—') + '  → إلى: ' + (f.to || '—')];
    if (f.tons) lines.push('الوزن: ' + f.tons + ' طن');
    return { text, intent: 'quote', kind: 'action', title: 'عرض سعر', lines, fields: f, action: { id: 'quote.create', label: 'نفّذ وابعت', ready: false, reason: 'الربط بمسار العروض لا يزال — يحتاج رقم الطلب والسعر من /api/pricing' } };
  }
  if (p.intent === 'backup') {
    return { text, intent: 'backup', kind: 'action', title: 'نسخة احتياطية', lines: ['نسخة مشفرة للمالك — بتتسجل في التدقيق'], action: { id: 'backup.now', label: 'اعمل النسخة', ready: false, reason: 'محتاج كلمة مرور الحساب من شاشة التخزين' } };
  }
  // ليس أمرًا معروفًا: اسأل المساعد
  let a = null;
  try { a = AS.ask(AS.ctxOf(u, {}), String(text).slice(0, 200)); } catch (e) { a = null; }
  const lines = [];
  if (a) {
    for (const q of (a.questions || []).slice(0, 3)) lines.push('· ' + q.q);
    for (const r of (a.results || []).slice(0, 4)) lines.push('· ' + String(r.title || r.label || r.ref || ''));
  }
  return { text, intent: 'ask', kind: 'answer', title: 'ليس أمرًا معروفًا — أقرب شيء لدي', lines: lines.length ? lines : ['لم أجد شيئًا بهذا الكلام'] };
}

function run(u, text, confirm) {
  const out = preview(u, text);
  if (out.kind !== 'action' || !confirm) return out;
  // أي أمر يغيّر شيئًا: التدقيق أولًا
  try { D.audit(u.username, 'ctl_cmd', 'aihq', out.action.id, { text: String(text).slice(0, 200), confirmed: true }); } catch (e) { return Object.assign(out, { ok: false, error: 'تعذّر التسجيل في التدقيق — لن أنفّذ: ' + (e && e.message) }); }
  if (!out.action.ready) return Object.assign(out, { ok: false, error: 'سُجّل في التدقيق، لكن الأمر غير موصول بعد: ' + (out.action.reason || '') });
  return Object.assign(out, { ok: false, error: 'لا يوجد منفّذ متاح لهذا الأمر في هذه النسخة' });
}

module.exports = { parse, preview, run, norm };
