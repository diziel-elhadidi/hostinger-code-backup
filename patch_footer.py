import io

p = "public/app.js"
s = io.open(p, encoding="utf-8").read()
old = "h('nav', { class: 'lx-fc', 'aria-label': 'روابط مهمة' }, h('h4', {}, 'روابط مهمة'), L('/apps', 'التطبيقات')"
new = "h('nav', { class: 'lx-fc', 'aria-label': 'روابط مهمة' }, h('h4', {}, 'روابط مهمة'), h('a', { href: '/partners.html' }, 'انضم كمورد'), L('/apps', 'التطبيقات')"
assert s.count(old) == 1, "footer anchor not found once: %d" % s.count(old)
s = s.replace(old, new, 1)
io.open(p, "w", encoding="utf-8").write(s)
print("footer link added")
