// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Arabic (`ar`).
class DzStringsAr extends DzStrings {
  DzStringsAr([String locale = 'ar']) : super(locale);

  @override
  String get empty_shipments_title => 'مفيش شحنات لسه';

  @override
  String get empty_shipments_body =>
      'أول ما تعمل طلب نقل، الشحنة هتظهر هنا مع حالتها.';

  @override
  String get empty_shipments_action => 'اطلب نقل';

  @override
  String get empty_repair_payments_title => 'مفيش دفعات إصلاح';

  @override
  String get empty_repair_payments_body =>
      'سجّل أول دفعة ورشة عشان حساب العربية يفضل مظبوط.';

  @override
  String get empty_repair_payments_action => 'ضيف دفعة';

  @override
  String get empty_tasks_title => 'مفيش مهام عليك دلوقتي';

  @override
  String get empty_tasks_body => 'خلصت اللي عليك. أي مهمة جديدة هتظهر هنا.';

  @override
  String get empty_quotes_title => 'مفيش عروض على الطلب ده';

  @override
  String get empty_quotes_body =>
      'لسه مفيش ناقلين قدموا سعر. هنبلغك أول ما يوصل عرض.';

  @override
  String get empty_quotes_action => 'تحديث';

  @override
  String get empty_drivers_title => 'مفيش سائقين على حسابك';

  @override
  String get empty_drivers_body =>
      'ضيف سائق وابعتله كود الدخول عشان يبدأ يستلم رحلات.';

  @override
  String get empty_drivers_action => 'ضيف سائق';

  @override
  String get empty_vehicles_title => 'مفيش عربيات مسجلة';

  @override
  String get empty_vehicles_body =>
      'سجّل أول عربية بمواصفاتها عشان تربطها بالرحلات.';

  @override
  String get empty_vehicles_action => 'ضيف عربية';

  @override
  String get empty_statement_title => 'مفيش حركات في الفترة دي';

  @override
  String get empty_statement_body => 'جرّب تغيّر التاريخ أو وسّع الفترة.';

  @override
  String get empty_statement_action => 'تغيير الفترة';

  @override
  String get empty_notifications_title => 'مفيش تنبيهات جديدة';

  @override
  String get empty_notifications_body =>
      'كل حاجة تمام. هنبلغك أول ما يحصل جديد.';

  @override
  String get empty_search_title => 'مفيش نتايج';

  @override
  String get empty_search_body => 'جرّب كلمة تانية أو رقم العربية.';

  @override
  String get empty_search_action => 'مسح البحث';

  @override
  String get empty_documents_title => 'مفيش مستندات مرفوعة';

  @override
  String get empty_documents_body =>
      'ارفع رخصة العربية والبطاقة عشان الحساب يفضل مفتوح.';

  @override
  String get empty_documents_action => 'ارفع مستند';

  @override
  String get empty_offline_title => 'مفيش اتصال بالنت';

  @override
  String get empty_offline_body => 'اتأكد من الشبكة وجرّب تاني.';

  @override
  String get empty_offline_action => 'جرّب تاني';

  @override
  String get error_field_phone_invalid_body => 'رقم الموبايل لازم 11 رقم';

  @override
  String get error_save_failed_body => 'مقدرناش نحفظ الدفعة';

  @override
  String get error_save_failed_action => 'جرّب تاني';

  @override
  String get error_load_failed_title => 'مش قادرين نجيب البيانات';

  @override
  String get error_load_failed_body => 'اتأكد من النت وجرّب تاني.';

  @override
  String get error_load_failed_action => 'جرّب تاني';

  @override
  String get error_401_title => 'انتهت الجلسة';

  @override
  String get error_401_body => 'سجّل الدخول تاني عشان تكمل.';

  @override
  String get error_401_action => 'تسجيل الدخول';

  @override
  String get error_403_body => 'الحساب ده مش مسموح له بالإجراء ده.';

  @override
  String get error_404_body => 'الحاجة دي مش موجودة. يمكن اتشالت.';

  @override
  String get error_404_action => 'رجوع';

  @override
  String get error_409_body => 'حد تاني عدّل نفس الحاجة. حدّث وشوف.';

  @override
  String get error_409_action => 'تحديث';

  @override
  String get error_422_body => 'في بيانات ناقصة أو غلط.';

  @override
  String get error_429_body => 'محاولات كتير. استنى شوية وجرّب تاني.';

  @override
  String get error_5xx_body => 'حصلت مشكلة عندنا. جرّب تاني بعد شوية.';

  @override
  String get error_5xx_action => 'جرّب تاني';

  @override
  String get error_offline_body => 'النت وقع. اتأكد من الاتصال وجرّب تاني.';

  @override
  String get error_offline_action => 'جرّب تاني';

  @override
  String get action_request_shipment => 'اطلب نقل';

  @override
  String get action_add_payment => 'ضيف دفعة';

  @override
  String get action_refresh => 'تحديث';

  @override
  String get action_add_driver => 'ضيف سائق';

  @override
  String get action_add_vehicle => 'ضيف عربية';

  @override
  String get action_change_period => 'تغيير الفترة';

  @override
  String get action_clear_search => 'مسح البحث';

  @override
  String get action_upload_document => 'ارفع مستند';

  @override
  String get action_retry => 'جرّب تاني';

  @override
  String get action_login => 'تسجيل الدخول';

  @override
  String get action_back => 'رجوع';
}
