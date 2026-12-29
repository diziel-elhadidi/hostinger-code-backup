'use strict';
// النمو: مركز المحتوى والحملات، وسجل المكافآت والإحالات، وروابط السوشيال، وإعداد وكلاء الـ AI (مقفول).
// لا قيم مال تُصرف هنا: المكافآت تُسجل بقيمة من الإعدادات (0 حتى بعد الدخل)، ولا صرف قبل أن تقرر الإدارة.
// قاعدة المكافأة (قرارك 28 نوفمبر): **بعد أن يُنهي المُحال أول رحلة مقفولة** لا قبل. وقيم الأربع مبادئ: احترام، ثقة، ربح، التزام.
// النشر على السوشيال يدوي الآن (تقويم وقائمة تحقق وتسجيل الرابط بعد النشر). واجهات ميتا الرسمية لاحقًا بمفاتيح الأدمن فقط.
const D = require('./db'); const M = require('./meta'); const K = require('./compute'); const S = require('./states');

const CHANNELS = ['فيسبوك', 'إنستجرام', 'تيك توك', 'يوتيوب', 'لينكدإن', 'واتساب', 'الموقع'];
const AUDIENCES = ['عميل', 'سائق', 'مالك', 'وكيل', 'الكل'];
const KINDS = ['منشور', 'فيديو', 'قصة', 'إعلان', 'مقال'];
const STATES = { idea: 'فكرة', draft: 'مسودة', scheduled: 'مجدول', published: 'منشور', cancelled: 'ملغي' };
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const isoOk = (v) => /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?/.test(String(v || ''));
const mayEdit = (u) => M.MANAGERS.includes(u.role) || u.role === 'sales';
const mayRewards = (u) => M.MANAGERS.includes(u.role) || M.FINANCE.includes(u.role);

// ---------- المحتوى ----------
const itemView = (r) => ({ id: r.id, title: r.title, channel: r.channel, audience: r.audience, kind: r.kind, status: r.status, status_label: STATES[r.status], scheduled_at: r.scheduled_at || null, published_at: r.published_at || null, link: r.link || '', campaign: r.campaign || '', owner: r.owner || '', body: r.body || '', notes: r.notes || '', metrics: { views: r.views || 0, clicks: r.clicks || 0, leads: r.leads || 0 }, created_at: r.created_at });
function itemClean(b, bad, cur) {
  const o = {}; const has = (k) => k in b;
  if (!cur || has('title')) { o.title = clip(b.title, 140); if (o.title.length < 3) throw bad('اكتب عنوان المحتوى'); }
  if (!cur || has('channel')) { o.channel = clip(b.channel, 20); if (!CHANNELS.includes(o.channel)) throw bad('اختر القناة'); }
  if (!cur || has('audience')) { o.audience = AUDIENCES.includes(b.audience) ? b.audience : 'الكل'; }
  if (!cur || has('kind')) { o.kind = KINDS.includes(b.kind) ? b.kind : 'منشور'; }
  if (has('scheduled_at')) { if (b.scheduled_at && !isoOk(b.scheduled_at)) throw bad('ميعاد النشر غير صحيح'); o.scheduled_at = clip(b.scheduled_at, 20) || null; }
  if (has('link')) { const l = clip(b.link, 300); if (l && !/^https:\/\//i.test(l)) throw bad('الرابط لازم يبدأ بـ https://'); o.link = l || null; }
  for (const k of ['body', 'notes']) if (has(k)) o[k] = clip(b[k], k === 'body' ? 3000 : 500) || null;
  if (has('campaign')) { const c = clip(b.campaign, 20).toUpperCase(); if (c && !D.db.prepare('SELECT 1 FROM campaigns WHERE 1=1' + D.noTest('campaigns') + ' AND code=?').get(c)) throw bad('كود الحملة غير موجود'); o.campaign = c || null; }
  for (const k of ['views', 'clicks', 'leads']) if (has(k)) { const n = Math.trunc(+b[k]); if (!(n >= 0 && n < 1e9)) throw bad('الأرقام: صفر أو أكتر'); o[k] = n; }
  return o;
}
// ---------- الحملات ----------
const nextCampaign = () => { const r = D.db.prepare("SELECT code FROM campaigns WHERE 1=1" + D.noTest('campaigns') + " ORDER BY id DESC LIMIT 1").get(); return 'CMP-' + String(r ? parseInt(r.code.slice(4), 10) + 1 : 1).padStart(3, '0'); };
// UJ-ADS-4 · UJ-MK-05 (2026-12-21): أرقام الحملة من campaignattr.stats — مكان واحد.
// قبل كده: عمود signups.campaign مش موجود والحالة كانت بتتقارن بـ'approved' وهي عربي «معتمد».
function campaignStats(code) { const s = require('./campaignattr').stats(code); return { signups: s.signups, approved: s.approved, content: s.content, views: s.views, clicks: s.clicks, leads: s.leads, landing: s.landing }; }
// UJ-MK-05: الرابط المُتتبَّع للحملة — نفس المسار اللي seo.js بيخدمه (صفحة هبوط + UTM)
function campaignLink(code) { return '/c/' + String(code || '').toUpperCase(); }
// ---------- المكافآت ----------
// المُحال = حساب سجّل وفي طلبه referrer (رقم موبايل حساب موجود). أول رحلة مقفولة له (كطرف أو سائق) بتخلّي المكافأة "مستحقة".
function sweepRewards() {
  // 2026-12-11 (EX-000041): المكافآت مصدرها واحد — referral.js (على الحساب نفسه، وكل رحلة مقفولة).
  // النسخة القديمة كانت بتكتب بالمخطط القديم من غير referred_user، و INSERT OR IGNORE كان بياكل الخطأ بصمت.
  try { const r = require('./referral').sweep(); return r && r.added ? r.added : 0; } catch (e) { return 0; }
}
const rewardView = (r) => ({ id: r.id, referrer: r.referrer_name, referred_kind: r.referred_kind, referred: r.referred_code, trip: r.trip, amount: r.amount, status: r.status, status_label: { eligible: 'مستحقة', paid: 'اتصرفت', void: 'ملغية' }[r.status], note: r.note || '', created_at: r.created_at, decided_at: r.decided_at || null });
// ---------- اقتراح كابشن من قوالب (من غير AI ومن غير تكلفة) ----------
// القوالب بالصوت المصري وبدون أي ادعاء: ما فيهاش أرقام ولا أسطول ولا تقييمات. الموظف بيراجع ويعدّل قبل النشر.
const BANNED = require('./email').BANNED;
const TOPICS = ['تعريف بالخدمة', 'طلب نقل', 'تسجيل', 'نصيحة'];
const DRAFTS = {
  'عميل': {
    'تعريف بالخدمة': ['محتاج تنقل شحنة بين المدن؟ ديزل بتربطك بعربية مناسبة وبتتابع الرحلة معاك لحد التسليم. ابعت من فين لفين ونوع البضاعة وهنرجّعلك بالسعر.', 'نقل البضاعة مش لازم يبقى وجع دماغ. قول لنا الشحنة رايحة فين، واحنا نظبط العربية ونتابع الرحلة.'],
    'طلب نقل': ['عندك شحنة جاهزة؟ اكتب لنا: من فين، لفين، نوع البضاعة، والوزن. هنرجّعلك بسعر واضح وميعاد.', 'اطلب نقل في دقيقة: حدد الخط والحمولة وإحنا نكمّل.'],
    'تسجيل': ['سجّل حسابك في ديزل وتابع شحناتك من الموبايل، من الطلب لحد إثبات التسليم.'],
    'نصيحة': ['قبل ما تحمّل: اتأكد من وزن الشحنة ونوعها، وحدد ميعاد التحميل والتفريغ. ده بيوفّر عليك عطلات وبياتات.', 'صوّر الشحنة وقت التحميل واحتفظ بإثبات التسليم. بيحميك لو حصل خلاف.'] },
  'سائق': {
    'تعريف بالخدمة': ['سواق وعايز شغل مستمر؟ سجّل في ديزل، استلم الرحلة على موبايلك وتابع حسابك.', 'ديزل بتوصلك بشحنات على خطوطك. التسجيل بكود من الشركة.'],
    'طلب نقل': ['فيه رحلات متاحة على خطوط كتير. سجّل بياناتك وعربيتك وهنكلمك أول ما فيه رحلة تناسبك.'],
    'تسجيل': ['اطلب كود التسجيل من الشركة وسجّل بياناتك ورخصتك. التطبيق بسيط وبيشتغل على أي موبايل.'],
    'نصيحة': ['جدّد رخصتك وترخيص العربية قبل ما تنتهي، عشان ما تفوّتش رحلة.', 'خد صور تحميل وتسليم واضحة في كل رحلة، وهتتسهّل حساباتك.'] },
  'مالك': {
    'تعريف بالخدمة': ['عندك عربية أو أكتر؟ سجّلها في ديزل وتابع رحلاتها وحساباتها من مكان واحد.', 'ديزل بتشغّل عربيتك على رحلات وتتابعها، وتشوف حساب كل رحلة بوضوح.'],
    'طلب نقل': ['عاوز عربيتك تشتغل أكتر؟ سجّلها واعرف الرحلات المتاحة على خطوطك.'],
    'تسجيل': ['سجّل عربيتك وبياناتها ومستنداتها، وبعد اعتماد الإدارة تبدأ تستقبل رحلات.'],
    'نصيحة': ['صيانة العربية في وقتها أوفر من عطل في نص الطريق. سجّل مصروفاتك وشوف ربح كل عربية.'] },
  'وكيل': {
    'تعريف بالخدمة': ['وكيل محلي وعندك شبكة سواقين وملّاك؟ اشتغل مع ديزل وتابع عربياتهم ورحلاتهم.', 'ديزل بتتيح لك تدير عربيات ملّاك بنسبة واضحة بتتسجل على كل رحلة.'],
    'طلب نقل': ['عندك عربيات متاحة؟ ابعت لنا وهنوزع عليك الرحلات المناسبة.'],
    'تسجيل': ['سجّل كوكيل في ديزل، وادعُ ملّاك وسواقين تابعين لك، وتابع شغلهم.'],
    'نصيحة': ['وضّح النسبة مع المالك قبل أول رحلة، وسجّل كل مصروف. الوضوح بيحمي الطرفين.'] },
  'الكل': {
    'تعريف بالخدمة': ['ديزل منصة وساطة لنقل البضاعة في مصر: عملاء، سواقين، ملّاك عربيات، ووكلاء في مكان واحد.'],
    'طلب نقل': ['محتاج نقل؟ كلمنا ونرتّب لك الرحلة.'],
    'تسجيل': ['سجّل في ديزل حسب دورك: عميل، سواق، مالك، أو وكيل.'],
    'نصيحة': ['نقل منظّم = شحنة تصل في ميعادها. اتأكد من البيانات قبل الحركة.'] } };
const TAGS = { 'فيسبوك': '', 'إنستجرام': '\n\n#ديزل #نقل_بضائع #مصر', 'تيك توك': ' #ديزل #نقل #مصر', 'يوتيوب': '', 'لينكدإن': '\n\n#نقل #لوجستيات #مصر', 'واتساب': '', 'الموقع': '' };
function draft({ channel, audience, topic }) {
  const aud = DRAFTS[audience] ? audience : 'الكل'; const tp = TOPICS.includes(topic) ? topic : 'تعريف بالخدمة'; const S0 = D.getSettings(); const phone = S0.company_phone ? `\n\nللتواصل: ${S0.company_phone}` : '';
  const short = channel === 'تيك توك' || channel === 'إنستجرام';
  return (DRAFTS[aud][tp] || DRAFTS['الكل'][tp]).map(t => (short ? t : t + phone) + (TAGS[channel] || '')).filter(t => !BANNED.some(w => t.includes(w)));
}
// ---------- روابط السوشيال وإعداد الـ AI ----------
const SOCIAL = ['facebook', 'instagram', 'tiktok', 'youtube', 'linkedin', 'whatsapp'];
const socialLinks = () => { const v = D.getSettings().social_links; return v && typeof v === 'object' ? v : {}; };
const aiStatus = () => { const S0 = D.getSettings(); return { enabled: S0.ai_agents_enabled === true, monthly_budget_egp: +S0.ai_monthly_budget_egp || 0, roles: Array.isArray(S0.ai_allowed_roles) ? S0.ai_allowed_roles : [], note: 'مقفول لحد بعد الدخل. بيتفعّل بقرارك، وبميزانية شهرية، ومن غير بيانات حقيقية بدون إذن.' }; };

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'growth') return false; const ok = (x) => (send(res, 200, x), true);
  // 2026-12-11 (EX-000041): تقرير الإحالة لكل مستقطب — نفس صلاحية تقرير المستقطبين (incomplete.js)
  if (p[1] === 'referrers' && method === 'GET') { const RR = ['admin', 'executive', 'data', 'sales']; if (!RR.includes(u.role)) throw forbid('تقرير الإحالة للإدارة والمبيعات والبيانات'); return ok(require('./referral').report()); }
  // ----- UJ-RF-2: كود مُصدر من الشركة (بيوصل على واتساب) -----
  // الكود مربوط بنوع التسجيل ورقم الموبايل، يتستخدم مرة واحدة، وله مدة من الإعدادات (referral_code_ttl_min).
  // الموظف بيولّده ويبعت نص واتساب جاهز بإيده — الكود ما بيظهرش في أي مكان قبل التوليد.
  if (p[1] === 'codes') {
    const CD = require('./codes');
    const ISSUE = ['admin', 'executive'];   // قرار main 2026-12-21: إصدار الأكواد للإدارة بس — التشغيل مش بيصدر أكواد تسجيل
    if (!ISSUE.includes(String(u.role))) throw forbid('أكواد التسجيل للتشغيل والإدارة');
    const company = (D.getSettings() || {}).company_name;
    if (method === 'GET' && !p[2]) return ok({ codes: CD.list({ status: url.searchParams.get('status') || undefined }).map((c) => Object.assign(c, { whatsapp: CD.whatsappText(CD.row(c.id), company) })), kinds: CD.KINDS, kind_names: CD.KIND_NAMES, ttl_min: CD.ttlMin(), required: CD.requiredKinds(), note: 'الكود يُولَّد على السيرفر ويُرسل يدويًا على واتساب، مربوطًا بنوع الحساب والرقم، ويُستخدم مرة واحدة.' });
    if (method === 'POST' && !p[2]) {
      const b = await readBody(req) || {};
      const r = CD.issue({ kind: String(b.kind || ''), phone: String(b.phone || '').replace(/\D/g, ''), agent: b.agent ? String(b.agent).toUpperCase() : null, by: u.username, note: clip(b.note, 200) || null, bad });
      D.audit(u.username, 'referral_code_issue', 'referral_codes', CD.pretty(r.code), { kind: r.kind, phone: r.phone });
      return ok({ code: CD.view(r), whatsapp: CD.whatsappText(r, company) });
    }
    const id = +p[2];
    if (method === 'POST' && p[3] === 'revoke') { if (!CD.revoke(id, u.username)) throw bad('الكود غير صادر أو مستخدم/ملغى'); return ok({ ok: true }); }
    if (method === 'POST' && p[3] === 'renew') { if (!CD.renew(id, u.username)) throw bad('الكود غير صادر أو مستخدم/ملغى'); const r = CD.row(id); return ok({ code: CD.view(r), whatsapp: CD.whatsappText(r, company) }); }
    throw nf();
  }
  if (!mayEdit(u) && !mayRewards(u)) throw forbid('مركز النمو للإدارة والمبيعات والحسابات');
  const sub = p[1];
  if (sub === 'meta' && method === 'GET') return ok({ channels: CHANNELS, audiences: AUDIENCES, kinds: KINDS, states: STATES, social: socialLinks(), ai: aiStatus(), rewards: { enabled: D.getSettings().rewards_enabled !== false, value: +D.getSettings().reward_referral_value || 0 } });
  // ----- المحتوى -----
  if (sub === 'content') {
    if (!mayEdit(u)) throw forbid(); const id = +p[2];
    if (method === 'GET' && !p[2]) { const q = url.searchParams; const rows = D.db.prepare('SELECT * FROM content_items WHERE 1=1' + D.noTest('content_items') + ' ORDER BY COALESCE(scheduled_at, created_at) DESC, id DESC LIMIT 500').all().filter(r => (!q.get('status') || r.status === q.get('status')) && (!q.get('channel') || r.channel === q.get('channel')) && (!q.get('campaign') || r.campaign === q.get('campaign'))); return ok({ items: rows.map(itemView) }); }
    const b = method === 'GET' ? {} : await readBody(req);
    if (method === 'POST' && !p[2]) { const o = itemClean(b, bad, null); const r = D.db.prepare("INSERT INTO content_items(title,channel,audience,kind,status,scheduled_at,link,body,notes,campaign,owner,created_at,views,clicks,leads) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(o.title, o.channel, o.audience, o.kind, 'idea', o.scheduled_at || null, o.link || null, o.body || null, o.notes || null, o.campaign || null, u.username, D.now(), o.views || 0, o.clicks || 0, o.leads || 0); D.audit(u.username, 'content_create', 'growth', String(r.lastInsertRowid), { title: o.title }); return ok({ id: Number(r.lastInsertRowid) }); }
    const cur = D.db.prepare('SELECT * FROM content_items WHERE 1=1' + D.noTest('content_items') + ' AND id=?').get(id); if (!cur) throw nf('المحتوى غير موجود');
    if (method === 'PUT' && !p[3]) { if (['published', 'cancelled'].includes(cur.status) && Object.keys(b).some(k => !['views', 'clicks', 'leads', 'notes'].includes(k))) throw bad('المحتوى المنشور أو الملغي: الأرقام والملاحظات بس.'); const o = itemClean(b, bad, cur); const ks = Object.keys(o); if (ks.length) D.db.prepare(`UPDATE content_items SET ${ks.map(k => k + '=?').join(',')} WHERE id=?`).run(...ks.map(k => o[k]), id); return ok({ ok: true }); }
    if (method === 'POST' && p[3] === 'status') { const to = clip(b.to, 12); if (!STATES[to]) throw bad('حالة غير صحيحة'); S.assertMove('content_items', cur.status, to, undefined, bad); if (to === 'scheduled' && !cur.scheduled_at) throw bad('حدد ميعاد النشر الأول'); if (to === 'published' && !(clip(b.link, 300) || cur.link)) throw bad('سجّل رابط المنشور'); const link = clip(b.link, 300); if (link && !/^https:\/\//i.test(link)) throw bad('الرابط لازم يبدأ بـ https://');
      D.db.prepare("UPDATE content_items SET status=?, link=COALESCE(?, link), published_at=CASE WHEN ?='published' THEN ? ELSE published_at END WHERE id=?").run(to, link || null, to, D.now(), id); D.audit(u.username, 'content_' + to, 'growth', String(id), {}); return ok({ ok: true }); }
    throw nf();
  }
  // ----- الحملات -----
  if (sub === 'campaigns') {
    if (!mayEdit(u)) throw forbid();
    if (method === 'GET') return ok({ campaigns: D.db.prepare('SELECT * FROM campaigns WHERE 1=1' + D.noTest('campaigns') + ' ORDER BY id DESC LIMIT 200').all().map(c => Object.assign({ code: c.code, name: c.name, audience: c.audience, channel: c.channel, start_date: c.start_date, end_date: c.end_date, notes: c.notes || '', active: !!c.active }, { link: campaignLink(c.code) }, { stats: campaignStats(c.code) })) });
    if (method === 'POST' && !p[2]) { const b = await readBody(req); const name = clip(b.name, 100); if (name.length < 3) throw bad('اكتب اسم الحملة'); for (const k of ['start_date', 'end_date']) if (b[k] && !/^\d{4}-\d{2}-\d{2}$/.test(String(b[k]))) throw bad('التاريخ بصيغة 2026-12-31'); const code = nextCampaign();
      D.db.prepare('INSERT INTO campaigns(code,name,audience,channel,start_date,end_date,notes,active,created_by,created_at) VALUES(?,?,?,?,?,?,?,1,?,?)').run(code, name, AUDIENCES.includes(b.audience) ? b.audience : 'الكل', CHANNELS.includes(b.channel) ? b.channel : null, b.start_date || null, b.end_date || null, clip(b.notes, 400) || null, u.username, D.now()); D.audit(u.username, 'campaign_create', 'growth', code, { name }); return ok({ code }); }
    if (method === 'POST' && p[2] && p[3] === 'stop') { D.db.prepare('UPDATE campaigns SET active=0 WHERE code=?').run(p[2].toUpperCase()); return ok({ ok: true }); }
    throw nf();
  }
  // ----- تقرير أسبوعي -----
  if (sub === 'report' && method === 'GET') { if (!mayEdit(u)) throw forbid(); const to = (url.searchParams.get('to') || K.todayISO()).slice(0, 10); const from = (url.searchParams.get('from') || new Date(Date.parse(to) - 6 * 86400000).toISOString().slice(0, 10)).slice(0, 10);
    const rows = D.db.prepare("SELECT * FROM content_items WHERE 1=1" + D.noTest('content_items') + " AND status!='cancelled' AND substr(COALESCE(published_at, scheduled_at, created_at),1,10) BETWEEN ? AND ?").all(from, to); const by = {}; for (const r of rows) { const x = by[r.channel] || (by[r.channel] = { items: 0, published: 0, views: 0, clicks: 0, leads: 0 }); x.items++; if (r.status === 'published') x.published++; x.views += r.views || 0; x.clicks += r.clicks || 0; x.leads += r.leads || 0; }
    const sg = D.db.prepare("SELECT COUNT(*) n, COALESCE(SUM(status=?),0) ok FROM signups WHERE 1=1" + D.noTest('signups') + " AND substr(created_at,1,10) BETWEEN ? AND ?").get(require('./campaignattr').APPROVED, from, to);   // UJ-ADS-4: نفس الحالة العربي المستخدمة في campaignattr — مش 'approved'`
    return ok({ from, to, by_channel: by, signups: { new: sg.n || 0, approved: sg.ok || 0 }, campaigns: D.db.prepare("SELECT code,name FROM campaigns WHERE 1=1" + D.noTest('campaigns') + " AND active=1").all().map(c => Object.assign(c, campaignStats(c.code))), note: 'الأرقام بتتدخل يدوي على كل محتوى، والتسجيلات من النظام.' }); }
  // ----- المكافآت -----
  if (sub === 'rewards') {
    if (!mayRewards(u)) throw forbid('المكافآت للإدارة والحسابات');
    if (method === 'GET') { sweepRewards(); const rows = D.db.prepare('SELECT * FROM rewards ORDER BY id DESC LIMIT 300').all(); return ok({ rewards: rows.map(rewardView), totals: { eligible: r2(rows.filter(r => r.status === 'eligible').reduce((a, r) => a + r.amount, 0)), paid: r2(rows.filter(r => r.status === 'paid').reduce((a, r) => a + r.amount, 0)), count: rows.length }, rule: 'المكافأة بتتسجل على كل رحلة مقفولة للمُحال، ومكافأة واحدة على النقلة مهما كان عدد المُحيلين. القيمة من الإعدادات (0 لحد بعد الدخل).' }); }
    // UJ-RF-5: الصرف رصيد دائن أو خصم على حساب الطرف — قيد مالي، مش تغيير حالة نصي
    if (method === 'POST' && p[2] && p[3] === 'redeem') { if (!M.MANAGERS.includes(u.role)) throw forbid('صرف المكافآت للإدارة'); const b = await readBody(req) || {}; const out = require('./referral').redeem(p[2], u, { mode: b.mode }); return ok(out); }
    if (method === 'POST' && p[2] && p[3]) { if (!M.MANAGERS.includes(u.role)) throw forbid('صرف المكافآت للإدارة'); const b = await readBody(req); const r = D.db.prepare('SELECT * FROM rewards WHERE id=?').get(+p[2]); if (!r) throw nf('المكافأة غير موجودة'); if (r.status !== 'eligible') throw bad('المكافأة تقرر فيها من قبل.'); const note = clip(b.note, 200);
      if (p[3] === 'pay') { if (!(r.amount > 0)) throw bad('قيمة المكافأة صفر. حدد القيمة من الإعدادات الأول.'); } else if (p[3] !== 'void') throw nf(); if (note.length < 3) throw bad('اكتب ملاحظة القرار');
      D.db.prepare('UPDATE rewards SET status=?, note=?, decided_at=?, decided_by=? WHERE id=? AND status=?').run(p[3] === 'pay' ? 'paid' : 'void', note, D.now(), u.username, r.id, 'eligible'); D.audit(u.username, 'reward_' + p[3], 'rewards', String(r.id), { amount: r.amount }); return ok({ ok: true }); }
    throw nf();
  }
  if (sub === 'draft' && method === 'POST') { if (!mayEdit(u)) throw forbid(); const b = await readBody(req); if (!CHANNELS.includes(b.channel)) throw bad('اختر القناة'); return ok({ drafts: draft(b), note: 'مسودات من قوالب. راجعها وعدّلها قبل النشر. ما فيهاش أرقام ولا ادعاءات.' }); }
  if (sub === 'social' && method === 'GET') return ok({ social: socialLinks() });
  if (sub === 'ai' && method === 'GET') return ok(aiStatus());
  throw nf();
}
module.exports = { route, sweepRewards, aiStatus, SOCIAL, CHANNELS, STATES, draft, TOPICS };
