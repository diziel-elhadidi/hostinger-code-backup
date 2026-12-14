import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_ar.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of DzStrings
/// returned by `DzStrings.of(context)`.
///
/// Applications need to include `DzStrings.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: DzStrings.localizationsDelegates,
///   supportedLocales: DzStrings.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the DzStrings.supportedLocales
/// property.
abstract class DzStrings {
  DzStrings(String locale)
      : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static DzStrings of(BuildContext context) {
    return Localizations.of<DzStrings>(context, DzStrings)!;
  }

  static const LocalizationsDelegate<DzStrings> delegate = _DzStringsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
    delegate,
    GlobalMaterialLocalizations.delegate,
    GlobalCupertinoLocalizations.delegate,
    GlobalWidgetsLocalizations.delegate,
  ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[Locale('ar')];

  /// حالة فاضية — عنوان. الشاشة: الشحنات — تطبيق العميل
  ///
  /// In ar, this message translates to:
  /// **'مفيش شحنات لسه'**
  String get empty_shipments_title;

  /// حالة فاضية — سطر الشرح. الشاشة: الشحنات — تطبيق العميل
  ///
  /// In ar, this message translates to:
  /// **'أول ما تعمل طلب نقل، الشحنة هتظهر هنا مع حالتها.'**
  String get empty_shipments_body;

  /// حالة فاضية — نص الزرار. الشاشة: الشحنات — تطبيق العميل
  ///
  /// In ar, this message translates to:
  /// **'اطلب نقل'**
  String get empty_shipments_action;

  /// حالة فاضية — عنوان. الشاشة: دفعات الإصلاح — تطبيق الشريك
  ///
  /// In ar, this message translates to:
  /// **'مفيش دفعات إصلاح'**
  String get empty_repair_payments_title;

  /// حالة فاضية — سطر الشرح. الشاشة: دفعات الإصلاح — تطبيق الشريك
  ///
  /// In ar, this message translates to:
  /// **'سجّل أول دفعة ورشة عشان حساب العربية يفضل مظبوط.'**
  String get empty_repair_payments_body;

  /// حالة فاضية — نص الزرار. الشاشة: دفعات الإصلاح — تطبيق الشريك
  ///
  /// In ar, this message translates to:
  /// **'ضيف دفعة'**
  String get empty_repair_payments_action;

  /// حالة فاضية — عنوان. الشاشة: المهام — تطبيق الموظفين
  ///
  /// In ar, this message translates to:
  /// **'مفيش مهام عليك دلوقتي'**
  String get empty_tasks_title;

  /// حالة فاضية — سطر الشرح. الشاشة: المهام — تطبيق الموظفين
  ///
  /// In ar, this message translates to:
  /// **'خلصت اللي عليك. أي مهمة جديدة هتظهر هنا.'**
  String get empty_tasks_body;

  /// حالة فاضية — عنوان. الشاشة: عروض الأسعار — العميل
  ///
  /// In ar, this message translates to:
  /// **'مفيش عروض على الطلب ده'**
  String get empty_quotes_title;

  /// حالة فاضية — سطر الشرح. الشاشة: عروض الأسعار — العميل
  ///
  /// In ar, this message translates to:
  /// **'لسه مفيش ناقلين قدموا سعر. هنبلغك أول ما يوصل عرض.'**
  String get empty_quotes_body;

  /// حالة فاضية — نص الزرار. الشاشة: عروض الأسعار — العميل
  ///
  /// In ar, this message translates to:
  /// **'تحديث'**
  String get empty_quotes_action;

  /// حالة فاضية — عنوان. الشاشة: الفريق والسائقين — الشريك
  ///
  /// In ar, this message translates to:
  /// **'مفيش سائقين على حسابك'**
  String get empty_drivers_title;

  /// حالة فاضية — سطر الشرح. الشاشة: الفريق والسائقين — الشريك
  ///
  /// In ar, this message translates to:
  /// **'ضيف سائق وابعتله كود الدخول عشان يبدأ يستلم رحلات.'**
  String get empty_drivers_body;

  /// حالة فاضية — نص الزرار. الشاشة: الفريق والسائقين — الشريك
  ///
  /// In ar, this message translates to:
  /// **'ضيف سائق'**
  String get empty_drivers_action;

  /// حالة فاضية — عنوان. الشاشة: العربيات — الشريك
  ///
  /// In ar, this message translates to:
  /// **'مفيش عربيات مسجلة'**
  String get empty_vehicles_title;

  /// حالة فاضية — سطر الشرح. الشاشة: العربيات — الشريك
  ///
  /// In ar, this message translates to:
  /// **'سجّل أول عربية بمواصفاتها عشان تربطها بالرحلات.'**
  String get empty_vehicles_body;

  /// حالة فاضية — نص الزرار. الشاشة: العربيات — الشريك
  ///
  /// In ar, this message translates to:
  /// **'ضيف عربية'**
  String get empty_vehicles_action;

  /// حالة فاضية — عنوان. الشاشة: كشف الحساب — الشريك
  ///
  /// In ar, this message translates to:
  /// **'مفيش حركات في الفترة دي'**
  String get empty_statement_title;

  /// حالة فاضية — سطر الشرح. الشاشة: كشف الحساب — الشريك
  ///
  /// In ar, this message translates to:
  /// **'جرّب تغيّر التاريخ أو وسّع الفترة.'**
  String get empty_statement_body;

  /// حالة فاضية — نص الزرار. الشاشة: كشف الحساب — الشريك
  ///
  /// In ar, this message translates to:
  /// **'تغيير الفترة'**
  String get empty_statement_action;

  /// حالة فاضية — عنوان. الشاشة: التنبيهات
  ///
  /// In ar, this message translates to:
  /// **'مفيش تنبيهات جديدة'**
  String get empty_notifications_title;

  /// حالة فاضية — سطر الشرح. الشاشة: التنبيهات
  ///
  /// In ar, this message translates to:
  /// **'كل حاجة تمام. هنبلغك أول ما يحصل جديد.'**
  String get empty_notifications_body;

  /// حالة فاضية — عنوان. الشاشة: البحث
  ///
  /// In ar, this message translates to:
  /// **'مفيش نتايج'**
  String get empty_search_title;

  /// حالة فاضية — سطر الشرح. الشاشة: البحث
  ///
  /// In ar, this message translates to:
  /// **'جرّب كلمة تانية أو رقم العربية.'**
  String get empty_search_body;

  /// حالة فاضية — نص الزرار. الشاشة: البحث
  ///
  /// In ar, this message translates to:
  /// **'مسح البحث'**
  String get empty_search_action;

  /// حالة فاضية — عنوان. الشاشة: المستندات
  ///
  /// In ar, this message translates to:
  /// **'مفيش مستندات مرفوعة'**
  String get empty_documents_title;

  /// حالة فاضية — سطر الشرح. الشاشة: المستندات
  ///
  /// In ar, this message translates to:
  /// **'ارفع رخصة العربية والبطاقة عشان الحساب يفضل مفتوح.'**
  String get empty_documents_body;

  /// حالة فاضية — نص الزرار. الشاشة: المستندات
  ///
  /// In ar, this message translates to:
  /// **'ارفع مستند'**
  String get empty_documents_action;

  /// حالة فاضية — عنوان. الشاشة: مفيش نت
  ///
  /// In ar, this message translates to:
  /// **'مفيش اتصال بالنت'**
  String get empty_offline_title;

  /// حالة فاضية — سطر الشرح. الشاشة: مفيش نت
  ///
  /// In ar, this message translates to:
  /// **'اتأكد من الشبكة وجرّب تاني.'**
  String get empty_offline_body;

  /// حالة فاضية — نص الزرار. الشاشة: مفيش نت
  ///
  /// In ar, this message translates to:
  /// **'جرّب تاني'**
  String get empty_offline_action;

  /// خطأ تحت الحقل — مثال — نص الرسالة. الشكل: field
  ///
  /// In ar, this message translates to:
  /// **'رقم الموبايل لازم 11 رقم'**
  String get error_field_phone_invalid_body;

  /// خطأ سنيكبار بعد إجراء — مثال — نص الرسالة. الشكل: snackbar
  ///
  /// In ar, this message translates to:
  /// **'مقدرناش نحفظ الدفعة'**
  String get error_save_failed_body;

  /// خطأ سنيكبار بعد إجراء — مثال — نص الإجراء. الشكل: snackbar
  ///
  /// In ar, this message translates to:
  /// **'جرّب تاني'**
  String get error_save_failed_action;

  /// خطأ الشاشة ماجاتش — مثال — عنوان. الشكل: screen
  ///
  /// In ar, this message translates to:
  /// **'مش قادرين نجيب البيانات'**
  String get error_load_failed_title;

  /// خطأ الشاشة ماجاتش — مثال — نص الرسالة. الشكل: screen
  ///
  /// In ar, this message translates to:
  /// **'اتأكد من النت وجرّب تاني.'**
  String get error_load_failed_body;

  /// خطأ الشاشة ماجاتش — مثال — نص الإجراء. الشكل: screen
  ///
  /// In ar, this message translates to:
  /// **'جرّب تاني'**
  String get error_load_failed_action;

  /// خطأ 401 — عنوان. الشكل: block
  ///
  /// In ar, this message translates to:
  /// **'انتهت الجلسة'**
  String get error_401_title;

  /// خطأ 401 — نص الرسالة. الشكل: block
  ///
  /// In ar, this message translates to:
  /// **'سجّل الدخول تاني عشان تكمل.'**
  String get error_401_body;

  /// خطأ 401 — نص الإجراء. الشكل: block
  ///
  /// In ar, this message translates to:
  /// **'تسجيل الدخول'**
  String get error_401_action;

  /// خطأ 403 — نص الرسالة. الشكل: snackbar
  ///
  /// In ar, this message translates to:
  /// **'الحساب ده مش مسموح له بالإجراء ده.'**
  String get error_403_body;

  /// خطأ 404 — نص الرسالة. الشكل: screen
  ///
  /// In ar, this message translates to:
  /// **'الحاجة دي مش موجودة. يمكن اتشالت.'**
  String get error_404_body;

  /// خطأ 404 — نص الإجراء. الشكل: screen
  ///
  /// In ar, this message translates to:
  /// **'رجوع'**
  String get error_404_action;

  /// خطأ 409 — نص الرسالة. الشكل: snackbar
  ///
  /// In ar, this message translates to:
  /// **'حد تاني عدّل نفس الحاجة. حدّث وشوف.'**
  String get error_409_body;

  /// خطأ 409 — نص الإجراء. الشكل: snackbar
  ///
  /// In ar, this message translates to:
  /// **'تحديث'**
  String get error_409_action;

  /// خطأ 400 / 422 — نص الرسالة. الشكل: field
  ///
  /// In ar, this message translates to:
  /// **'في بيانات ناقصة أو غلط.'**
  String get error_422_body;

  /// خطأ 429 — نص الرسالة. الشكل: snackbar
  ///
  /// In ar, this message translates to:
  /// **'محاولات كتير. استنى شوية وجرّب تاني.'**
  String get error_429_body;

  /// خطأ 5xx — نص الرسالة. الشكل: screen
  ///
  /// In ar, this message translates to:
  /// **'حصلت مشكلة عندنا. جرّب تاني بعد شوية.'**
  String get error_5xx_body;

  /// خطأ 5xx — نص الإجراء. الشكل: screen
  ///
  /// In ar, this message translates to:
  /// **'جرّب تاني'**
  String get error_5xx_action;

  /// خطأ مفيش شبكة / تايم آوت — نص الرسالة. الشكل: screen
  ///
  /// In ar, this message translates to:
  /// **'النت وقع. اتأكد من الاتصال وجرّب تاني.'**
  String get error_offline_body;

  /// خطأ مفيش شبكة / تايم آوت — نص الإجراء. الشكل: screen
  ///
  /// In ar, this message translates to:
  /// **'جرّب تاني'**
  String get error_offline_action;

  /// نص زرار مشترك، يتستخدم في الحالات الفاضية ورسائل الخطأ على السواء
  ///
  /// In ar, this message translates to:
  /// **'اطلب نقل'**
  String get action_request_shipment;

  /// نص زرار مشترك، يتستخدم في الحالات الفاضية ورسائل الخطأ على السواء
  ///
  /// In ar, this message translates to:
  /// **'ضيف دفعة'**
  String get action_add_payment;

  /// نص زرار مشترك، يتستخدم في الحالات الفاضية ورسائل الخطأ على السواء
  ///
  /// In ar, this message translates to:
  /// **'تحديث'**
  String get action_refresh;

  /// نص زرار مشترك، يتستخدم في الحالات الفاضية ورسائل الخطأ على السواء
  ///
  /// In ar, this message translates to:
  /// **'ضيف سائق'**
  String get action_add_driver;

  /// نص زرار مشترك، يتستخدم في الحالات الفاضية ورسائل الخطأ على السواء
  ///
  /// In ar, this message translates to:
  /// **'ضيف عربية'**
  String get action_add_vehicle;

  /// نص زرار مشترك، يتستخدم في الحالات الفاضية ورسائل الخطأ على السواء
  ///
  /// In ar, this message translates to:
  /// **'تغيير الفترة'**
  String get action_change_period;

  /// نص زرار مشترك، يتستخدم في الحالات الفاضية ورسائل الخطأ على السواء
  ///
  /// In ar, this message translates to:
  /// **'مسح البحث'**
  String get action_clear_search;

  /// نص زرار مشترك، يتستخدم في الحالات الفاضية ورسائل الخطأ على السواء
  ///
  /// In ar, this message translates to:
  /// **'ارفع مستند'**
  String get action_upload_document;

  /// نص زرار مشترك، يتستخدم في الحالات الفاضية ورسائل الخطأ على السواء
  ///
  /// In ar, this message translates to:
  /// **'جرّب تاني'**
  String get action_retry;

  /// نص زرار مشترك، يتستخدم في الحالات الفاضية ورسائل الخطأ على السواء
  ///
  /// In ar, this message translates to:
  /// **'تسجيل الدخول'**
  String get action_login;

  /// نص زرار مشترك، يتستخدم في الحالات الفاضية ورسائل الخطأ على السواء
  ///
  /// In ar, this message translates to:
  /// **'رجوع'**
  String get action_back;
}

class _DzStringsDelegate extends LocalizationsDelegate<DzStrings> {
  const _DzStringsDelegate();

  @override
  Future<DzStrings> load(Locale locale) {
    return SynchronousFuture<DzStrings>(lookupDzStrings(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['ar'].contains(locale.languageCode);

  @override
  bool shouldReload(_DzStringsDelegate old) => false;
}

DzStrings lookupDzStrings(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'ar':
      return DzStringsAr();
  }

  throw FlutterError(
      'DzStrings.delegate failed to load unsupported locale "$locale". This is likely '
      'an issue with the localizations generation tool. Please file an issue '
      'on GitHub with a reproducible sample app and the gen-l10n configuration '
      'that was used.');
}
