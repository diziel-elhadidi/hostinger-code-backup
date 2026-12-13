#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""باتش غرفة الوكلاء + شاشة العميل — أقل تعديل ممكن على server.js و app.js و index.html."""
import hashlib
import io
import json
import os
import shutil
import sys
import time

ROOT = os.path.dirname(os.path.abspath(__file__))
os.chdir(ROOT)
TS = time.strftime('%Y%m%d-%H%M%S')


def read(p):
    with io.open(p, 'r', encoding='utf-8') as f:
        return f.read()


def write(p, s):
    tmp = p + '.tmp-roomview'
    with io.open(tmp, 'w', encoding='utf-8') as f:
        f.write(s)
    os.replace(tmp, p)


def backup(p):
    if os.path.exists(p):
        shutil.copy2(p, p + '.bak-roomview-' + TS)


def sub1(text, old, new, label):
    n = text.count(old)
    if n != 1:
        print('FAIL %s: found %d occurrences' % (label, n))
        sys.exit(2)
    return text.replace(old, new, 1)


# ---------- ١) server.js ----------
srv = read('server.js')
for marker in ("require('./faceapprove')", "require('./acquire')", "require('./incomplete')"):
    if marker not in srv:
        print('ABORT: server.js مش فيه ' + marker)
        sys.exit(3)
if "require('./agentroom')" in srv:
    print('SKIP: server.js متباتش قبل كده')
else:
    backup('server.js')
    anchor = "  if (await require('./acquire').route2({ res, url, p, method, u, send, forbid })) return;"
    ins = (anchor + "\n"
           "  if (await require('./agentroom').route(ctx)) return;   // غرفة الوكلاء: كل وكيل بحالته وشغله المفتوح واللي واقف ومكسبه (بند محمد 2026-12-08)\n"
           "  if (await require('./clientroom').route(ctx)) return;   // شاشة العميل: نقلاته وبوليصة كل نقلة ومدفوعاته ومستنداته (بند محمد 2026-12-08)")
    srv = sub1(srv, anchor, ins, 'server.js routes')
    write('server.js', srv)
    print('OK server.js')

# ---------- ٢) public/app.js ----------
app = read('public/app.js')
for marker in ("pageFaceApprovals", "pageAcquirers", "pageIncomplete"):
    if marker not in app:
        print('ABORT: app.js مش فيه ' + marker + ' — تعديل الوكيل التاني ممكن يكون ضاع')
        sys.exit(4)
if 'agentroom' in app:
    print('SKIP: app.js متباتش قبل كده')
else:
    backup('public/app.js')
    app = sub1(app,
               "    else if (k === 'myroom') {",
               "    else if (k === 'agentroom') { if (typeof window.pageAgentRoom === 'function') await window.pageAgentRoom(main); else main.append(h('p', { class: 'err' }, 'غرفة الوكلاء مش متحمّلة.')); }\n"
               "    else if (k === 'myroom') {",
               'app.js route case')
    app = sub1(app,
               "NAV.push(['incomplete', 'مكملوش']);",
               "NAV.push(['agentroom', 'غرفة الوكلاء']);   // بند محمد 2026-12-08: كل وكيل بحالته وشغله ووقفه ومكسبه\n"
               "NAV.push(['incomplete', 'مكملوش']);",
               'app.js NAV')
    app = sub1(app,
               "'agents', 'supplier_change_requests']]",
               "'agents', 'agentroom', 'supplier_change_requests']]",
               'app.js NAV_GROUPS')
    app = sub1(app,
               "k === 'agents' ? !!(m.user.manager || m.user.finance || m.user.role === 'data') :",
               "k === 'agentroom' ? !!(m.user.manager || m.user.finance || m.user.role === 'data') : k === 'agents' ? !!(m.user.manager || m.user.finance || m.user.role === 'data') :",
               'app.js allowed()')
    app = sub1(app,
               "    if (k === 'deficit') {",
               "    if (k === 'room') return await window.pageClientRoom();   // شاشة العميل: نقلاته وبوالصه ومدفوعاته ومستنداته\n"
               "    if (k === 'deficit') {",
               'app.js portalRoute')
    app = sub1(app,
               "    items.push(['deficit', 'العجز والشكاوي', 'list']);",
               "    items.push(['room', 'غرفتي', 'doc']);   // شاشة العميل: نقلاته وبوليصة كل نقلة ومدفوعاته ومستنداته\n"
               "    items.push(['deficit', 'العجز والشكاوي', 'list']);",
               'app.js portalNav')
    write('public/app.js', app)
    print('OK public/app.js')

# ---------- ٣) public/index.html ----------
idx = read('public/index.html')
if '/roomview.css' in idx:
    print('SKIP: index.html متباتش قبل كده')
else:
    backup('public/index.html')
    idx = sub1(idx,
               '<link rel="stylesheet" href="/tech-table.css',
               '<link rel="stylesheet" href="/roomview.css?v=1">\n<link rel="stylesheet" href="/tech-table.css',
               'index.html css')
    idx = sub1(idx,
               '<script src="/ownerroom.js?v=1"></script>',
               '<script src="/ownerroom.js?v=1"></script><script src="/agentroom.js?v=1"></script><script src="/clientroom.js?v=1"></script>',
               'index.html js')
    write('public/index.html', idx)
    print('OK public/index.html')

# ---------- ٤) بصمة الأصول ----------
m = json.load(open('release-files.json', encoding='utf-8'))
h = m.setdefault('hashes', {})
changed = []
for f in ['public/app.js', 'public/index.html', 'public/agentroom.js', 'public/clientroom.js', 'public/roomview.css']:
    if os.path.exists(f):
        d = hashlib.sha1(open(f, 'rb').read()).hexdigest()[:20]
        if h.get(f) != d:
            h[f] = d
            changed.append(f)
backup('release-files.json')
with io.open('release-files.json', 'w', encoding='utf-8') as fh:
    json.dump(m, fh, ensure_ascii=False)
print('hashes updated: ' + ', '.join(changed))
print('DONE')
