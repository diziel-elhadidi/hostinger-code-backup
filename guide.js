'use strict';
const SK = require('./statuskeys');   // APPROVAL-KEYED-ON-FREE-TEXT (١ يناير ٢٠٢٧): «موافق»/«موافق عليه» = «معتمد»
// لوحة الدليل التفاعلي: خطوات كل مستخدم بالترتيب، مربوطة بالأفعال الحقيقية في النظام (لا بالقراءة).
const D = require('./db');
const K = require('./compute');
function tourIdFor(role, id) { try { const T = require('./tour'); return T.has(role, id) ? role + '.' + id : null; } catch (e) { return null; } }

// GUIDE-VIDEO (بند 14 «الدليل تفاعلي مع فيديوهات»): فيديو الشرح بيتحدد من الإعدادات guide_videos،
// مفتاحه media_id بتاع الخطوة (أو 'tour:<id>#<رقم>' لخطوة جولة). مفيش رابط مزروع في الكود:
// مصدر الفيديوهات قرار محمد (يوتيوب ولا ملف مرفوع)، فالكود بيقبل الاتنين ومابيفترضش واحد.
const VID_URL_RE = /^(https?:\/\/|\/)/i;
function videoFor(key) {
  if (!key) return null;
  let map = {}; try { map = D.getSettings().guide_videos || {}; } catch (e) { map = {}; }
  const v = map[key]; if (!v) return null;
  const raw = typeof v === 'string' ? v : v.url;
  if (!raw || typeof raw !== 'string') return null;
  const url = raw.trim().slice(0, 500);
  if (!VID_URL_RE.test(url) || /^javascript:/i.test(url)) return null;   // رابط مقبول بس، لا سكيمات تنفيذية
  const embed = /^https?:\/\/(www\.)?(youtube\.com\/(watch|embed|shorts)|youtu\.be\/|vimeo\.com\/|player\.vimeo\.com\/)/i.test(url);
  return { url, kind: embed ? 'embed' : 'file', poster: (v && v.poster) || null, seconds: (v && Number(v.seconds)) || null, title: (v && v.title) || null };
}

const STEPS = {
  client: [
    ['c1', 'سجّل وأكّد الموبايل', 'تأكد من رقم موبايلك وبيانات التواصل في ملفك حتى تصلك إشعارات الشحنة.', '/client/#/home', 'phone_verified'],
    ['c2', 'اطلب شحنة (مسار + نوع)', 'حدد مكان التحميل والتسليم، ونوع الشاحنة والوزن والعهدة والبوليصة.', '/client/#/request', 'has_offer'],
    ['c3', 'استلم عرض السعر', 'راجع عروض الأسعار المقدمة على طلبك وقارن بينها.', '/client/#/requests', 'has_quoted_offer'],
    ['c4', 'وافق أو تفاوض', 'اختر العرض المناسب ووافق عليه لتحويل الطلب إلى أمر شغل.', '/client/#/requests', 'has_agreed_offer'],
    ['c5', 'وافق على الإسناد', 'راجع بيانات الشاحنة والسائق المرشحين ووافق قبل بدء التحرك.', '/client/#/home', 'has_truck_ok'],
    ['c6', 'تابع التحميل والتسليم', 'شاهد الشاحنة على الخريطة ومراحلها الـ12 حتى التسليم.', '/client/#/home', 'has_delivered_op'],
    ['c7', 'راجع التسوية وقيّم', 'اطّلع على الفاتورة وكشف الحساب وأكد استلامك.', '/client/#/account', 'has_settled_op'],
  ],
  company: [
    ['co1', 'سجّل الشركة والمستندات', 'ارفع السجل التجاري والبطاقة الضريبية ومستندات الشركة.', '/client/#/home', 'has_docs'],
    ['co2', 'أضف مستخدمين', 'أضف موظفي فريقك وحدد صلاحيات كل واحد من إدارة الفريق.', '/client/#/team', 'has_team_member'],
    ['co3', 'اطلب شحنة', 'أنشئ طلب نقل جديد بالمسار والكمية وتفاصيل العهدة والبوليصة.', '/client/#/request', 'has_offer'],
    ['co4', 'راجع العروض', 'قارن عروض الملاك والوكلاء واختر الأنسب.', '/client/#/requests', 'has_quoted_offer'],
    ['co5', 'وافق على الإسناد', 'اعتمد الشاحنة والسائق قبل التحميل.', '/client/#/home', 'has_truck_ok'],
    ['co6', 'تابع الشحنات', 'راقب الشحنات الجارية ومستندات الاستلام والتسليم.', '/client/#/home', 'has_delivered_op'],
    ['co7', 'راجع الفواتير وكشف الحساب', 'تأكد من الفواتير الضريبية والدفعات وكشف الحساب.', '/client/#/account', 'has_settled_op'],
  ],
  supplier: [
    ['s1', 'سجّل الشاحنة والمقطورة والمستندات', 'أضف بيانات شاحنتك وتراخيصها لتظهر في طلبات النقل.', '/supplier/#/trucks', 'has_truck'],
    ['s2', 'استلم الطلبات المتاحة', 'تابع طلبات عروض الأسعار المطابقة لنوع شاحنتك وتقييمك.', '/supplier/#/quotes', 'has_quote_req'],
    ['s3', 'قدّم عرض سعر', 'أرسل سعرك المناسب للنقلة وتابع حالة القبول.', '/supplier/#/quotes', 'has_quote_reply'],
    ['s4', 'استلم الإسناد', 'راجع تفاصيل الرحلة المسندة لشاحنتك.', '/supplier/#/home', 'has_op'],
    ['s5', 'ادعُ أو اربط سائق', 'السائق يسجّل نفسه بنفسه، وأنت ترسل له دعوة ربط بالكود أو الموبايل.', '/supplier/#/drivers', 'has_driver_invite'],
    ['s6', 'تابع الرحلة', 'راقب مسار الشاحنة وتأكيدات السائق للعهدة والأوزان.', '/supplier/#/home', 'has_delivered_op'],
    ['s7', 'تابع التسليم', 'تأكد من رفع بوليصة الشحن وإثبات التسليم (POD) في سجل الرحلة.', '/supplier/#/home', 'has_pod'],
    ['s8', 'استلم التسوية', 'تابع اعتماد التسوية ومستحقاتك في كشف الحساب.', '/supplier/#/account', 'has_settled_op'],
  ],
  driver: [
    ['d1', 'اقبل الرحلة', 'راجع تفاصيل الرحلة الحالية أو دعوات الربط من الملاك والوكلاء.', '/driver/#/home', 'has_driver_op'],
    ['d2', 'في الطريق للتحميل', 'أكد استلام العهدة قبل التحرك وحدّث حالتك عند الوصول للتحميل.', '/driver/#/home', 'driver_loaded'],
    ['d3', 'التحميل (صور ومستند)', 'سجّل وزن التحميل وارفع صورة مستند الاستلام وأكّد العهدة بعد التحميل.', '/driver/#/home', 'driver_has_doc'],
    ['d4', 'في الطريق للتسليم', 'شارك موقعك المباشر أثناء السير وحتى الوصول لمكان التفريغ.', '/driver/#/home', 'driver_on_road'],
    ['d5', 'التسليم (صور وتوقيع POD)', 'سجّل وزن التفريغ وأكّد تسليم البوليصة وارفع إثبات التسليم الموقّع.', '/driver/#/home', 'driver_has_pod'],
    ['d6', 'ارفع مصاريف الرحلة', 'ارفع إيصالات مصروفات الطريق إن وجدت في مستندات الرحلة.', '/driver/#/docs', 'driver_has_road_exp'],
  ],
  agent: [
    ['a1', 'استقطب السائقين والملاك', 'شارك رابط التسجيل الخاص بك مع السائقين والملاك.', '/agent/#/home', 'agent_has_recruit'],
    ['a2', 'اربط السائقين والملاك', 'أرسل دعوات ربط للسائقين المسجلين بالكود أو الموبايل.', '/agent/#/home', 'agent_has_invite'],
    ['a3', 'تابع الموافقة', 'تأكد من اعتماد مستندات وحسابات المسجلين عن طريقك.', '/agent/#/home', 'agent_has_approved'],
    ['a4', 'تابع التنفيذ', 'راقب رحلات ومستندات السائقين والملاك المرتبطين بك.', '/agent/#/home', 'agent_has_trip'],
    ['a5', 'راجع عمولتك', 'تابع عمولاتك المستحقة والمدفوعات من لوحة الوكيل.', '/agent/#/home', 'agent_has_earned'],
  ],
  operations: [
    ['o1', 'راجع الطلب', 'افتح الطلبات الجديدة وتأكد من المسار والكمية والعهدة والبوليصة.', '/staff/#/offers', 'ops_has_offers'],
    ['o2', 'سعّر واطلب عروض', 'انشر الطلب لأعلى الشاحنات تقييماً وأقربها للمسار.', '/staff/#/quotes', 'ops_has_quotes'],
    ['o3', 'أرسل العرض للعميل', 'اعتمد السعر المناسب وأرسل العرض للعميل.', '/staff/#/offers', 'ops_has_sent_offer'],
    ['o4', 'أسند لمالك أو وكيل', 'افتح أمر الشغل وأسند الشاحنة والسائق (يخرج رابط التتبع تلقائياً).', '/staff/#/operations', 'ops_has_op'],
    ['o5', 'تابع المراحل', 'راقب التحميل والطريق والتسليم وتأكيدات العهدة على الخريطة.', '/staff/#/tracking', 'ops_has_active_op'],
    ['o6', 'عالج العجز والنزاع', 'راجع فروق الأوزان وحوادث التشغيل واعتمدها.', '/staff/#/shortages', 'ops_has_resolved'],
  ],
  accountant: [
    ['ac1', 'راجع التسوية', 'راجع العمليات المسلمة والمرفوع لها إثبات التسليم (POD).', '/staff/#/operations', 'acc_has_ready_op'],
    ['ac2', 'اعتمد التسوية', 'اعتمد تسوية المورد بعد مطابقة الوزن والعهدة.', '/staff/#/operations', 'acc_has_settled_op'],
    ['ac3', 'سجّل السداد', 'سجّل قيود التحصيل والسداد في الحسابات مع المستند.', '/staff/#/ledger', 'acc_has_ledger'],
    ['ac4', 'اقفل مالياً', 'أتمم الإقفال المالي وراجع التقارير وميزان المراجعة.', '/staff/#/statements', 'acc_has_closed_op'],
  ],
  executive: [
    ['e1', 'اعتمد التسويات والاستثناءات', 'راجع الطلبات المعلقة في قائمة الموافقات.', '/staff/#/approvals', 'mgr_has_approved'],
    ['e2', 'راجع التقارير', 'تابع لوحة التحكم المالية والقوائم والربحية.', '/staff/#/dashboard', 'mgr_has_reports'],
    ['e3', 'راجع أداء الأدوار', 'اطلع على تقييمات الأطراف والسائقين والالتزام.', '/staff/#/ratings', 'mgr_has_ratings'],
  ],
  admin: [
    ['ad1', 'أضف المستخدمين والصلاحيات', 'راجع المستخدمين وأدوارهم وصلاحيات كل قسم.', '/staff/#/users', 'adm_has_users'],
    ['ad2', 'اضبط أنواع المركبات والتسعير', 'حدّث شرائح التسعير وأنواع الشاحنات من الإعدادات.', '/staff/#/pricing', 'adm_has_pricing'],
    ['ad3', 'راجع التنبيهات', 'تابع العناصر التي تحتاج تدخلك في لوحة التحكم.', '/staff/#/dashboard', 'adm_has_alerts'],
    ['ad4', 'راجع سجل التغييرات', 'افحص سجل التدقيق الكامل لكل الحركات.', '/staff/#/audit', 'adm_has_audit'],
  ],
};

function seedSteps() {
  const ins = D.db.prepare('INSERT INTO guide_steps(id,role,stage,ord,title,body,media_id,action_url,completion_event) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET role=excluded.role, stage=excluded.stage, ord=excluded.ord, title=excluded.title, body=excluded.body, media_id=excluded.media_id, action_url=excluded.action_url, completion_event=excluded.completion_event');
  for (const [role, list] of Object.entries(STEPS)) {
    list.forEach(([id, title, body, action_url, completion_event], i) => {
      ins.run(id, role, role, i + 1, title, body, 'guide-' + id, action_url, completion_event);
    });
  }
}

function roleFor(u, c) {
  if (!u) return 'client';
  if (u.role === 'portal') {
    const p = c.maps.par.get(u.party);
    if (!p) return 'client';
    if (p.type === 'مورد' || p.type === 'مالك فرد') return 'supplier';
    if (p.type === 'عميل مباشر') return 'company';
    return 'client';
  }
  if (['driver', 'agent', 'operations', 'accountant', 'executive', 'admin'].includes(u.role)) return u.role;
  if (u.role === 'sales') return 'operations';
  return 'client';
}

function evalStep(ev, u, c) {
  const p = u.party ? c.maps.par.get(u.party) : null;
  const ops = c.R.operations.filter(o => o.status !== 'ملغاة');
  if (ev === 'phone_verified') return !!u.phone_verified;   // 2026-12-06: التأكيد الفعلي للموبايل، لا مجرد وجود رقم
  if (ev === 'has_docs') return D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='parties' AND ref_code=?").get(u.party || '').c > 0;
  if (ev === 'has_team_member') return D.db.prepare("SELECT COUNT(*) c FROM users WHERE role='portal' AND UPPER(party)=UPPER(?) AND id<>? AND COALESCE(perms,'') LIKE '%\"member\":true%' AND (active=1 OR COALESCE(perms,'') LIKE '%\"pending\":true%')").get(u.party || '', u.id).c > 0;   // 2026-12-06 (قرار محمد): العضو المنتظر للاعتماد يُحسب — لأنه لا يزال active=0 حتى الموافقة   // 2026-12-06: نفس تعريف /api/portal/team بالظبط (member=true وغير pending وغير صاحب الحساب)
  if (ev === 'has_offer') return c.R.offers.some(f => f.client === u.party && f.status !== 'ملغي');
  if (ev === 'has_quoted_offer') return c.R.offers.some(f => f.client === u.party && ['مرسل للعميل', 'تفاوض', 'تم الاتفاق'].includes(f.status));
  if (ev === 'has_agreed_offer') return c.R.offers.some(f => f.client === u.party && f.status === 'تم الاتفاق');
  if (ev === 'has_truck_ok') return ops.some(o => o.client === u.party && o.client_ok === 'موافق');   // 2026-12-06: موافقة فعلية (كان الفاضي يُحسب موافقة)
  if (ev === 'has_delivered_op') return ops.some(o => [o.client, o.supplier, o._o1, o._o2].includes(u.party) && ['تم التسليم', 'مقفلة مالياً'].includes(o.status));
  if (ev === 'has_settled_op') {   // 2026-12-06: لازم يقدر يشوف كشف الحساب فعلاً + فيه تسوية حقيقية
    let pm = {}; try { pm = JSON.parse(u.perms || '{}') || {}; } catch (e) { pm = {}; }
    if (pm.accounts !== true) return false;   // 2026-12-06: كشف الحساب يحتاج صلاحية accounts بالتحديد
    return ops.some(o => [o.client, o.supplier, o._o1, o._o2].includes(u.party) && (o.settled === 'نعم' || o.status === 'مقفلة مالياً'));
  }
  if (ev === 'has_truck') return c.R.trucks.some(t => t.supplier === u.party || t.owner1 === u.party || t.owner2 === u.party);
  if (ev === 'has_quote_req') return D.db.prepare('SELECT COUNT(*) c FROM supplier_quotes WHERE supplier=?').get(u.party || '').c > 0;
  if (ev === 'has_quote_reply') return D.db.prepare('SELECT COUNT(*) c FROM supplier_quotes WHERE supplier=? AND price IS NOT NULL').get(u.party || '').c > 0;
  if (ev === 'has_op') return ops.some(o => o.supplier === u.party || o._o1 === u.party || o._o2 === u.party);
  if (ev === 'has_driver_invite') return D.db.prepare('SELECT COUNT(*) c FROM driver_invites WHERE party=?').get(u.party || '').c > 0;
  if (ev === 'has_pod') return ops.some(o => (o.supplier === u.party || o._o1 === u.party || o._o2 === u.party) && o._pod > 0);
  if (ev === 'has_driver_op') return ops.some(o => o.driver === u.party);
  if (ev === 'driver_loaded') return ops.some(o => o.driver === u.party && ['تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'].includes(o.status));
  if (ev === 'driver_has_doc') return ops.some(o => o.driver === u.party && (o.load_weight != null || o._pod > 0));
  if (ev === 'driver_on_road') return ops.some(o => o.driver === u.party && ['في الطريق', 'تم التسليم', 'مقفلة مالياً'].includes(o.status));
  if (ev === 'driver_has_pod') return ops.some(o => o.driver === u.party && o._pod > 0);
  if (ev === 'driver_has_road_exp') return D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='operations' AND kind='مصروفات طريق' AND created_by=?").get(u.username).c > 0;
  if (ev === 'agent_has_recruit') return require('./links').agentDriverSet(u.party).size > 0 || require('./links').agentPartySet(u.party).size > 0;
  if (ev === 'agent_has_invite') return D.db.prepare('SELECT COUNT(*) c FROM driver_invites WHERE agent=?').get(u.party || '').c > 0;
  if (ev === 'agent_has_approved') { const _ds = require('./links').agentDriverSet(u.party); return c.R.drivers.some(d => _ds.has(String(d.code)) && (!d.approval || SK.isApproved(d.approval))); }
  if (ev === 'agent_has_trip') { const _L = require('./links'); const _ds = _L.agentDriverSet(u.party), _ps = _L.agentPartySet(u.party); return ops.some(o => _ds.has(String(o.driver || '')) || _ps.has(String(o.supplier || ''))); }
  if (ev === 'agent_has_earned') return D.db.prepare('SELECT COUNT(*) c FROM agent_payouts WHERE agent=?').get(u.party || '').c > 0 || evalStep('agent_has_trip', u, c);
  if (ev === 'ops_has_offers') return c.R.offers.length > 0;
  if (ev === 'ops_has_quotes') return D.db.prepare('SELECT COUNT(*) c FROM supplier_quotes').get().c > 0;
  if (ev === 'ops_has_sent_offer') return c.R.offers.some(f => ['مرسل للعميل', 'تفاوض', 'تم الاتفاق'].includes(f.status));
  if (ev === 'ops_has_op') return ops.length > 0;
  if (ev === 'ops_has_active_op') return ops.some(o => ['جاري التنفيذ', 'تم التحميل', 'في الطريق'].includes(o.status));
  if (ev === 'ops_has_resolved') return (c.R.shortages || []).length > 0 || (c.R.incidents || []).length > 0;
  if (ev === 'acc_has_ready_op') return ops.some(o => ['تم التسليم', 'مقفلة مالياً'].includes(o.status));
  if (ev === 'acc_has_settled_op') return ops.some(o => o.settled === 'نعم');
  if (ev === 'acc_has_ledger') return (c.R.ledger || []).length > 0;
  if (ev === 'acc_has_closed_op') return ops.some(o => o.status === 'مقفلة مالياً');
  if (ev === 'mgr_has_approved') return D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action LIKE 'approval_%' AND user=?").get(u.username).c > 0;
  if (ev === 'mgr_has_reports') return !!D.db.prepare("SELECT 1 FROM guide_events WHERE user_id=? AND event='step_viewed' AND step_id='e2' LIMIT 1").get(u.id) && ((c.R.ledger || []).length > 0 || ops.length > 0);   // 2026-12-06: فتح التقارير فعلاً + وجود بيانات
  if (ev === 'mgr_has_ratings') return !!D.db.prepare("SELECT 1 FROM guide_events WHERE user_id=? AND event='step_viewed' AND step_id='e3' LIMIT 1").get(u.id) && ops.length > 0;   // 2026-12-06: اطّلع على التقييمات فعلاً (كان أي طرف موجود يخليها مكتملة)
  if (ev === 'adm_has_users') return D.db.prepare('SELECT COUNT(*) c FROM users').get().c > 1;
  if (ev === 'adm_has_pricing') return !!D.getSettings().pricing;
  if (ev === 'adm_has_alerts') return !!D.db.prepare("SELECT 1 FROM guide_events WHERE user_id=? AND event='step_viewed' AND step_id='ad3' LIMIT 1").get(u.id) || D.db.prepare('SELECT COUNT(*) c FROM alert_seen WHERE user_id=?').get(u.id).c > 0;   // 2026-12-06: كانت true دايمًا
  if (ev === 'adm_has_audit') return D.db.prepare('SELECT COUNT(*) c FROM audit').get().c > 0;
  return false;
}

function getGuide(u, reqRole) {
  seedSteps();
  const c = K.computeAll();
  const ops = c.R.operations.filter(o => o.status !== 'ملغاة');
  const role = roleFor(u, c);   //   2026-12-11 (قرار Main): الدور من الجلسة، لا من الكويري
  const rows = D.db.prepare('SELECT * FROM guide_steps WHERE role=? ORDER BY ord').all(role);
  const states = new Map(D.db.prepare('SELECT step_id, status FROM user_guide_state WHERE user_id=? AND role=?').all(u.id, role).map(r => [r.step_id, r.status]));
  let prefs = {}; try { prefs = u.prefs ? JSON.parse(u.prefs) : {}; } catch {}
  const skippedRole = prefs.guide_skipped_role === role;
  const dismissedForever = prefs.guide_dismissed === true;
  let pmUser = {}; try { pmUser = JSON.parse(u.prefs ? '{}' : '{}') || {}; } catch (e) { pmUser = {}; }
  let uPerms = {}; try { uPerms = JSON.parse(u.perms || '{}') || {}; } catch (e) { uPerms = {}; }
  const applicable = (ev) => { if (ev === 'has_settled_op') return uPerms.accounts === true; return true; };   // 2026-12-06: خطوة غير متاحة للحساب لا تُحسب أصلًا
  const steps = rows.filter(r => applicable(r.completion_event)).map(r => {
    const done = evalStep(r.completion_event, u, c);
    // PH-01-F02: طلب المستندات يتأجّل لحد أول رحلة للعميل، فلا يظهر كخطوة مطلوبة قبلها
    const deferred = !done && r.completion_event === 'has_docs' && !!u.party && !ops.some(o => [o.client, o.supplier, o._o1, o._o2].includes(u.party));
    const st = done ? 'done' : deferred ? 'deferred' : (states.get(r.id) === 'skipped' ? 'skipped' : 'not_started');
    return { id: r.id, ord: r.ord, title: r.title, body: deferred ? 'سنطلب المستندات منك وقت أول رحلة. غير مطلوبة الآن.' : r.body, media_id: r.media_id, video: videoFor(r.media_id || ('guide-' + r.id)), action_url: r.action_url, tour_id: tourIdFor(role, r.id), done, status: st, deferred };
  });
  const doneCount = steps.filter(s => s.done).length;
  const total = steps.length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  const firstIncomplete = steps.find(s => !s.done && !s.deferred) || steps.find(s => !s.done) || null;   // 2026-12-06: null لما الكل مكتمل (كان بيرجّع أول خطوة غلط)
  const seenOpen = D.db.prepare("SELECT 1 FROM guide_events WHERE user_id=? AND role=? AND event='opened' LIMIT 1").get(u.id, role);
  // 2026-12-19 (طلب محمد): الدليل ما يفتحش لوحده للمالك والأدمن — هما اللي بيديروا النظام، مش محتاجين دليل خطوات.
  const _noGuide = ['admin', 'executive'].includes(String(u.role || '')) || (() => { try { return require('./backupx').ownerNames().includes(String(u.username || '').toLowerCase()); } catch (e) { return false; } })();
  return {
    role,
    roles: Object.keys(STEPS),
    steps,
    done_count: doneCount,
    total,
    pct,
    first_incomplete: firstIncomplete ? firstIncomplete.id : null,
    skipped: skippedRole,
    dismissed: dismissedForever,
    hidden: _noGuide,
    auto_open: !_noGuide && !seenOpen && !skippedRole && !dismissedForever && doneCount < total,
  };
}

async function route({ req, res, url, p, method, u, send, readBody, bad }) {
  if (p[0] !== 'guide') return false;
  if (method === 'GET' && !p[1]) {
    const r = url ? url.searchParams.get('role') : null;
    return send(res, 200, getGuide(u, r)), true;
  }
  if (method === 'POST' && p[1] === 'event') {
    const b = await readBody(req);
    const ALLOWED = ['opened', 'step_viewed', 'step_completed', 'skipped', 'dismissed', 'reopened', 'video_played', 'video_completed'];
    const ev = ALLOWED.includes(b.event) ? b.event : null;
    if (!ev) throw bad('حدث الدليل غير صحيح');
    const c = K.computeAll();
    const role = STEPS[b.role] ? b.role : roleFor(u, c);
    const stepId = b.step_id ? String(b.step_id).slice(0, 40) : null;
    D.db.prepare('INSERT INTO guide_events(user_id,event,step_id,role,ts) VALUES(?,?,?,?,?)').run(u.id, ev, stepId, role, D.now());
    let prefs = {}; try { prefs = u.prefs ? JSON.parse(u.prefs) : {}; } catch {}
    if (ev === 'skipped') { prefs.guide_skipped_role = role; D.db.prepare('UPDATE users SET prefs=? WHERE id=?').run(JSON.stringify(prefs), u.id); }
    if (ev === 'dismissed') { prefs.guide_dismissed = true; D.db.prepare('UPDATE users SET prefs=? WHERE id=?').run(JSON.stringify(prefs), u.id); }
    if (ev === 'reopened') { delete prefs.guide_skipped_role; delete prefs.guide_dismissed; D.db.prepare('UPDATE users SET prefs=? WHERE id=?').run(JSON.stringify(prefs), u.id); }
    return send(res, 200, { ok: true }), true;
  }
  // GUIDE-VIDEO: تحديد/مسح فيديو الشرح لخطوة — مدير النظام بس، والكتابة على الإعدادات بتتسجل في التدقيق.
  if (method === 'POST' && p[1] === 'video') {
    if (!u || !['admin', 'executive'].includes(String(u.role || ''))) return send(res, 403, { error: 'تحديد فيديو الشرح من صلاحية مدير النظام' }), true;
    const b = await readBody(req);
    const key = String(b.media_id || (b.step_id ? 'guide-' + String(b.step_id).slice(0, 40) : '')).slice(0, 80);
    const known = b.step_id ? D.db.prepare('SELECT media_id FROM guide_steps WHERE id=?').get(String(b.step_id).slice(0, 40)) : null;
    if (!key) throw bad('حدد الخطوة أو مفتاح الفيديو');
    if (b.step_id && !known) throw bad('خطوة غير موجودة');
    const mapKey = (known && known.media_id) || key;
    let map = {}; try { map = Object.assign({}, D.getSettings().guide_videos || {}); } catch (e) { map = {}; }
    const url = b.url == null ? '' : String(b.url).trim();
    if (!url) delete map[mapKey];
    else {
      if (!VID_URL_RE.test(url) || /^javascript:/i.test(url)) throw bad('رابط الفيديو لازم يبدأ بـ https:// أو /');
      if (url.length > 500) throw bad('رابط الفيديو طويل');
      map[mapKey] = { url, poster: b.poster ? String(b.poster).trim().slice(0, 500) : null, seconds: Number(b.seconds) || null, title: b.title ? String(b.title).trim().slice(0, 120) : null };
    }
    D.setSetting('guide_videos', map, u);
    return send(res, 200, { ok: true, media_id: mapKey, video: videoFor(mapKey) }), true;
  }
  return false;
}

module.exports = { route, getGuide, seedSteps, STEPS, videoFor };
