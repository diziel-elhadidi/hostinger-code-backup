import io

p = "onboard.js"
s = io.open(p, encoding="utf-8").read()
orig = s


def rep(a, b):
    global s
    assert a in s, "MISSING: " + a[:80]
    s = s.replace(a, b, 1)


# 1) add signups.supplier_class column
rep("[['signup_docs', 'optional', 'INTEGER'], ['signups', 'client_class', 'TEXT']]",
    "[['signup_docs', 'optional', 'INTEGER'], ['signups', 'client_class', 'TEXT'], ['signups', 'supplier_class', 'TEXT']]")

# 2) expose in signupView
rep("client_class: s.client_class || '',",
    "client_class: s.client_class || '', supplier_class: s.supplier_class || '',")

# 3) record source + lang from the partners page
rep("const utm = {}; for (const k of ['source', 'medium', 'campaign', 'term', 'content']) if (u[k]) utm[k] = clip(u[k], 60);",
    "const utm = {}; for (const k of ['source', 'medium', 'campaign', 'term', 'content']) if (u[k]) utm[k] = clip(u[k], 60); if (b.source) utm.source = clip(b.source, 60); if (b.lang) utm.lang = clip(b.lang, 8);")

# 4) createApplicant accepts + stores supplier_class
rep("marketing, client_class }) {", "marketing, client_class, supplier_class }) {")
rep("INSERT INTO signups(user_id,kind,name,phone,contact,address,note,trucks_count,status,created_at,ip,agent,client_class) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    "INSERT INTO signups(user_id,kind,name,phone,contact,address,note,trucks_count,status,created_at,ip,agent,client_class,supplier_class) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
rep("D.now(), ip || null, agent || null, kind === 'client' && client_class === 'فرد' ? 'فرد' : null)",
    "D.now(), ip || null, agent || null, kind === 'client' && client_class === 'فرد' ? 'فرد' : null, supplier_class || null)")

# 5) server-side validation of supplier_class for supplier signups
rep("    let contact = clip(b.contact, 80);",
    "    const scls = clip(b.supplier_class, 10); if (kind === 'supplier' && scls !== 'عام' && scls !== 'فرد') throw bad('اختر نوع المورد: عام أو فرد');    // قرار ٤ ديسمبر: نوع المورد إلزامي من السيرفر مش من الفورم بس\n    let contact = clip(b.contact, 80);")
rep("marketing: b.marketing === true, client_class: clip(b.client_class, 10) });",
    "marketing: b.marketing === true, client_class: clip(b.client_class, 10), supplier_class: kind === 'supplier' ? scls : null });")

io.open(p, "w", encoding="utf-8").write(s)
print("patched", len(orig), "->", len(s))
