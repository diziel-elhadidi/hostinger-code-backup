import 'package:diziel_core/diziel_core.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('truck price (C)', () {
    test('flat trailer, other zone: tons x (180 + 0.37 x km)', () {
      final c = truckPrice(tons: 25, km: 300, vehicle: VehicleClass.flatTrailer);
      expect(c.value, 7275);
      expect(c.indicative, isFalse);
    });

    test('jumbo 6 m to Alexandria uses zone and vehicle factors and is indicative', () {
      final c = truckPrice(tons: 10, km: 220, vehicle: VehicleClass.jumbo6, zone: Zone.alexandria);
      expect(c.value, closeTo(1450.77, 0.01));
      expect(c.indicative, isTrue);
    });

    test('loading and fees are added, detention is not part of the trip', () {
      final c = truckPrice(tons: 25, km: 300, vehicle: VehicleClass.flatTrailer, loading: 200, fees: 150);
      expect(c.value, 7625);
    });

    test('missing inputs are reported, never guessed', () {
      final c = truckPrice(tons: 25, km: null, vehicle: null);
      expect(c.isComplete, isFalse);
      expect(c.missing, containsAll([Missing.distance, Missing.vehicleClass]));
    });

    test('only jumbo and above are served', () {
      expect(VehicleClass.values.map((v) => v.name), isNot(contains('dyna')));
    });
  });

  group('table lanes', () {
    test('produce to East Owainat is 2,900 per ton and indicative', () {
      final c = laneTruckPrice(lane: Lane.produceToEastOwainat, tons: 20);
      expect(c.value, 58000);
      expect(c.indicative, isTrue);
    });

    test('any other lane is missing', () {
      expect(laneTruckPrice(lane: null, tons: 20).missing, [Missing.laneTable]);
    });
  });

  group('client quote', () {
    const c = TruckPrice.ok(18000);

    test('client price = C x 1.03 / 0.93, truck keeps C in full', () {
      final q = clientQuote(c, const ClientTerms())!;
      expect(q.clientPreTax, closeTo(19935.48, 0.01));
      expect(q.vat, closeTo(2790.97, 0.01));
      expect(q.dizielShare, closeTo(1935.48, 0.01));
      expect(q.truckPrice, 18000);
    });

    test('a 3% discount comes out of Diziel share only', () {
      final q = clientQuote(c, const ClientTerms(discount: 0.03))!;
      expect(q.discountAmount, closeTo(598.06, 0.01));
      expect(q.clientPreTax, closeTo(19337.42, 0.01));
      expect(q.truckPrice, 18000);
      expect(q.isComplete, isTrue);
    });

    test('above 3% needs the executive director, otherwise no discount is applied', () {
      final held = clientQuote(c, const ClientTerms(discount: 0.04))!;
      expect(held.missing, [Missing.discountNeedsApproval]);
      expect(held.discountAmount, 0);
      final ok = clientQuote(c, const ClientTerms(discount: 0.04), execApproved: true)!;
      expect(ok.isComplete, isTrue);
      expect(ok.discountAmount, closeTo(797.42, 0.01));
    });

    test('a discount can never go below the truck price', () {
      final q = clientQuote(c, const ClientTerms(discount: 0.2), execApproved: true)!;
      expect(q.missing, contains(Missing.discountAboveShare));
      expect(q.clientPreTax, 18000);
      expect(q.dizielShare, 0);
    });

    test('rounding goes up to the client step', () {
      final q = clientQuote(c, const ClientTerms(roundTo: 50))!;
      expect(q.clientPreTax, 19950);
    });

    test('an incomplete truck price gives no quote', () {
      expect(clientQuote(const TruckPrice.missing([Missing.distance]), const ClientTerms()), isNull);
    });

    test('a quote can change one term without touching the client profile', () {
      const profile = ClientTerms(discount: 0.01, roundTo: 10);
      final once = profile.forQuote(discount: 0.02);
      expect(once.discount, 0.02);
      expect(once.roundTo, 10);
      expect(profile.discount, 0.01);
    });
  });

  group('detention', () {
    double jumbo(double h) => detention(h, DetentionKind.jumbo).amount;
    double trailer(double h) => detention(h, DetentionKind.trailer).amount;

    test('first 4 hours are free', () {
      expect(jumbo(4), 0);
      expect(trailer(3), 0);
    });

    test('4 to 6 hours are charged per hour', () {
      expect(jumbo(5), 320);
      expect(jumbo(6), 640);
      expect(trailer(6), 660);
    });

    test('6 to 12 hours keep the hourly rate up to a fixed ceiling', () {
      expect(jumbo(7), 960);
      expect(jumbo(9), 1280);
      expect(jumbo(12), 1280);
      expect(trailer(8), 1320);
      expect(trailer(12), 1980);
    });

    test('beyond 12 hours a night is charged for every started 24 hours', () {
      final d = detention(13, DetentionKind.jumbo);
      expect(d.nights, 1);
      expect(d.amount, 3280);
      expect(detention(37, DetentionKind.jumbo).nights, 2);
      expect(detention(37, DetentionKind.jumbo).amount, 5280);
    });

    test('vehicle class decides the detention kind', () {
      expect(VehicleClass.jumbo4.detention, DetentionKind.jumbo);
      expect(VehicleClass.reeferTrailer.detention, DetentionKind.trailer);
    });

    test('client terms can change free hours and night rate', () {
      final r = const ClientTerms(freeHours: 6, nightRate: 1500).detentionRates();
      expect(detention(7, DetentionKind.jumbo, r: r).amount, 320);
      expect(detention(13, DetentionKind.jumbo, r: r).amount, 640 + 1500);
    });

    test('client detention follows the trip formula', () {
      expect(clientDetention(640), closeTo(708.82, 0.01));
    });
  });
}
