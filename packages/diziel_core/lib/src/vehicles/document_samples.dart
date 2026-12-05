import 'package:flutter/material.dart';

import '../models/account.dart';
import 'vehicle_gallery.dart';

/// Illustrative sample of a document people upload at registration, shown
/// before the camera opens so they know what a clear photo looks like.
/// Every sample is marked SAMPLE and the face photo is replaced with a
/// neutral avatar, so no real person appears in the app.
class DocumentSample {
  const DocumentSample({required this.code, required this.titleAr, required this.image, required this.tipsAr, required this.roles, this.optional = false});

  final String code;
  final String titleAr;
  final String image;
  final List<String> tipsAr;
  final Set<AppRole> roles;
  final bool optional;

  ImageProvider get imageProvider => AssetImage('assets/images/documents/$image', package: 'diziel_core');
}

const _clearPhoto = ['في نور كويس ومن غير فلاش', 'كل الكلام والأرقام مقروءة', 'المستند كله باين في الصورة'];

const documentSamples = <DocumentSample>[
  DocumentSample(
    code: 'national_id',
    titleAr: 'البطاقة الشخصية (الوش والضهر)',
    image: 'national_id_sample.jpg',
    tipsAr: ['صوّر الوش والضهر كل واحد لوحده', ..._clearPhoto],
    roles: {AppRole.client, AppRole.driver, AppRole.owner, AppRole.agent},
  ),
  DocumentSample(
    code: 'driver_license',
    titleAr: 'رخصة القيادة',
    image: 'driver_license_sample.jpg',
    tipsAr: ['لازم تكون سارية', 'درجة الرخصة باينة', ..._clearPhoto],
    roles: {AppRole.driver},
  ),
  DocumentSample(
    code: 'criminal_record',
    titleAr: 'الفيش الجنائي',
    image: 'criminal_record_sample.jpg',
    tipsAr: ['اختياري، بيزوّد ثقة أصحاب العربيات فيك', 'الصفحة كلها والختم باينين'],
    roles: {AppRole.driver},
    optional: true,
  ),
  DocumentSample(
    code: 'vehicle_license',
    titleAr: 'رخصة العربية',
    image: 'vehicle_license_sample.jpg',
    tipsAr: ['صوّر الصفحتين مفتوحين', 'رخصة لكل رأس ولكل مقطورة', ..._clearPhoto],
    roles: {AppRole.owner, AppRole.agent},
  ),
  DocumentSample(
    code: 'commercial_register',
    titleAr: 'مستخرج السجل التجاري',
    image: 'commercial_register_sample.jpg',
    tipsAr: ['مستخرج حديث', 'النشاط ورقم السجل باينين'],
    roles: {AppRole.owner, AppRole.agent, AppRole.client},
  ),
  DocumentSample(
    code: 'tax_card',
    titleAr: 'البطاقة الضريبية',
    image: 'tax_card_sample.jpg',
    tipsAr: ['لازم تكون سارية', 'الرقم الضريبي مقروء'],
    roles: {AppRole.owner, AppRole.agent, AppRole.client},
  ),
];

List<DocumentSample> documentSamplesFor(AppRole role) => documentSamples.where((d) => d.roles.contains(role)).toList();

/// "المستندات المطلوبة" for one role, each with its illustrative sample.
class RequiredDocumentsView extends StatelessWidget {
  const RequiredDocumentsView({super.key, required this.role});

  final AppRole role;

  @override
  Widget build(BuildContext context) {
    final docs = documentSamplesFor(role);
    if (docs.isEmpty) return const SizedBox.shrink();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('المستندات المطلوبة (${role.labelAr})', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 4),
        Text('دي صور إيضاحية تشوف منها شكل الصورة المطلوبة قبل ما تصوّر مستندك.',
            style: Theme.of(context).textTheme.bodySmall),
        const SizedBox(height: 8),
        for (final d in docs)
          DocumentSampleCard(
            title: d.optional ? '${d.titleAr} (اختياري)' : d.titleAr,
            image: d.imageProvider,
            tips: d.tipsAr,
          ),
      ],
    );
  }
}
