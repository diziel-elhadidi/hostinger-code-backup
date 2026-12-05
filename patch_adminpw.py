import io, json, hashlib, re, sys
srv = 'server.js'
s = io.open(srv, encoding='utf-8').read()
old = "else if (!(await MCP.route({ req, res, url, dispatch: handle, ip: clientIp(req) }))) serveStatic(req, res, url); }"
new = "else if (!(await require('./adminpw').route({ req, res, url })) && !(await MCP.route({ req, res, url, dispatch: handle, ip: clientIp(req) }))) serveStatic(req, res, url); }"
if new in s:
    print('SERVER_ALREADY')
elif old not in s:
    print('SERVER_ANCHOR_MISSING'); sys.exit(1)
else:
    io.open(srv + '.bak-20261205-0722', 'w', encoding='utf-8').write(s)
    io.open(srv, 'w', encoding='utf-8').write(s.replace(old, new, 1)); print('SERVER_PATCHED')

app = 'public/app.js'
a = io.open(app, encoding='utf-8').read()
aold = "h('tr', { onclick: () => edit(u) }, h('td', {}, u.username),"
anew = "h('tr', { onclick: () => edit(u) }, h('td', {}, u.username, h('a', { class: 'btn ghost', href: '/admin/password?u=' + u.id, target: '_blank', rel: 'noopener', onclick: (ev) => ev.stopPropagation(), title: 'إعادة تعيين كلمة السر' }, ' · كلمة السر')),"
if anew in a:
    print('APP_ALREADY')
elif a.count(aold) != 1:
    print('APP_ANCHOR_COUNT', a.count(aold)); sys.exit(1)
else:
    io.open(app + '.bak-20261205-0722', 'w', encoding='utf-8').write(a)
    a2 = a.replace(aold, anew, 1)
    io.open(app, 'w', encoding='utf-8').write(a2); print('APP_PATCHED')
    h8 = hashlib.sha256(a2.encode('utf-8')).hexdigest()[:8]
    m = io.open('release-files.json', encoding='utf-8').read()
    m2 = m.replace('"public/app.js":"421fa21d"', '"public/app.js":"%s"' % h8, 1)
    if m2 == m: print('MANIFEST_NO_CHANGE')
    else:
        io.open('release-files.json.bak-20261205-0722', 'w', encoding='utf-8').write(m)
        io.open('release-files.json', 'w', encoding='utf-8').write(m2); print('MANIFEST_UPDATED', h8)
