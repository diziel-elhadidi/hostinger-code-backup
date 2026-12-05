import 'package:flutter/material.dart';

/// Built-in vehicle types with their photos. This is the starting set: the
/// real catalog lives in the backend and the admin adds new types from the
/// dashboard (spec §24), which then show up in orders and assignment.
enum VehicleComposition {
  tractorTrailer('قاطرة + مقطورة'),
  rigid('عربية واحدة'),
  tractorOnly('رأس بس');

  const VehicleComposition(this.labelAr);
  final String labelAr;
}

class VehicleTypeInfo {
  const VehicleTypeInfo({
    required this.code,
    required this.nameAr,
    required this.composition,
    required this.usesAr,
    required this.image,
  });

  final String code;
  final String nameAr;
  final VehicleComposition composition;
  final String usesAr;
  final String image;

  ImageProvider get imageProvider => AssetImage('assets/images/vehicles/$image', package: 'diziel_core');
}

const vehicleCatalog = <VehicleTypeInfo>[
  VehicleTypeInfo(code: 'tractor_trailer', nameAr: 'تريلا مقفولة', composition: VehicleComposition.tractorTrailer, usesAr: 'بضاعة عامة محتاجة حماية', image: 'tractor_trailer.jpg'),
  VehicleTypeInfo(code: 'flatbed', nameAr: 'فرش (سطحة)', composition: VehicleComposition.rigid, usesAr: 'حديد، خشب، مواد بناء', image: 'flatbed.jpg'),
  VehicleTypeInfo(code: 'sideboard', nameAr: 'جوانب', composition: VehicleComposition.tractorTrailer, usesAr: 'أسمنت، أجولة، بضاعة مرصوصة', image: 'sideboard.jpg'),
  VehicleTypeInfo(code: 'curtainside', nameAr: 'ستارة', composition: VehicleComposition.tractorTrailer, usesAr: 'تحميل من الجنب بالكلارك', image: 'curtainside.jpg'),
  VehicleTypeInfo(code: 'tipper', nameAr: 'قلاب', composition: VehicleComposition.tractorTrailer, usesAr: 'رمل، زلط، حمولة سائبة', image: 'tipper.jpg'),
  VehicleTypeInfo(code: 'refrigerated', nameAr: 'مبردة', composition: VehicleComposition.tractorTrailer, usesAr: 'أغذية وأدوية محتاجة تبريد', image: 'refrigerated.jpg'),
  VehicleTypeInfo(code: 'container', nameAr: 'حاويات', composition: VehicleComposition.tractorTrailer, usesAr: 'نقل حاويات من وإلى الموانئ', image: 'container.jpg'),
  VehicleTypeInfo(code: 'tanker', nameAr: 'صهريج', composition: VehicleComposition.tractorTrailer, usesAr: 'سوائل غير خطرة', image: 'tanker.jpg'),
  VehicleTypeInfo(code: 'lowbed', nameAr: 'لوبد', composition: VehicleComposition.tractorTrailer, usesAr: 'معدات وماكينات كبيرة', image: 'lowbed.jpg'),
  VehicleTypeInfo(code: 'car_carrier', nameAr: 'ناقلة عربيات', composition: VehicleComposition.tractorTrailer, usesAr: 'نقل عربيات ملاكي', image: 'car_carrier.jpg'),
  VehicleTypeInfo(code: 'jumbo_box', nameAr: 'جامبو', composition: VehicleComposition.rigid, usesAr: 'توزيع داخل المدن', image: 'jumbo_box.jpg'),
  VehicleTypeInfo(code: 'tractor_head', nameAr: 'رأس (قاطرة)', composition: VehicleComposition.tractorOnly, usesAr: 'تتسجل لوحدها وتتركب على مقطورة', image: 'tractor_head.jpg'),
];
