#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""mp-step5-payout.py — حارس الصرف على حق صاحب العربية في مسار القيود.

البند ٤٥٢: «مفيش إنفاق بدون المالك». القفل بيتكتب عند التحميل (`ownerlock.lock`)،
والحارس ده بيمنع إن فلوس تطلع لصاحب العربية قبل القفل أو أكبر من المقفول.

بيتكتب على مسار منفصل. مابيكتبش على برود. بيكتب `server.js.new` جنب الأصل.

الاستخدام: python3 mp-step5-payout.py <مسار-الشجرة>
"""
import io, os, sys

BLOCK = (
"    if (full.type === 'سداد لمورد' && full.operation) { const _ol = comp.maps.ops.get(full.operation);\n"
"      if (_ol && [_ol._o1, _ol._o2].filter(Boolean).includes(full.party)) {\n"
"        const _paid = (comp.R.ledger || []).filter((r) => r.operation === full.operation && r.party === full.party && r.type === 'سداد لمورد' && !r._void && String(r.void || '') !== 'نعم' && (!existing || r.code !== existing.code)).reduce((a, r) => a + (+r.net || 0), 0);\n"
"        try { require('./ownerlock').guardPayout(full.operation, full.net, u, input, _paid); }\n"
"        catch (_e) { if (_e && _e.status === 400) throw bad(_e.message); throw _e; }\n"
"      } }   // حارس حق صاحب العربية: مفيش صرف قبل القفل ولا أكبر من المقفول (ownerlock)\n")

ANCHOR = "    if (full.type === 'سداد لمورد' && full.operation) { const o = comp.maps.ops.get(full.operation);"


def main():
    if len(sys.argv) < 2:
        print('usage: python3 mp-step5-payout.py <tree>')
        return 2
    p = os.path.join(sys.argv[1], 'server.js')
    if not os.path.exists(p):
        print('الملف مش موجود: ' + p)
        return 1
    s = io.open(p, encoding='utf-8').read()

    if "require('./ownerlock').guardPayout" in s:
        print('مرفوض — الحارس موصول بالفعل')
        return 1
    n = s.count(ANCHOR)
    if n != 1:
        print('مرفوض — المرساة ظهرت %d مرة (المتوقع ١)' % n)
        return 1
    if "if (e === 'ledger') {" not in s:
        print('مرفوض — مش لاقي بلوك القيود')
        return 1

    s = s.replace(ANCHOR, BLOCK + ANCHOR, 1)

    checks = [
        ("require('./ownerlock').guardPayout(full.operation, full.net, u, input, _paid)", 1, 'الحارس'),
        ("const _paid = (comp.R.ledger || []).filter", 1, 'حساب المصروف قبل كده'),
    ]
    okall = True
    for needle, want, label in checks:
        got = s.count(needle)
        print(('ok  ' if got == want else '✖   ') + '%s ×%d' % (label, got))
        okall = okall and got == want
    if not okall:
        return 1

    io.open(p + '.new', 'w', encoding='utf-8').write(s)
    print('\nALL_PATCHED — server.js. راجع الفروق وبعدين انقلها.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
