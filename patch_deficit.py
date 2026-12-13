import io, os, sys, time, shutil

ROOT = '/home/u203575446/domains/test.diziel.app/nodejs'
stamp = time.strftime('%Y%m%d-%H%M%S')
changed = []

def rd(p):
    with io.open(p, encoding='utf-8') as f:
        return f.read()

def wr(p, s):
    with io.open(p, 'w', encoding='utf-8') as f:
        f.write(s)

def patch(path, pairs):
    p = os.path.join(ROOT, path)
    s = rd(p)
    orig = s
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            print('ABORT %s: anchor found %d times: %r' % (path, n, old[:80]))
            sys.exit(2)
        s = s.replace(old, new)
    if s == orig:
        print('SKIP %s (already patched?)' % path); return
    bak = p + '.bak-deficit-' + stamp
    shutil.copy2(p, bak)
    wr(p, s)
    changed.append((path, bak))
    print('PATCHED %s (backup %s)' % (path, os.path.basename(bak)))

# 1) server.js: موديول جديد + مسار /api/deficit/*
patch('server.js', [
    ("const EXT_BOL = optReq('./bol.js'), EXT_PLACEPROF = optReq('./placeprofiles.js');",
     "const EXT_BOL = optReq('./bol.js'), EXT_PLACEPROF = optReq('./placeprofiles.js'), EXT_DEFICIT = optReq('./deficit.js');"),
    ("const mod = p[0] === 'bol' ? EXT_BOL : p[0] === 'place-profiles' ? EXT_PLACEPROF : null;",
     "const mod = p[0] === 'bol' ? EXT_BOL : p[0] === 'place-profiles' ? EXT_PLACEPROF : p[0] === 'deficit' ? EXT_DEFICIT : null;"),
])

# 2) public/index.html: تحميل ملف الشاشة
patch('public/index.html', [
    ('<script src="/social.js?v=x"></script>',
     '<script src="/social.js?v=x"></script><script src="/deficitview.js?v=1"></script>'),
])

# 3) public/app.js: مسار الشاشة في الستاف + مسار العميل + لينك تطبيق العميل
patch('public/app.js', [
    ("else if (k === 'requests') { if (!(S.meta.user.is_owner || ['admin', 'executive'].includes(S.meta.user.role))) main.append(h('p', { class: 'err' }, 'سجل الطلبات للإدارة بس (مدير النظام أو التنفيذي).')); else if (typeof pageRequestsReg === 'function') await pageRequestsReg(main); else main.append(h('p', { class: 'err' }, 'صفحة الطلبات مش متحمّلة.')); }",
     "else if (k === 'requests') { if (!(S.meta.user.is_owner || ['admin', 'executive'].includes(S.meta.user.role))) main.append(h('p', { class: 'err' }, 'سجل الطلبات للإدارة بس (مدير النظام أو التنفيذي).')); else if (typeof pageRequestsReg === 'function') await pageRequestsReg(main); else main.append(h('p', { class: 'err' }, 'صفحة الطلبات مش متحمّلة.')); }\n    else if (k === 'deficit') { if (typeof pageDeficit === 'function') await pageDeficit(main); else main.append(h('p', { class: 'err' }, 'شاشة العجز والشكاوي مش متحمّلة.')); }"),
    ("    if (k === 'pay') return portalPay();",
     "    if (k === 'pay') return portalPay();\n    if (k === 'deficit' && typeof pageDeficitPortal === 'function') return pageDeficitPortal();"),
    ("    items.push(['contracts', 'عقودي', 'proj']);",
     "    items.push(['contracts', 'عقودي', 'proj']);\n    items.push(['deficit', 'العجز والشكاوي', 'list']);"),
])

print('CHANGED', changed)
