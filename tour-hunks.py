import io, sys, shutil, time, subprocess
p = sys.argv[1]
s = io.open(p, encoding='utf-8').read()
edits = [
    ("route: '#/team', target: { sel: '#pmain .panel.team' }",
     "route: '#/me',   target: { sel: '#pmain .panel.team' }"),
    ("    co7: { title: 'راجع كشف الحساب', steps: ACCOUNT_STEPS, manual: true },",
     "    // co7 «راجع كشف الحساب» متشال مؤقتاً (05/12): بوابة الشركة مفيهاش شاشة كشف حساب\n    // ولا راوت #/account — الراوت بيرجع للرئيسية. بند ناقص في خطة العمل، مش جولة."),
]
for i, (old, new) in enumerate(edits, 1):
    n = s.count(old)
    if n != 1:
        sys.exit('STOP edit %d: found %d occurrences (expected 1) - nothing written' % (i, n))
    s = s.replace(old, new, 1)
guard = 'if (!u) throw bad("سجّل الدخول الأول");'
if guard not in s:
    sys.exit('STOP: auth guard line not found after edits')
bak = p + '.bak-co2co7-' + time.strftime('%Y%m%d-%H%M')
shutil.copy2(p, bak)
io.open(p, 'w', encoding='utf-8').write(s)
print('backup:', bak)
print('patched 2 hunks; guard intact:', guard in s)
r = subprocess.run(['node', '--check', p], capture_output=True, text=True)
print('node --check:', 'OK' if r.returncode == 0 else 'FAILED ' + r.stderr)
if r.returncode != 0:
    shutil.copy2(bak, p); sys.exit('reverted')
