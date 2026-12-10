import io, os, sys, shutil, time

ROOT = os.path.expanduser('~/domains/test.diziel.app/nodejs')
p = os.path.join(ROOT, 'docs.js')
s = io.open(p, encoding='utf-8').read()

old_sig = "async function route({ req, res, url, p, method, u, send, readBody, bad, nf, forbid }) {\n  const isPortal"
new_sig = ("async function route(ctx) {\n"
           "  const { req, res, url, p, method, u, send, readBody, bad, nf, forbid } = ctx;\n"
           "  // مسارات تطبيقات الوكيل/المالك/السواق (منطق links.js و caracct.js): بتتنادى من هنا لأن portal.js بيمسك p[0] قبل أي موديول تاني\n"
           "  // وقرار Main 2026-12-07 إن portal.js و server.js كتابة وكيل النشر بس.\n"
           "  if (await require('./appapi').route(ctx)) return true;\n"
           "  const isPortal")

if 'appapi' in s:
    print('ALREADY PATCHED')
    sys.exit(0)
if old_sig not in s:
    print('ANCHOR NOT FOUND')
    sys.exit(1)

bak = p + '.bak-appapi-' + time.strftime('%Y%m%d-%H%M%S')
shutil.copy2(p, bak)
io.open(p, 'w', encoding='utf-8').write(s.replace(old_sig, new_sig, 1))
print('PATCHED backup=' + os.path.basename(bak))
