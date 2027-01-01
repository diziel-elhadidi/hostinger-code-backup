'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — عطل «اعتماد تسجيل وكيل بيرجع 400 القيمة مكررة»:
//   التسجيل بيعمل الطرف/الحساب خلاص، والاعتماد كان بيعيد الإنشاء فيصطدم بقيد فريد ويرجع رسالة مبهمة،
//   والحساب يفضل «حسابك تحت المراجعة».
// الإصلاح: الاعتماد بيعيد استخدام الطرف/الوكيل الموجود (بالكود أو بالرقم) بدل إنشاء جديد،
//   كود الوكيل بيتولّد من أول رقم فاضي (مش من «أكبر رقم + ١»)، وأي قيد فريد بيطلع برسالة بتسمّي الحقل.
// ملاحظة: «وكيل» مش نوع طرف — الأطراف: عميل مباشر/عميل باطن/مورد/بروكر/مالك فرد، والوكيل سجل مستقل في agents.
const N = require('./_named')('AGENT-SIGNUP-APPROVE');
const D = N.boot();
const OB = N.req('onboard');
const AG = N.req('agent');
const META = N.req('meta');

const admin = { username: 'qa', name: 'QA', role: 'admin' };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const NOW = D.now();
let seq = 0;

function mkUser(phone, extra) {
  seq++;
  const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,perms,phone,email,active,must_change,created_at) VALUES(?,?,?,?,?,?,?,?,1,0,?)")
    .run(phone, 'متقدم ' + seq, 'applicant', null, null, JSON.stringify({ kind: 'supplier' }), phone, (extra && extra.email) || null, NOW).lastInsertRowid);
  return uid;
}
function mkSignup(uid, kind, phone, extra) {
  const e = extra || {};
  return Number(D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,contact,address,status,created_at,national_id,email,supplier_class) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    .run(uid, kind, 'متقدم ' + seq, phone, e.contact || null, e.address || 'القاهرة', 'بانتظار الموافقة', NOW, e.nid || null, e.email || null, e.sclass || null).lastInsertRowid);
}
const signupRow = (sid) => D.db.prepare('SELECT * FROM signups WHERE id=?').get(sid);
const partyCount = () => D.withTest(() => D.db.prepare('SELECT COUNT(*) c FROM parties').get().c);
const agentCount = () => D.withTest(() => D.db.prepare('SELECT COUNT(*) c FROM agents').get().c);
const partyByPhone = (ph) => D.withTest(() => D.db.prepare('SELECT * FROM parties WHERE phone=?').all(ph));

// ===== ١) «وكيل» مش نوع طرف =====
N.ok(!Object.keys(META.PARTY_TYPES).includes('وكيل'), '١) «وكيل» مش نوع طرف في النظام (الأنواع: ' + Object.keys(META.PARTY_TYPES).join(' · ') + ')');

// ===== ٢) اعتماد وكيل عادي =====
{
  const uid = mkUser('01000009501', { email: 'agent1@diziel.app' });
  const sid = mkSignup(uid, 'agent', '01000009501', { contact: 'المحور', email: 'agent1@diziel.app', nid: '29001011234501' });
  let ref = null;
  try { ref = OB.convert(signupRow(sid), {}, admin, bad); } catch (e) { ref = 'ERR: ' + e.message; }
  N.ok(typeof ref === 'string' && /^AG-\d{3}$/.test(ref), '٢) اعتماد تسجيل وكيل بيعمل سجل وكيل بكود AG-XXX', ref);
  const u = D.db.prepare('SELECT role,party FROM users WHERE id=?').get(uid) || {};
  N.ok(u.role === 'agent' && String(u.party) === String(ref), '٣) الحساب بقى دوره «وكيل» ومربوط بسجل الوكيل (مش «تحت المراجعة»)', u);
  N.ok(partyByPhone('01000009501').length === 0, '٤) اعتماد الوكيل مابيعملش طرف — الوكيل سجل مستقل');
}

// ===== ٣) اعتماد وكيل تاني لما السجل موجود بالفعل (نفس الحساب) =====
{
  const before = agentCount();
  const uid = mkUser('01000009502', { email: 'agent2@diziel.app' });
  const sid = mkSignup(uid, 'agent', '01000009502', { contact: 'الدلتا', email: 'agent2@diziel.app', nid: '29001011234502' });
  const r1 = OB.convert(signupRow(sid), {}, admin, bad);
  let r2 = null; try { r2 = OB.convert(signupRow(sid), {}, admin, bad); } catch (e) { r2 = 'ERR: ' + e.message; }
  N.ok(r1 === r2 && agentCount() === before + 1, '٥) إعادة الاعتماد بتعيد استخدام نفس سجل الوكيل — مفيش وكيل مكرر', { r1, r2, before, after: agentCount() });
}

// ===== ٤) كود الوكيل بيتولّد من أول رقم فاضي =====
{
  D.withTest(() => { D.db.prepare("INSERT INTO agents(code,user_id,name,phone,status,created_at,created_by,is_test) VALUES('AG-900',NULL,'وكيل قديم','01000009599','نشط',?, 'qa',0)").run(NOW); });
  const uid = mkUser('01000009503', { email: 'agent3@diziel.app' });
  const sid = mkSignup(uid, 'agent', '01000009503', { contact: 'الصعيد', email: 'agent3@diziel.app', nid: '29001011234503' });
  let ref = null; try { ref = OB.convert(signupRow(sid), {}, admin, bad); } catch (e) { ref = 'ERR: ' + e.message; }
  N.ok(typeof ref === 'string' && /^AG-\d{3}$/.test(ref) && ref !== 'AG-900', '٦) كود الوكيل الجديد بيتولّد من أول رقم فاضي (مش «أكبر رقم + ١» فيصطدم)', ref);
}

// ===== ٥) مورد: الطرف اللي التسجيل عمله (بانتظار الموافقة) بيتعتمد نفسه =====
{
  const ph = '01000009511';
  const uid = mkUser(ph, { email: 'sup1@diziel.app' });
  const pc = D.insert('parties', { name: 'مورد تسجيل', type: 'مورد', phone: ph, status: 'غير نشط', approval: 'بانتظار الموافقة', source: 'تطبيق', is_test: 0 }, 'system');
  D.db.prepare('UPDATE users SET party=? WHERE id=?').run(pc, uid);
  const sid = mkSignup(uid, 'supplier', ph, { email: 'sup1@diziel.app', sclass: 'عام' });
  let ref = null; try { ref = OB.convert(signupRow(sid), { supplier_class: 'عام' }, admin, bad); } catch (e) { ref = 'ERR: ' + e.message; }
  const rows = partyByPhone(ph);
  N.ok(ref === pc && rows.length === 1, '٧) اعتماد المورد بيعتمد طرف التسجيل نفسه — طرف واحد بس', { ref, pc, rows: rows.length });
}

// ===== ٦) العطل الأصلي: طرف التسجيل حالته اتغيّرت (مش pending) — كان بيعمل طرف تاني ويرجع «القيمة مكررة» =====
{
  const ph = '01000009512';
  const uid = mkUser(ph, { email: 'sup2@diziel.app' });
  const pc = D.insert('parties', { name: 'مورد متأكد', type: 'مورد', phone: ph, status: 'نشط', approval: 'معتمد', source: 'تطبيق', is_test: 0 }, 'system');
  D.db.prepare('UPDATE users SET party=? WHERE id=?').run(pc, uid);
  const sid = mkSignup(uid, 'supplier', ph, { email: 'sup2@diziel.app', sclass: 'عام' });
  let ref = null, err = null;
  try { ref = OB.convert(signupRow(sid), { supplier_class: 'عام' }, admin, bad); } catch (e) { err = e.message; }
  const rows = partyByPhone(ph);
  N.ok(ref === pc && !err, '٨) طرف موجود باعتماد مختلف: الاعتماد بيعيد استخدامه بدل إنشاء طرف تاني', { ref, err, pc });
  N.ok(rows.length === 1, '٩) مفيش طرف مكرر بعد الاعتماد (السبب الجذري لـ«القيمة مكررة»)', rows.map((r) => r.code));
  N.ok(rows[0] && rows[0].approval === 'معتمد' && rows[0].status === 'نشط', '١٠) الطرف بقى «معتمد» و«نشط» بعد الاعتماد');
}

// ===== ٧) طرف مربوط بحساب تاني: رسالة واضحة، ومفيش كتابة =====
{
  const ph = '01000009513';
  const owner = mkUser('01000009590', { email: 'owner9@diziel.app' });
  const pc = D.insert('parties', { name: 'مورد مربوط', type: 'مورد', phone: ph, status: 'نشط', approval: 'معتمد', source: 'تطبيق', is_test: 0 }, 'system');
  D.db.prepare('UPDATE users SET party=? WHERE id=?').run(pc, owner);
  const uid = mkUser(ph, { email: 'sup3@diziel.app' });
  const sid = mkSignup(uid, 'supplier', ph, { email: 'sup3@diziel.app', sclass: 'عام' });
  let err = null; try { OB.convert(signupRow(sid), { supplier_class: 'عام' }, admin, bad); } catch (e) { err = e.message; }
  // ١ يناير ٢٠٢٧ (تحويل الواجهة للفصحى — فرع instinct/msa-0101): التيست بيدوّر على النص الظاهر، والنص ده اتحوّل من العامية للفصحى في دفعات التحويل. اتحدّث المطلوب هنا للنص الجديد؛ مفيش منطق اتغيّر.
N.ok(!!err && /مرتبط بحساب آخر/.test(err), '١١) طرف مربوط بحساب تاني: رسالة واضحة بدل ما يتكتب فوقه', err);
}

// ===== ٨) إيميل مستخدم على حساب تاني: رسالة بتسمّي الإيميل =====
{
  mkUser('01000009589', { email: 'shared@diziel.app' });   // حساب تاني ماسك الإيميل ده
  const uid = mkUser('01000009514', { email: null });
  const sid = mkSignup(uid, 'supplier', '01000009514', { email: 'shared@diziel.app', sclass: 'عام' });
  let err = null; try { OB.convert(signupRow(sid), { supplier_class: 'عام' }, admin, bad); } catch (e) { err = e.message; }
  N.ok(!!err && /مستخدم على حساب آخر/.test(err) && !/^القيمة مكررة$/.test(err), '١٢) الإيميل المكرر بيرجع رسالة بتقول إنه على حساب تاني (مش «القيمة مكررة»)', err);
}

// ===== ٩) الحقول اللي اتصلحت موجودة في الكود =====
const ob = N.read('onboard.js');
N.ok(/const _findReuseParty = \(\) =>/.test(ob), '١٣) دالة إعادة استخدام الطرف (بالكود أو بالرقم) موجودة في الاعتماد');
N.ok(/_reuseParty = _findReuseParty\(\)/.test(ob), '١٤) مسار الاعتماد بيستخدمها قبل أي إنشاء جديد');
N.ok(/signup_party_reused/.test(ob), '١٥) إعادة استخدام طرف باعتماد مختلف بتتسجل في الأوديت');
N.ok(/UNIQUE constraint failed/.test(ob), '١٦) أي قيد فريد بيرجع رسالة بتسمّي الحقل بدل «القيمة مكررة»');
N.ok(/signup\s*=\s*s\.id/.test(N.read('agent.js')) || /agent_reuse/.test(N.read('agent.js')), '١٧) إعادة استخدام سجل الوكيل متسجلة في الأوديت');

N.done();
