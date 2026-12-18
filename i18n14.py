import io, sys, json
p = 'public/i18n-en.js'
s = io.open(p, encoding='utf-8').read()
pairs = [
 ("معدات تأمين الحمولة", "Cargo securing equipment"),
 ("معدات تأمين الحمولة عند الناقلين", "Cargo securing equipment at carriers"),
 ("صلاحية الفحص 180 يوم", "Inspection validity 180 days"),
 ("صلاحية الفحص", "Inspection validity"),
 ("ناقلين عندهم مشكلة", "Carriers with issues"),
 ("بند ناقص", "Missing item"),
 ("بند فحصه منتهي", "Expired inspection"),
 ("إجمالي البنود المرصودة", "Total recorded items"),
 ("آخر فحص", "Last inspection"),
 ("صالح لحد", "Valid until"),
 ("مش مسجل", "Not recorded"),
 ("فحص منتهي", "Inspection expired"),
 ("ناقص", "Missing"),
 ("تسجيل فحص", "Record inspection"),
 ("كود الناقل", "Carrier code"),
 ("ملاحظة (اختياري)", "Note (optional)"),
 ("لا توجد معدات ناقصة أو منتهية عند أي ناقل.", "No missing or expired equipment at any carrier."),
]
add = []
for ar, en in pairs:
    key = '"' + ar + '":'
    if key in s:
        continue
    add.append('"' + ar + '":"' + en + '",')
if not add:
    print('nothing to add')
    sys.exit(0)
i = s.rstrip().rfind('}')
if i < 0:
    print('NO END'); sys.exit(2)
s = s[:i] + '\n'.join(add) + '\n' + s[i:]
io.open(p, 'w', encoding='utf-8').write(s)
print('added ' + str(len(add)))
