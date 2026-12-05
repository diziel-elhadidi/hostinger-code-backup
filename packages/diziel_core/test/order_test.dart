import 'package:diziel_core/diziel_core.dart';
import 'package:flutter_test/flutter_test.dart';

Parcel _parcel({double w = 12, int price = 8400}) => Parcel(
      description: 'بالتات سيراميك',
      lengthM: 1.2,
      widthM: 1.0,
      heightM: 1.4,
      weightTons: w,
      count: 10,
      priceEgp: price,
    );

void main() {
  test('a complete local single order is valid and totals add up', () {
    final d = OrderDraft(pickup: 'الإسكندرية', dropoff: 'القاهرة', vehicleType: 'تريلا فرش', cargo: 'سيراميك', tons: 18.5, parcels: [_parcel(), _parcel(w: 6.5, price: 7200)]);
    expect(d.validate(), isEmpty);
    expect(d.totalWeightTons, 18.5);
    expect(d.totalVolumeM3, closeTo(33.6, 0.001));
    expect(d.initialPriceEgp, 15600);
  });

  test('missing basics, hazardous cargo and past booking are refused', () {
    final d = OrderDraft(timing: OrderTiming.book, scheduledAt: DateTime(2020), hazardous: true);
    final errors = d.validate(now: DateTime(2026, 11, 27));
    expect(errors, containsAll(['اكتب مكان التحميل', 'اختار نوع العربية', 'ميعاد الحجز لازم يكون بعد دلوقتي', 'المواد الخطرة مش متاحة على المنصة حالياً']));
  });

  test('detention defaults to 2000 per day unless another rate is agreed', () {
    expect(const OrderTerms(roadExpenses: CostParty.client, loadingUnloading: CostParty.client, detentionPerDayEgp: 1500).effectiveDetentionPerDay, 2000);
    expect(const OrderTerms(roadExpenses: CostParty.client, loadingUnloading: CostParty.client, detentionAgreed: true, detentionPerDayEgp: 1500).effectiveDetentionPerDay, 1500);
  });

  test('international orders need a customs party, bulk needs 2+ trucks', () {
    final d = OrderDraft(pickup: 'العاشر', dropoff: 'الرياض', vehicleType: 'تريلا فرش', cargo: 'سيراميك', tons: 18.5, scope: OrderScope.international, kind: OrderKind.bulk, parcels: [_parcel()]);
    expect(d.validate(), containsAll(['حدد مين يتحمل التخليص الجمركي', 'الطلب المجمّع أو العقد محتاج عربيتين على الأقل']));
  });

  test('mock repository refuses invalid drafts and lists created orders', () async {
    final repo = MockOrderRepository(latency: Duration.zero);
    await expectLater(repo.create('CLT-1', OrderDraft()), throwsA(isA<AuthException>()));
    final o = await repo.create('CLT-1', OrderDraft(pickup: 'أ', dropoff: 'ب', vehicleType: 'تريلا فرش', cargo: 'سيراميك', tons: 18.5, parcels: [_parcel()]));
    expect(EntityCode.isValid(o.code, expected: EntityPrefix.ord), isTrue);
    expect((await repo.myOrders('CLT-1')).single.code, o.code);
    expect(await repo.myOrders('CLT-2'), isEmpty);
  });
}
