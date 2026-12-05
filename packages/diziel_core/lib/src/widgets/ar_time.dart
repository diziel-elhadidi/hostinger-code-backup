/// Arabic "منذ ..." phrases with correct plural forms (دقيقة، دقيقتين، 3-10 دقائق، 11+ دقيقة).
String _unit(int n, String one, String two, String few, String many) {
  if (n == 1) return one;
  if (n == 2) return two;
  if (n >= 3 && n <= 10) return '$n $few';
  return '$n $many';
}

String arMinutes(int n) => _unit(n, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة');
String arHours(int n) => _unit(n, 'ساعة', 'ساعتين', 'ساعات', 'ساعة');
String arDays(int n) => _unit(n, 'يوم', 'يومين', 'أيام', 'يوم');

/// "منذ 4 دقائق" / "منذ ساعتين" / "منذ يومين".
String arAgo(Duration d) {
  if (d.inMinutes < 1) return 'الآن';
  if (d.inMinutes < 60) return 'منذ ${arMinutes(d.inMinutes)}';
  if (d.inHours < 24) return 'منذ ${arHours(d.inHours)}';
  return 'منذ ${arDays(d.inDays)}';
}
