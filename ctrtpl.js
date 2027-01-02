// قوالب بنود العقد + مراجعة العميل بند بند + قرار الإدارة (2026-12-07 — طلب محمد)
const D = require('./db');

const DEFAULT_TERMS = [
  { id: 'scope', title: 'نطاق الخدمة', text: 'النقل من نقطة التحميل إلى نقطة التسليم داخل مدة العقد، بالكمية المتفق عليها في هذا العقد.' },
  { id: 'qty', title: 'الكمية', text: 'الالتزام بالكمية المتفق عليها. أي زيادة تُحسب بنفس أساس السعر وبموافقة كتابية من الطرفين.' },
  { id: 'sched', title: 'التحميل والتفريغ والمواعيد', text: 'مدة التحميل والتفريغ متفق عليها، وأي انتظار يتجاوزها يُحسب بسعر اليوم المتفق عليه، وتأخير التحميل أو التفريغ بسبب العميل يُحسب ضمن مدة العقد.' },
  { id: 'prices', title: 'الأسعار', text: 'لا تشمل أي مبلغ أو رسم أو غرامة أو ضريبة غير مذكورة صريحًا، وأي التزام أو تكلفة على الشركة لا يُفترض إلا بنص صريح في العقد أو ملحق موقّع.' },
  { id: 'vat', title: 'ضريبة القيمة المضافة', text: 'غير شاملة، وتُضاف بنسبتها القانونية وقت الفاتورة.' },
  { id: 'roadfees', title: 'رسوم الطريق', text: 'رسوم الطريق والكباري والمحاور والبوابات والميزان والمواقف على العميل بقيمتها الفعلية.' },
  { id: 'permits', title: 'التصاريح', text: 'تصاريح الحمولة والنقل الثقيل وتصاريح الجهات المستلمة على العميل، وتصاريح الشاحنة والسائق على الشركة.' },
  { id: 'fines', title: 'الغرامات والمخالفات', text: 'ما نشأ عن البضاعة أو مستنداتها أو بيانات العميل على العميل، وما نشأ عن الشاحنة أو السائق على الشركة.' },
  { id: 'pay', title: 'السداد', text: 'السداد بالطريقة والمدة المتفق عليها في هذا العقد، والتأخير عن المدة يستوجب إيقاف الخدمة بعد إشعار كتابي.' },
  // 2026-12-18 (بند ٥١٥): بنود التقسيط الخمسة في مكتبة بنود العقد — المصدر: «تقسيط العملاء + عقد الالتزام بسداد الأقساط».
  // النسبة المئوية لتعويض التأخير مسيبة على «النسبة المعلنة في عرض السعر» لحد ما المحامي يثبت الرقم.
  { id: 'installment', title: 'التقسيط وسداد الأقساط', text: 'التقسيط اختياري وبيتعرض قبل أي دفع: النسبة، والإجمالي بعد النسبة، وعدد الأقساط، وقيمة القسط، والمقدم — والسعر تقديري لحد مراجعة الشحنة، ولو اتغيّر بتتعرض الخطة تاني على العميل بموافقته. القسط شهري بنفس اليوم من كل شهر، ولو اليوم مش موجود في الشهر يبقى آخر يوم فيه. سداد الأقساط لصالح الجهة الممولة وفق ما يُبلَّغ به العميل كتابيًا، وديزل وسيط تحصيل ومش جهة تمويل. التأخير عن تاريخ الاستحقاق أكتر من ٥ أيام يستحق تعويض تأخير بالنسبة المعلنة في عرض السعر على القسط المتأخر بس. السداد المبكر بدون غرامة، والإلغاء بعد السداد باسترداد من خلال بوابة الدفع.' },
  { id: 'clientdata', title: 'صحة البيانات', text: 'وصف البضاعة والوزن والكمية والوجهة وبيانات المستلم، وأي خطأ بها مسؤولية العميل.' },
  { id: 'packing', title: 'التعبئة والتغليف', text: 'البضاعة تُسلَّم معبأة ومعلّمة بما يناسب النقل، والشركة غير مسؤولة عن تلف ناتج عن سوء التعبئة.' },
  { id: 'prohibited', title: 'البضاعة الممنوعة', text: 'يُحظر أي بضاعة محظورة أو خطرة أو قابلة للاشتعال إلا بتصريح كتابي، والعميل مسؤول قانونيًا وماليًا عنها.' },
  { id: 'docs', title: 'المستندات', text: 'الفواتير وبوليصة التسليم وتصاريح الجهة المستلمة تُوفَّر قبل التحميل.' },
  { id: 'receipt', title: 'الاستلام', text: 'توقيع المستلم على البوليصة إقرار باستلام سليم، وأي اعتراض يُسجَّل وقت التسليم.' },
  { id: 'delivery', title: 'تسليم البضاعة', text: 'تسليم البضاعة في نفس حالتها وفي الميعاد المتفق عليه.' },
  { id: 'licensure', title: 'رخصة وتأمين', text: 'رخصة سارية للشاحنة والسائق وتأمين ساري.' },
  { id: 'incident', title: 'الإبلاغ عن الحوادث', text: 'إبلاغ العميل فورًا بأي حادث أو تأخير.' },
  { id: 'privacy', title: 'سرية البيانات', text: 'سرية بيانات العميل ومستنداته.' },
  { id: 'liab', title: 'المسؤولية', text: 'الشركة مسؤولة عن البضاعة أثناء النقل بما لا يخالف قواعد النقل.' },
  { id: 'liability', title: 'مسؤولية الشركة', text: 'مسؤولية ديزل مقصورة على التحقق من مستندات الناقل والسائق والمركبة، ومتابعة الرحلة، وتوثيق حالة البضاعة بالصور عند التحميل والتسليم، وتعاون العميل في المطالبة لدى الناقل أو جهة التأمين، وتوقف مستحقات الناقل عن النقلة إلى أن تُحسم المطالبة. وتُسأل ديزل عن خطئها هي فقط، كالتقصير في التحقق أو تقديم بيانات غير صحيحة، وتتحدد مسؤوليتها وفقًا للقانون.' },
  // 2026-12-18 (بند ١٦٧): جدول واحد للتعطيل والإلغاء يقابل شروط العميل — مفيش فرق صامت.
  { id: 'detention_table', title: 'جدول التعطيل والإلغاء', text: 'مدد السماح وأسعار التعطيل والانتظار ومعدلات الإلغاء هي نفسها المتفق عليها مع العميل عن نفس النقلة، وتُحدَّد من عرض السعر قبل التحميل. أي فرق بين جدول العميل وجدول التنفيذ يجب أن يكون مكتوبًا وموقّعًا قبل بدء النقلة، ومفيش فرق بيتطبق صامتًا. أي مبلغ خصمته الشركة من العميل بسبب تعطيل أو إلغاء يخص المنفذ يتحمله المنفذ بالكامل. أي فرق في الحساب يُراجع كتابيًا قبل أي خصم.' },
  { id: 'cancel', title: 'الإلغاء والإنهاء', text: 'الإلغاء بإشعار كتابي قبل ١٥ يوم، وبعد التحميل يتحمل العميل التكاليف الفعلية، ويُحاسب المنفذ فعليًا حتى تاريخ الإنهاء.' },
  { id: 'force', title: 'القوة القاهرة', text: 'لا يُسأل أي طرف عن تعطل بسبب قوة قاهرة خارجة عن إرادته، مع إشعار الطرف الآخر كتابيًا.' },
  { id: 'disputes', title: 'النزاعات', text: 'تفاوض ودي ٣٠ يوم، وبعدها الجهة القضائية المختصة.' },
  { id: 'amend', title: 'التعديلات', text: 'أي تعديل أو اتفاق على غير المكتوب يجب أن يكون كتابةً وموقّع من الطرفين، والاتفاقات الشفهية غير ملزمة.' },
];

const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const TPL_ROLES = ['admin', 'executive', 'ops_mgr'];
const DEC_ROLES = ['admin', 'executive', 'ops_mgr', 'operations'];

function ensure() {
  try {
    D.db.exec("CREATE TABLE IF NOT EXISTS contract_templates (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, terms_json TEXT NOT NULL, is_default INTEGER DEFAULT 0, active INTEGER DEFAULT 1, note TEXT, created_by TEXT, created_at TEXT, updated_at TEXT)");
  } catch (e) {}
  const cols = (() => { try { return D.db.prepare('PRAGMA table_info(client_contracts)').all().map((c) => c.name); } catch (e) { return []; } })();
  for (const [c, t] of [['template_id', 'INTEGER'], ['clause_votes', 'TEXT'], ['clause_at', 'TEXT']]) {
    if (!cols.includes(c)) { try { D.db.exec('ALTER TABLE client_contracts ADD COLUMN ' + c + ' ' + t); } catch (e) {} }
  }
  try {
    const n = D.db.prepare('SELECT COUNT(*) n FROM contract_templates').get().n;
    if (!n) D.db.prepare('INSERT INTO contract_templates (name,terms_json,is_default,active,note,created_by,created_at,updated_at) VALUES (?,?,1,1,?,?,?,?)')
      .run('القالب الافتراضي (٢٤ بند)', JSON.stringify(DEFAULT_TERMS), 'القالب المعتمد من محمد — التزامات الطرفين', 'system', D.now(), D.now());
  } catch (e) {}
}
ensure();

function parseTerms(j) { try { const a = JSON.parse(j || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }

function tplRows() {
  const rows = D.db.prepare('SELECT * FROM contract_templates ORDER BY is_default DESC, id').all();
  return rows.map((r) => ({ id: r.id, name: r.name, active: !!r.active, is_default: !!r.is_default, note: r.note, created_by: r.created_by, created_at: r.created_at, updated_at: r.updated_at, count: parseTerms(r.terms_json).length, terms: parseTerms(r.terms_json) }));
}

function defaultTpl() { const r = D.db.prepare('SELECT * FROM contract_templates WHERE is_default=1 AND active=1 ORDER BY id LIMIT 1').get(); return r || D.db.prepare('SELECT * FROM contract_templates WHERE active=1 ORDER BY id LIMIT 1').get(); }

function templateFor(c) {
  let r = c && c.template_id ? D.db.prepare('SELECT * FROM contract_templates WHERE id=?').get(Math.trunc(+c.template_id)) : null;
  if (!r || !r.active) r = defaultTpl();
  const terms = r ? parseTerms(r.terms_json) : DEFAULT_TERMS;
  return { id: r ? r.id : null, name: r ? r.name : 'القالب الافتراضي (٢٤ بند)', terms: terms.length ? terms : DEFAULT_TERMS };
}

async function route({ req, res, p, method, send, readBody, bad, forbid, nf, u }) {
  if (p[0] === 'contract-templates') {
    if (!u || !require('./roles').roleIn(u, TPL_ROLES)) throw forbid('إدارة قوالب البنود للإدارة والعمليات فقط');
    if (method === 'GET') return send(res, 200, { rows: tplRows(), can_edit: require('./roles').roleIn(u, TPL_ROLES) }), true;
    if (method === 'POST') {
      const b = await readBody(req);
      const name = clip(b.name, 120);
      if (!name) throw bad('اسم القالب مطلوب');
      const terms = Array.isArray(b.terms) ? b.terms : [];
      const clean = terms.slice(0, 60).map((x, i) => ({ id: clip(x.id, 40) || ('c' + (i + 1)), title: clip(x.title, 160), text: clip(x.text, 2000) })).filter((x) => x.title && x.text);
      if (!clean.length) throw bad('يجب أن يحتوي القالب على بند واحد على الأقل بعنوان ونص');
      const active = b.active === 0 || b.active === false ? 0 : 1;
      const note = clip(b.note, 300) || null;
      const id = b.id ? Math.trunc(+b.id) : null;
      if (id) {
        const old = D.db.prepare('SELECT * FROM contract_templates WHERE id=?').get(id);
        if (!old) throw nf('القالب غير موجود');
        D.db.prepare('UPDATE contract_templates SET name=?, terms_json=?, active=?, note=?, updated_at=? WHERE id=?').run(name, JSON.stringify(clean), active, note, D.now(), id);
        D.audit(u.username, 'contract_template_update', 'contract_templates', String(id), { name, count: clean.length, active });
      } else {
        const ins = D.db.prepare('INSERT INTO contract_templates (name,terms_json,is_default,active,note,created_by,created_at,updated_at) VALUES (?,?,0,?,?,?,?,?)').run(name, JSON.stringify(clean), active, note, u.username, D.now(), D.now());
        D.audit(u.username, 'contract_template_create', 'contract_templates', String(ins.lastInsertRowid), { name, count: clean.length });
      }
      return send(res, 200, { ok: true, rows: tplRows() }), true;
    }
  }

  if (p[0] === 'client-contracts' && p[1] && p[2] === 'decision' && method === 'POST') {
    if (!u || !DEC_ROLES.includes(String(u.role))) throw forbid('قرار بنود العقد للعمليات والإدارة فقط');
    const c = D.db.prepare('SELECT * FROM client_contracts WHERE id=?').get(Math.trunc(+p[1]));
    if (!c) throw nf('العقد غير موجود');
    const b = await readBody(req);
    const cid = clip(b.clause_id, 40);
    const action = b.action === 'reject' ? 'reject' : b.action === 'accept' ? 'accept' : null;
    if (!action) throw bad('اختر قبول أو رفض');
    const reason = clip(b.reason, 500);
    if (action === 'reject' && reason.length < 3) throw bad('سبب الرفض مطلوب (سيصل للعميل)');
    let votes = [];
    try { votes = JSON.parse(c.clause_votes || '[]') || []; } catch (e) { votes = []; }
    const it = votes.find((x) => String(x.id) === cid);
    if (!it) throw nf('البند غير موجود في العقد');
    if (it.status !== 'pending') throw bad('هذا البند حُسم بالفعل');
    it.status = action === 'accept' ? 'accepted' : 'rejected';
    it.admin_reason = reason;
    it.admin_at = D.now();
    it.admin_by = u.username;
    const pending = votes.filter((x) => x.status === 'pending').length;
    const st = pending ? 'بانتظار الإدارة' : 'معتمد';
    D.db.prepare('UPDATE client_contracts SET clause_votes=?, status=?, clause_at=? WHERE id=?').run(JSON.stringify(votes), st, D.now(), c.id);
    D.audit(u.username, 'contract_clause_decision', 'client_contracts', String(c.id), { clause: cid, action, reason, status: st, pending });
    return send(res, 200, { ok: true, status: st, votes, pending }), true;
  }
  return false;
}

module.exports = { route, ensure, templateFor, tplRows, defaultTpl, DEFAULT_TERMS };
