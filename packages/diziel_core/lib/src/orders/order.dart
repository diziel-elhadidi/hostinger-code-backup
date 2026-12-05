/// New order request (approved design, 27 Nov 2026; spec §8, §21, §22).
library;

enum OrderTiming {
  now('أقرب عربية متاحة'),
  book('حجز في ميعاد محدد');

  const OrderTiming(this.labelAr);
  final String labelAr;
}

enum OrderScope {
  local('محلي'),
  international('دولي');

  const OrderScope(this.labelAr);
  final String labelAr;
}

enum OrderKind {
  single('شحنة واحدة'),
  bulk('كذا عربية مع بعض'),
  contract('شحنات متكررة (عقد)');

  const OrderKind(this.labelAr);
  final String labelAr;
}

enum BodyType {
  flat('مسطحة'),
  closed('مقفول'),
  sides('جوانب'),
  refrigerated('تبريد'),
  tipper('قلاب'),
  tanker('صهريج');

  const BodyType(this.labelAr);
  final String labelAr;
}

/// Who pays a cost line.
enum CostParty {
  client('على العميل'),
  carrier('على الناقل'),
  included('شامل في السعر');

  const CostParty(this.labelAr);
  final String labelAr;
}

/// Detention (waiting) charged per extra day when nothing else is agreed.
const defaultDetentionPerDayEgp = 2000;

class Parcel {
  const Parcel({
    required this.description,
    required this.lengthM,
    required this.widthM,
    required this.heightM,
    required this.weightTons,
    required this.count,
    required this.priceEgp,
  });

  final String description;
  final double lengthM;
  final double widthM;
  final double heightM;

  /// Total weight of all pieces of this parcel line.
  final double weightTons;
  final int count;

  /// Client's initial price for this line.
  final int priceEgp;

  double get volumeM3 => lengthM * widthM * heightM * count;

  /// Returns an Arabic error, or null when the line is valid.
  String? validate() {
    if (description.trim().isEmpty) return 'اكتب وصف الطرد';
    if ([lengthM, widthM, heightM].any((d) => d <= 0 || d > 30)) return 'الأبعاد لازم تكون أرقام موجبة ومعقولة (بالمتر)';
    if (weightTons <= 0 || weightTons > 100) return 'الوزن لازم يكون بين 0 و100 طن';
    if (count < 1) return 'العدد لازم يكون 1 على الأقل';
    if (priceEgp < 0) return 'السعر ما ينفعش يكون بالسالب';
    return null;
  }
}

class ReturnLeg {
  const ReturnLeg({required this.pickup, required this.dropoff, required this.cargo, required this.weightTons, required this.priceEgp, this.date});

  final String pickup;
  final String dropoff;
  final String cargo;
  final double weightTons;
  final int priceEgp;
  final DateTime? date;
}

class OrderTerms {
  const OrderTerms({
    required this.roadExpenses,
    required this.loadingUnloading,
    this.permits = '',
    this.customs,
    this.detentionAgreed = false,
    this.detentionPerDayEgp = defaultDetentionPerDayEgp,
  });

  final CostParty roadExpenses;
  final CostParty loadingUnloading;

  /// Port, factory or other entry permits needed for the trip.
  final String permits;

  /// International only: customs clearance and border fees.
  final CostParty? customs;
  final bool detentionAgreed;

  /// Applies automatically at 2,000 EGP/day unless another rate was agreed.
  final int detentionPerDayEgp;

  int get effectiveDetentionPerDay => detentionAgreed ? detentionPerDayEgp : defaultDetentionPerDayEgp;
}

class OrderDraft {
  OrderDraft({
    this.timing = OrderTiming.now,
    this.scheduledAt,
    this.scope = OrderScope.local,
    this.kind = OrderKind.single,
    this.vehicleType,
    this.cargo = '',
    this.tons = 0,
    this.bodyType = BodyType.flat,
    this.pickup = '',
    this.dropoff = '',
    this.trucks = 1,
    this.hazardous = false,
    List<Parcel>? parcels,
    this.returnLeg,
    this.terms = const OrderTerms(roadExpenses: CostParty.client, loadingUnloading: CostParty.client),
    this.notes = '',
  }) : parcels = parcels ?? [];

  OrderTiming timing;
  DateTime? scheduledAt;
  OrderScope scope;
  OrderKind kind;
  /// Name from the admin's truck types list on diziel.app.
  String? vehicleType;

  /// Cargo type in the client's words (حديد، أسمنت ...).
  String cargo;

  /// Load in tons, entered by the client. No limits are imposed here.
  double tons;
  BodyType bodyType;
  String pickup;
  String dropoff;
  int trucks;

  /// Hazardous and non-standard loads are refused for now (spec §26.5).
  bool hazardous;
  final List<Parcel> parcels;
  ReturnLeg? returnLeg;
  OrderTerms terms;
  String notes;

  double get totalWeightTons => parcels.fold(0, (s, p) => s + p.weightTons);
  double get totalVolumeM3 => parcels.fold(0, (s, p) => s + p.volumeM3);
  int get parcelsPriceEgp => parcels.fold(0, (s, p) => s + p.priceEgp);
  int get initialPriceEgp => parcelsPriceEgp + (returnLeg?.priceEgp ?? 0);

  /// All problems that block sending, in Arabic. Empty means ready.
  List<String> validate({DateTime? now}) {
    final errors = <String>[];
    if (pickup.trim().isEmpty) errors.add('اكتب مكان التحميل');
    if (dropoff.trim().isEmpty) errors.add('اكتب مكان التسليم');
    if (vehicleType == null) errors.add('اختار نوع العربية');
    if (tons <= 0) errors.add('اكتب الحمولة بالطن');
    if (cargo.trim().isEmpty && parcels.isEmpty) errors.add('اكتب نوع البضاعة');
    if (timing == OrderTiming.book) {
      if (scheduledAt == null) {
        errors.add('اختار ميعاد الحجز');
      } else if (scheduledAt!.isBefore(now ?? DateTime.now())) {
        errors.add('ميعاد الحجز لازم يكون بعد دلوقتي');
      }
    }
    if (kind != OrderKind.single && trucks < 2) errors.add('الطلب المجمّع أو العقد محتاج عربيتين على الأقل');
    for (var i = 0; i < parcels.length; i++) {
      final e = parcels[i].validate();
      if (e != null) errors.add('طرد ${i + 1}: $e');
    }
    if (hazardous) errors.add('المواد الخطرة مش متاحة على المنصة حالياً');
    if (scope == OrderScope.international && terms.customs == null) errors.add('حدد مين يتحمل التخليص الجمركي');
    final r = returnLeg;
    if (r != null && (r.pickup.trim().isEmpty || r.dropoff.trim().isEmpty || r.weightTons <= 0)) {
      errors.add('كمّل بيانات الراجعة (من، إلى، الوزن)');
    }
    return errors;
  }
}

enum OrderStatus {
  underReview('تحت المراجعة'),
  negotiating('تفاوض'),
  assigning('جاري ترشيح عربيات'),
  inProgress('شغال'),
  done('انتهى'),
  cancelled('ملغي');

  const OrderStatus(this.labelAr);
  final String labelAr;
}

class OrderSummary {
  const OrderSummary({required this.code, required this.draft, required this.status, required this.createdAt, this.stateAr, this.priceEgp});

  /// The server's own status wording, when the order came from diziel.app.
  final String? stateAr;
  final int? priceEgp;

  String get statusLabel => stateAr ?? status.labelAr;

  final String code;
  final OrderDraft draft;
  final OrderStatus status;
  final DateTime createdAt;

  String get routeAr => '${draft.pickup} ← ${draft.dropoff}';
}
