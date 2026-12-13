import io

p = "onboard.js"
s = io.open(p, encoding="utf-8").read()


def rep(a, b):
    global s
    assert s.count(a) == 1, "COUNT %d for: %s" % (s.count(a), a[:70])
    s = s.replace(a, b, 1)


# 1) new columns
rep("[['signup_docs', 'optional', 'INTEGER'], ['signups', 'client_class', 'TEXT'], ['signups', 'supplier_class', 'TEXT']]",
    "[['signup_docs', 'optional', 'INTEGER'], ['signups', 'client_class', 'TEXT'], ['signups', 'supplier_class', 'TEXT'], ['signups', 'email', 'TEXT'], ['signups', 'no_account', 'INTEGER']]")

# 2) view
rep("supplier_class: s.supplier_class || '',",
    "supplier_class: s.supplier_class || '', email: s.email || '', no_account: s.no_account ? 1 : 0,")

# 3) password optional for supplier join requests
rep("    if (String(b.password || '').length < 8) throw bad('كلمة المرور 8 أحرف على الأقل');\n    if (D.db.prepare('SELECT 1 FROM users WHERE username=? OR phone=?').get(phone, phone)) throw bad('الرقم ده له حساب بالفعل. سجّل الدخول، ولو نسيت كلمة المرور تواصل معنا.');",
    "    const noPw = kind === 'supplier' && !b.password;   // قرار ٤ ديسمبر: طلب انضمام من غير باسورد، ومفيش حساب لحد ما الإدارة توافق\n"
    "    if (!noPw && String(b.password || '').length < 8) throw bad('كلمة المرور 8 أحرف على الأقل');\n"
    "    if (D.db.prepare('SELECT 1 FROM users WHERE username=? OR phone=?').get(phone, phone)) throw bad('الرقم ده له حساب بالفعل. سجّل الدخول، ولو نسيت كلمة المرور تواصل معنا.');\n"
    "    if (noPw && D.db.prepare('SELECT 1 FROM signups WHERE kind=? AND phone=? AND status=?').get('supplier', phone, ST.pending)) throw bad('فيه طلب انضمام بنفس الرقم مستني المراجعة بالفعل. هنتواصل معاك.');")

# 4) join-request path: no user, no password, no OTP
rep("    const h = D.hashPw(String(b.password)); const tc = Math.trunc(+b.trucks_count);",
    "    const tc = Math.trunc(+b.trucks_count);\n"
    "    if (noPw) {   // طلب انضمام مورد: سجل بانتظار المراجعة من غير حساب، والحساب بيتعمل وقت الموافقة\n"
    "      const sid = Number(D.db.prepare('INSERT INTO signups(user_id,kind,name,phone,contact,address,note,trucks_count,status,created_at,ip,agent,client_class,supplier_class,email,no_account) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(0, kind, name, phone, contact, clip(b.address, 200), clip(b.note, 500), Number.isFinite(tc) && tc > 0 && tc < 10000 ? tc : null, ST.pending, D.now(), ip || null, agent || null, null, scls, email, 1).lastInsertRowid);\n"
    "      const utm = {}; if (b.source) utm.source = clip(b.source, 60); if (b.lang) utm.lang = clip(b.lang, 8);\n"
    "      D.db.prepare('UPDATE signups SET src_channel=?, referrer=?, utm=?, marketing_ok=?, marketing_at=? WHERE id=?').run('الموقع', clip(req.headers.referer, 200) || null, Object.keys(utm).length ? JSON.stringify(utm) : null, b.marketing === true ? 1 : 0, b.marketing === true ? D.now() : null, sid);\n"
    "      D.audit(phone, 'signup_request', 'signups', String(sid), { kind, supplier_class: scls, source: b.source || undefined });\n"
    "      return send(res, 200, { ok: true, pending: true, id: sid, name, supplier_class: scls }), true;\n"
    "    }\n"
    "    const h = D.hashPw(String(b.password));")

# 5) convert(): create the account at approval when the request came without one
rep("function convert(s, b, admin, bad) {\n  const c = K.computeAll(); const user = D.db.prepare('SELECT * FROM users WHERE id=?').get(s.user_id); if (!user) throw bad('حساب المتقدّم غير موجود');",
    "function convert(s, b, admin, bad) {\n"
    "  const c = K.computeAll(); let user = D.db.prepare('SELECT * FROM users WHERE id=?').get(s.user_id);\n"
    "  if (!user && s.no_account) {   // طلب انضمام من غير حساب: الحساب بيتعمل دلوقتي وقت الموافقة، والدخول بكود الإيميل\n"
    "    if (!s.phone) throw bad('الطلب من غير رقم موبايل — مينفعش يتعمل حساب');\n"
    "    if (D.db.prepare('SELECT 1 FROM users WHERE username=? OR phone=?').get(s.phone, s.phone)) throw bad('الرقم ده له حساب بالفعل');\n"
    "    const uid = Number(D.db.prepare('INSERT INTO users(username,name,role,salt,hash,perms,phone,email,google_sub,active,must_change,created_at) VALUES(?,?,?,?,?,?,?,?,?,1,0,?)').run(s.phone, s.name, ROLE, null, null, JSON.stringify({ kind: s.kind }), s.phone, s.email || null, null, D.now()).lastInsertRowid);\n"
    "    D.db.prepare('UPDATE signups SET user_id=? WHERE id=?').run(uid, s.id); user = D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);\n"
    "  }\n"
    "  if (!user) throw bad('حساب المتقدّم غير موجود');")

# 6) approve: a join request has no documents yet (they are collected after the account exists)
rep("      if (!docs.filter(d => !d.optional).length) throw bad(",
    "      if (!s.no_account && !docs.filter(d => !d.optional).length) throw bad(")
rep("const left = docs.filter(d => d.status !== DOC.ok && !(d.optional && d.status === DOC.need)); if (left.length) throw bad(",
    "const left = s.no_account ? [] : docs.filter(d => d.status !== DOC.ok && !(d.optional && d.status === DOC.need)); if (left.length) throw bad(")

# 7) review modal data: email + how they came in
rep("const user = D.db.prepare('SELECT username,email,google_sub,last_login FROM users WHERE id=?').get(s.user_id) || {};",
    "const user = D.db.prepare('SELECT username,email,google_sub,last_login FROM users WHERE id=?').get(s.user_id) || {};")
rep("username: user.username || '', email: user.email || '', via: user.google_sub ? 'جوجل' : 'الموبايل',",
    "username: user.username || '', email: user.email || s.email || '', via: s.no_account ? 'الموقع — طلب انضمام' : user.google_sub ? 'جوجل' : 'الموبايل',")

io.open(p, "w", encoding="utf-8").write(s)
print("onboard.js patched")
