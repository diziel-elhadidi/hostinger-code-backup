import io

p = "public/app.js"
s = io.open(p, encoding="utf-8").read()

a = "const actReason = left ? "
b = "const actReason = s.no_account ? '' : left ? "
assert s.count(a) == 1, ("actReason", s.count(a))
s = s.replace(a, b, 1)

c = r". ادخل برقم موبايلك وكلمة المرور من هنا:\n${location.origin}/${s.kind}/"
d = r". ${s.no_account ? 'ادخل بإيميلك وكود الدخول من هنا' : 'ادخل برقم موبايلك وكلمة المرور من هنا'}:\n${location.origin}/${s.kind}/"
assert s.count(c) == 1, ("msg", s.count(c))
s = s.replace(c, d, 1)

io.open(p, "w", encoding="utf-8").write(s)
print("app.js patched: actReason + activation message")
