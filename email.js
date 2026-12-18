'use strict';
// إيميلات الموظفين: كل موظف بيبعت بإيميل الشركة الرسمي وReply-To بإيميله هو (users.email)، فالرد يوصل لصندوقه الشخصي مش لصندوق النظام.
// النظام ما بيقراش صناديق الموظفين (ده قرار أمان: مفيش باسوردات صناديق مخزّنة). كل رسالة بتتسجّل، وبتتحط في سجل التواصل، وممكن تعمل منها مهمة متابعة.
// التسويق: حد يومي لكل موظف، وقاعدة إلغاء اشتراك (رابط + List-Unsubscribe) وقايمة ممنوعين، ومفيش إرسال لعنوان ألغى.
const crypto = require('node:crypto');
const D = require('./db'); const M = require('./meta'); const ML = require('./mail');

const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const SENDERS = ['admin', 'executive', 'sales', 'operations', 'accountant'];
const BANNED = ['أسطول', 'عملائنا', 'أكتر من', 'الأول في', 'الأفضل', 'مضمون 100', 'مجاني تماماً'];   // ادعاءات ما نقدرش نثبتها: التسويق ما يقولهاش

// 2026-12-14: حارس النطاقات الميتة — أي إرسال لعنوان نطاقه ميت/مردود بيترفض ويتكتب في email_log بسببه
const DEAD_DEFAULT = ['test.diziel.app', 'ops.diziel.app', '_archived-test.diziel.app', '_archived-ops.diziel.app'];
const deadDomains = () => { try { const v = D.getSettings().dead_email_domains; return Array.isArray(v) && v.length ? v.map((x) => String(x || '').toLowerCase().trim()).filter(Boolean) : DEAD_DEFAULT; } catch (e) { return DEAD_DEFAULT; } };
const domainOf = (e) => { const x = String(e || '').toLowerCase().trim(); const i = x.lastIndexOf('@'); return i < 0 ? '' : x.slice(i + 1); };
function deadReason(email) { const d = domainOf(email); if (!d) return null; const hit = deadDomains().find((x) => d === x || d.endsWith('.' + x)); return hit ? ('نطاق ميت: ' + hit) : null; }
const DEFAULT_TEMPLATES = [
  { key: 'intro', title: 'تعريف بالخدمة', subject: 'ديزل لنقل البضائع: تعريف بالخدمة', body: 'السلام عليكم {name}،\n\nأنا {me} من {company}. ديزل منصة وساطة لنقل البضائع بين المدن في مصر، بنربط صاحب الشحنة بعربية مناسبة ونتابع الرحلة لحد التسليم.\n\nلو عندكم شحنات قريبة، ابعتولي من فين لفين ونوع البضاعة والوزن وأرجّع لكم بالسعر.\n\nتحياتي،\n{me}\n{phone}' },
  { key: 'followup', title: 'متابعة بعد مكالمة', subject: 'متابعة مكالمتنا', body: 'السلام عليكم {name}،\n\nشكراً لوقتك في المكالمة. بلخّص اللي اتكلمنا فيه وأنا في انتظار تفاصيل الشحنة (من فين لفين، نوع البضاعة، الوزن، الميعاد) عشان أبعت لكم السعر.\n\nتحياتي،\n{me}\n{phone}' },
  { key: 'quote_followup', title: 'متابعة عرض سعر', subject: 'بخصوص عرض السعر اللي بعتناه', body: 'السلام عليكم {name}،\n\nبرجع لحضرتك بخصوص عرض السعر اللي بعتناه. لو محتاجين تعديل في الميعاد أو الحمولة قولوا لي، أو لو العرض مناسب أبدأ في ترتيب العربية.\n\nتحياتي،\n{me}\n{phone}' },
  { key: 'thanks', title: 'شكر بعد التسليم', subject: 'شكراً لتعاملكم مع ديزل', body: 'السلام عليكم {name}،\n\nالشحنة اتسلمت. شكراً لتعاملكم معانا، وأي ملاحظة على الرحلة أنا موجود أسمعها وأعالجها.\n\nتحياتي،\n{me}\n{phone}' },
  { key: 'reactivate', title: 'عودة لعميل قديم', subject: 'محتاجين نقل قريب؟', body: 'السلام عليكم {name}،\n\nمن فترة ما اتعاملناش. لو عندكم نقل قريب ابعتوا لي التفاصيل وأرجّع لكم بالسعر في نفس اليوم.\n\nتحياتي،\n{me}\n{phone}' },
];
const templates = () => { const v = D.getSettings().email_templates; return Array.isArray(v) && v.length ? v : DEFAULT_TEMPLATES; };
const fill = (s, vars) => String(s || '').replace(/\{(\w+)\}/g, (m, k) => vars[k] !== undefined ? vars[k] : m);
const bannedIn = (text) => BANNED.filter(w => String(text).includes(w));

// ---------- إلغاء الاشتراك ----------
function secret() { let r = D.db.prepare("SELECT v FROM app_secrets WHERE k='unsub'").get(); if (!r) { const v = crypto.randomBytes(24).toString('hex'); D.db.prepare("INSERT OR IGNORE INTO app_secrets(k,v) VALUES('unsub',?)").run(v); r = { v }; } return r.v; }
const tokenOf = (email) => crypto.createHmac('sha256', secret()).update(String(email).toLowerCase()).digest('hex').slice(0, 24);
const optedOut = (email) => !!D.db.prepare('SELECT 1 FROM email_optout WHERE email=?').get(String(email).toLowerCase());
const siteUrl = () => ((ML.config() || {}).site_url || process.env.PUBLIC_URL || 'https://ops.diziel.app').replace(/\/+$/, '');
const unsubLink = (email) => `${siteUrl()}/api/unsub?e=${encodeURIComponent(email)}&t=${tokenOf(email)}`;
const footer = (email) => fill(D.getSettings().email_footer || 'لو مش عايز توصلك رسايل منّا تاني: {unsub}', { unsub: unsubLink(email) });

// ---------- الإرسال ----------
const MLG = require('./maillang');   // بند ٤٤٤: لغة إيميل العميل
const todayCount = (user) => D.db.prepare("SELECT COUNT(*) n FROM email_log WHERE by_user=? AND status='sent' AND substr(at,1,10)=?").get(user, new Date().toISOString().slice(0, 10)).n;
const limitOf = () => { const n = +D.getSettings().email_daily_limit; return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 50; };
async function sendAs({ u, to, subject, body, entity, ref, marketing, follow_up_days, bad }) {
  if (entity && ref && Object.prototype.hasOwnProperty.call(M.entities, entity) && D.isTestRow(entity, ref)) throw bad('السجل ده متوسم كبيانات اختبار، مينفعش يتبعت منه بريد أو حملة حقيقية.');   // حارس قبل الإرسال (PH-02-F04)
  const me = D.db.prepare('SELECT email, name, employee FROM users WHERE id=?').get(u.id); if (!me || !ML.EMAIL_RE.test(me.email || '')) throw bad('سجّل إيميلك في ملفك الأول (إدارة المستخدمين).');
  const em = clip(to, 120).toLowerCase(); if (!ML.EMAIL_RE.test(em)) throw bad('إيميل المستلم غير صحيح'); const sj = clip(subject, 150), bd = clip(body, 5000); if (sj.length < 3) throw bad('اكتب عنوان الرسالة'); if (bd.length < 5) throw bad('اكتب نص الرسالة');
  const _dead = deadReason(em); if (_dead) { try { D.db.prepare('INSERT INTO email_log(by_user,to_addr,subject,entity,ref,marketing,status,error,at) VALUES(?,?,?,?,?,?,?,?,?)').run(u.username, em, sj, entity || null, ref || null, marketing ? 1 : 0, 'blocked', _dead, new Date().toISOString()); } catch (e) {} throw bad('الرسالة ما اتبعتتش: ' + _dead + ' — العنوان على نطاق ميت أو مردود. صحّحه أو شيل النطاق من قايمة النطاقات الميتة في الإعدادات.'); }
  if (optedOut(em)) throw bad('العنوان ده ألغى الاشتراك ومينفعش نبعتله.'); if (todayCount(u.username) >= limitOf()) throw bad(`وصلت للحد اليومي (${limitOf()} رسالة).`);
  const bw = bannedIn(sj + ' ' + bd); if (bw.length && marketing) throw bad('النص فيه ادعاءات ما نقدرش نثبتها (' + bw.join('، ') + '). عدّله.');
  if (!ML.config()) throw bad('إيميل الشركة مش متظبط. مدير النظام يظبطه من الأتمتة.');
  const text = bd + (marketing ? '\n\n— — —\n' + footer(em) : ''); const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;font-size:15px;line-height:1.8;white-space:pre-wrap">${ML.render ? bd.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]) : bd}${marketing ? `<hr style="border:0;border-top:1px solid #ddd;margin:18px 0"><div style="font-size:12px;color:#566">${footer(em).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])}</div>` : ''}</div>`;
  let r; try { r = await ML.send([{ to: em, subject: sj, text, html, replyTo: me.email, fromName: me.name, unsub: marketing ? unsubLink(em) : undefined }]); } catch (e) { r = { sent: 0, err: e.message }; }
  const ok = r.sent > 0; D.db.prepare('INSERT INTO email_log(by_user,to_addr,subject,entity,ref,marketing,status,error,at) VALUES(?,?,?,?,?,?,?,?,?)').run(u.username, em, sj, entity || null, ref || null, marketing ? 1 : 0, ok ? 'sent' : 'failed', ok ? null : clip(r.err, 200), new Date().toISOString());
  if (!ok) throw bad('الرسالة ما اتبعتتش: ' + (r.err || 'خطأ في الإرسال'));
  D.audit(u.username, 'email_send', entity || 'email', ref || em, { subject: sj, marketing: !!marketing });
  const out = { ok: true, logged: false, task: null };
  try {   // سجل التواصل (لو الرسالة على عميل أو عميل محتمل)
    if ((entity === 'leads' || entity === 'parties') && ref && D.getRow(entity, ref)) { const row = { date: new Date().toISOString().slice(0, 10), type: 'بريد إلكتروني', topic: 'متابعة عامة', summary: `إيميل: ${sj}`, by: u.username }; row[entity === 'leads' ? 'lead' : 'party'] = ref; D.insert('interactions', row, u.username); out.logged = true; }
  } catch (e) { console.error('email interaction log:', e && e.message); }
  const days = Math.trunc(+follow_up_days); if (days > 0 && days <= 60 && me.employee) { try { const due = new Date(Date.now() + days * 86400000).toISOString().slice(0, 10); const code = D.insert('tasks', { title: `متابعة إيميل: ${sj}`.slice(0, 120), assignee: me.employee, due, priority: 'متوسطة', status: 'جديدة' }, u.username); out.task = code; } catch (e) { console.error('email follow-up task:', e && e.message); } }
  return out;
}

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'email') return false; const ok = (x) => (send(res, 200, x), true);
  if (!SENDERS.includes(u.role)) throw forbid('الإيميلات لفريق المبيعات والتشغيل والحسابات والإدارة'); const mgr = M.MANAGERS.includes(u.role);
  if (method === 'GET' && p[1] === 'templates') return ok({ templates: templates(), langs: MLG.SUPPORTED, default_lang: MLG.DEFAULT_LANG, vars: ['name', 'company', 'me', 'phone'], banned: BANNED, limit: limitOf(), used_today: todayCount(u.username), has_email: !!D.db.prepare('SELECT email FROM users WHERE id=?').get(u.id).email });
  if (method === 'POST' && p[1] === 'render') { const b = await readBody(req); const _lg = MLG.resolveLanguage({ customer: { preferredLang: b.lang || null } }).lang; const _all = templates(); const t = _all.find(x => x.key === b.template + '.' + _lg) || _all.find(x => x.key === b.template); if (!t) throw nf('القالب غير موجود'); const me = D.db.prepare('SELECT name, email FROM users WHERE id=?').get(u.id); const S = D.getSettings(); const vars = { name: clip(b.name, 80) || 'حضرتك', company: S.company_name || 'ديزل', me: me.name || u.username, phone: S.company_phone || '' }; return ok({ subject: fill(t.subject, vars), body: fill(t.body, vars) }); }
  if (method === 'POST' && p[1] === 'send') { const b = await readBody(req); return ok(await sendAs({ u, to: b.to, subject: b.subject, body: b.body, entity: b.entity, ref: clip(b.ref, 20) || null, marketing: b.marketing === true, follow_up_days: b.follow_up_days, bad })); }
  if (method === 'GET' && p[1] === 'log') { const q = url.searchParams; const own = !mgr; const rows = D.db.prepare('SELECT by_user,to_addr,subject,entity,ref,marketing,status,error,at FROM email_log ' + (own ? 'WHERE by_user=? ' : '') + 'ORDER BY id DESC LIMIT 200').all(...(own ? [u.username] : [])).filter(r => (!q.get('entity') || r.entity === q.get('entity')) && (!q.get('ref') || r.ref === q.get('ref'))); return ok({ log: rows }); }
  if (method === 'GET' && p[1] === 'optout') { if (!mgr) throw forbid(); return ok({ list: D.db.prepare('SELECT email, at FROM email_optout ORDER BY at DESC LIMIT 500').all() }); }
  throw nf();
}
// عام: رابط إلغاء الاشتراك (من غير دخول). GET يعرض التأكيد وبيسجّل الإلغاء، ومفيش بيانات بترجع.
async function publicRoute({ res, p, method, url, send }) {
  if (p[0] !== 'unsub') return false; const e = String(url.searchParams.get('e') || '').toLowerCase(), t = String(url.searchParams.get('t') || '');
  if (!ML.EMAIL_RE.test(e) || t.length !== 24 || !crypto.timingSafeEqual(Buffer.from(t), Buffer.from(tokenOf(e)))) return send(res, 400, { error: 'الرابط غير صحيح' }), true;
  D.db.prepare('INSERT OR IGNORE INTO email_optout(email,at) VALUES(?,?)').run(e, new Date().toISOString()); D.audit('public', 'email_optout', 'email', e, {});
  return send(res, 200, { ok: true, message: 'تم إلغاء اشتراكك. مش هتوصلك رسايل تسويقية تانية.' }), true;
}
module.exports = { route, publicRoute, sendAs, templates, optedOut, tokenOf, DEFAULT_TEMPLATES, BANNED, deadDomains, deadReason };
