import io, sys
p='public/app.js'; s=io.open(p,encoding='utf-8').read()
a="NAV.push(['carrierequip', 'معدات تأمين الحمولة']);   // بند ١٤: عدادات معدات تأمين الحمولة عند الناقلين"
if a not in s: print('A1'); sys.exit(2)
s=s.replace(a, a+"\nNAV.push(['employeesadmin', 'إدارة الموظفين']);   // بند ٢٤٢: شاشة إدارة الموظفين", 1)
d="    else if (k === 'carrierequip' && ['admin', 'executive', 'data', 'fleet_mgr', 'ops_mgr', 'operations', 'accountant'].includes(S.meta.user.role)) await pageCarrierEquip(main);"
if d not in s: print('A2'); sys.exit(2)
s=s.replace(d, d+"\n    else if (k === 'employeesadmin' && ['admin', 'executive'].includes(S.meta.user.role)) await pageEmployeesAdmin(main);", 1)
fn=io.open('/tmp/fn242.js',encoding='utf-8').read()
anchor="async function pageCarrierEquip(main) {"
if anchor not in s: print('A3'); sys.exit(2)
s=s.replace(anchor, fn+"\n"+anchor, 1)
io.open(p,'w',encoding='utf-8').write(s)
print('ok')
