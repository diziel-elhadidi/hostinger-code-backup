// Diziel pricing engine (owner decisions, 3 Dec 2026).
//
// Diziel is a freight broker: the engine estimates C, the fair price for the
// truck owner, from supplier quotes and executed trips. It never models costs
// of our own (we have no trucks). The client price is fixed by the owner's
// formula: C x (1 + admin fee) / (1 - Diziel commission) + VAT. There is no
// margin inside the engine and none per client; the only per-client variable
// that touches money is a discount taken from Diziel's share.
//
// Pure logic: no UI text here. Anything missing comes back as a [Missing]
// reason, never a guess.

import 'dart:math' as math;

/// Why a number could not be produced. The UI shows these as «ناقص».
enum Missing { distance, weight, laneTable, vehicleClass, discountNeedsApproval, discountAboveShare }

/// Whether a factor comes from executed trips or only from quotes (shown as «استرشادي»).
enum Basis { trips, quotesOnly }

/// Vehicle classes Diziel serves: jumbo and above only (decision 3 Dec).
enum VehicleClass {
  jumbo4(0.46, Basis.quotesOnly, DetentionKind.jumbo),
  jumbo6(0.50, Basis.quotesOnly, DetentionKind.jumbo),
  flatTrailer(1.0, Basis.trips, DetentionKind.trailer),
  reeferTrailer(1.30, Basis.quotesOnly, DetentionKind.trailer);

  const VehicleClass(this.factor, this.basis, this.detention);

  /// Factor against a flat trailer on the same lane.
  final double factor;
  final Basis basis;
  final DetentionKind detention;
}

/// Zone factors fitted on 43 paper statements (31 Jan to 3 Jun) and 124 quotes.
enum Zone {
  capital(0.85),
  suezCanal(0.82),
  redSea(0.94),
  sharm(0.96),
  alexandria(1.11),
  northCoast(1.22),
  octoberDesertRoad(1.07),
  other(1.0);

  const Zone(this.factor);
  final double factor;
}

/// How a client is billed. All three come from the same trip price.
enum CalcMethod { perTonTrip, lumpTrip, dailyRent }

/// Lanes priced from a table, not the formula (a different market).
enum Lane { produceToEastOwainat, produceToToshka }

/// Owner-set commercial constants. Changing them is an owner decision.
class PricingConstants {
  const PricingConstants({
    this.baseEgpPerTon = 180,
    this.egpPerTonKm = 0.37,
    this.dizielCommission = 0.07,
    this.adminFee = 0.03,
    this.vatRate = 0.14,
    this.maxDiscountWithoutApproval = 0.03,
  });

  final double baseEgpPerTon;
  final double egpPerTonKm;
  final double dizielCommission;
  final double adminFee;
  final double vatRate;
  final double maxDiscountWithoutApproval;

  /// Client price before VAT for a truck price: C x 1.03 / 0.93 at today's rates.
  double clientPreTax(double truckPrice) => truckPrice * (1 + adminFee) / (1 - dizielCommission);
}

/// Table prices per ton, flagged indicative until the full table arrives.
const Map<Lane, ({double egpPerTon, Basis basis})> laneTable = {
  Lane.produceToEastOwainat: (egpPerTon: 2900, basis: Basis.quotesOnly),
  Lane.produceToToshka: (egpPerTon: 2900, basis: Basis.quotesOnly),
};

/// Weight tiers shown in the UI. Internally everything is per ton.
const List<double> displayWeightTiers = [20, 30, 40, 60];

/// A computed truck price (C), or the reasons it could not be computed.
class TruckPrice {
  const TruckPrice._(this.value, this.missing, this.indicative);
  const TruckPrice.ok(double value, {bool indicative = false}) : this._(value, const [], indicative);
  const TruckPrice.missing(List<Missing> reasons) : this._(null, reasons, false);

  final double? value;
  final List<Missing> missing;

  /// True when any factor used comes from quotes only.
  final bool indicative;
  bool get isComplete => value != null;
}

/// Truck price C = tons x (base + rate x km) x zone x vehicle x product + loading + fees.
/// Detention and overnight stays are NOT part of the trip price.
TruckPrice truckPrice({
  required double? tons,
  required double? km,
  required VehicleClass? vehicle,
  Zone zone = Zone.other,
  double productFactor = 1.0,
  double loading = 0,
  double fees = 0,
  PricingConstants k = const PricingConstants(),
}) {
  final missing = <Missing>[
    if (tons == null || tons <= 0) Missing.weight,
    if (km == null || km <= 0) Missing.distance,
    if (vehicle == null) Missing.vehicleClass,
  ];
  if (missing.isNotEmpty) return TruckPrice.missing(missing);
  final perTon = k.baseEgpPerTon + k.egpPerTonKm * km!;
  final v = tons! * perTon * zone.factor * vehicle!.factor * productFactor + loading + fees;
  return TruckPrice.ok(_r2(v), indicative: vehicle.basis == Basis.quotesOnly);
}

/// Truck price for a table lane (produce to the south). Other lanes: missing.
TruckPrice laneTruckPrice({required Lane? lane, required double? tons}) {
  if (tons == null || tons <= 0) return const TruckPrice.missing([Missing.weight]);
  final row = lane == null ? null : laneTable[lane];
  if (row == null) return const TruckPrice.missing([Missing.laneTable]);
  return TruckPrice.ok(_r2(tons * row.egpPerTon), indicative: row.basis == Basis.quotesOnly);
}

// ---------------------------------------------------------------------------
// Detention and overnight stays (charged when they happen, outside the trip).

enum DetentionKind { jumbo, trailer }

class DetentionRates {
  const DetentionRates({
    this.freeHours = 4,
    this.hourlyBandEnd = 6,
    this.capBandEnd = 12,
    this.hourly = const {DetentionKind.jumbo: 320, DetentionKind.trailer: 330},
    this.capBand = const {DetentionKind.jumbo: 640, DetentionKind.trailer: 1320},
    this.nightRate = 2000,
  });

  final double freeHours;
  final double hourlyBandEnd;
  final double capBandEnd;
  final Map<DetentionKind, double> hourly;

  /// Ceiling for the hours between [hourlyBandEnd] and [capBandEnd]. The same
  /// hourly rate keeps running inside that band but never totals more than this.
  final Map<DetentionKind, double> capBand;
  final double nightRate;
}

/// Truck-side detention for [hours] spent waiting at one site.
/// 0-4 h free, 4-6 h hourly, 6-12 h hourly up to a fixed ceiling,
/// beyond 12 h a night rate for every started 24 h.
({double amount, int nights}) detention(double hours, DetentionKind kind, {DetentionRates r = const DetentionRates()}) {
  if (hours <= r.freeHours) return (amount: 0, nights: 0);
  final rate = r.hourly[kind]!;
  final band1 = (math.min(hours, r.hourlyBandEnd) - r.freeHours) * rate;
  final band2 = hours > r.hourlyBandEnd ? math.min((math.min(hours, r.capBandEnd) - r.hourlyBandEnd) * rate, r.capBand[kind]!) : 0.0;
  final nights = hours > r.capBandEnd ? ((hours - r.capBandEnd) / 24).ceil() : 0;
  return (amount: _r2(band1 + band2 + nights * r.nightRate), nights: nights);
}

// ---------------------------------------------------------------------------
// Client terms and the client quote.

/// Per-client terms. No margin here: the margin is fixed by the formula.
class ClientTerms {
  const ClientTerms({
    this.calcMethod = CalcMethod.perTonTrip,
    this.freeHours,
    this.nightRate,
    this.overnightAllowed = true,
    this.discount = 0,
    this.roundTo = 1,
  });

  final CalcMethod calcMethod;

  /// Null means the company default from [DetentionRates].
  final double? freeHours;
  final double? nightRate;
  final bool overnightAllowed;

  /// Share of the client price before VAT, taken from Diziel's share only.
  final double discount;

  /// Round the client price up to this many pounds (1, 5, 10, 50...).
  final int roundTo;

  /// A one-off change for a single quote. The client profile stays as it is.
  ClientTerms forQuote({CalcMethod? calcMethod, double? freeHours, double? nightRate, bool? overnightAllowed, double? discount, int? roundTo}) =>
      ClientTerms(
        calcMethod: calcMethod ?? this.calcMethod,
        freeHours: freeHours ?? this.freeHours,
        nightRate: nightRate ?? this.nightRate,
        overnightAllowed: overnightAllowed ?? this.overnightAllowed,
        discount: discount ?? this.discount,
        roundTo: roundTo ?? this.roundTo,
      );

  DetentionRates detentionRates([DetentionRates base = const DetentionRates()]) => DetentionRates(
        freeHours: freeHours ?? base.freeHours,
        hourlyBandEnd: base.hourlyBandEnd,
        capBandEnd: base.capBandEnd,
        hourly: base.hourly,
        capBand: base.capBand,
        nightRate: overnightAllowed ? (nightRate ?? base.nightRate) : base.nightRate,
      );
}

/// The money split of one quote. The truck always gets C in full.
class ClientQuote {
  const ClientQuote({
    required this.truckPrice,
    required this.listPreTax,
    required this.discountAmount,
    required this.clientPreTax,
    required this.vat,
    required this.clientTotal,
    required this.dizielShare,
    required this.missing,
    required this.indicative,
  });

  final double truckPrice;

  /// C x 1.03 / 0.93 before any discount.
  final double listPreTax;
  final double discountAmount;
  final double clientPreTax;
  final double vat;
  final double clientTotal;

  /// What stays with Diziel before VAT (commission + admin fee - discount).
  final double dizielShare;
  final List<Missing> missing;
  final bool indicative;
  bool get isComplete => missing.isEmpty;
}

/// Builds the client quote from a truck price and the client's terms.
/// A discount above 3% needs [execApproved]; it can never exceed Diziel's share.
ClientQuote? clientQuote(TruckPrice c, ClientTerms terms, {bool execApproved = false, PricingConstants k = const PricingConstants()}) {
  if (!c.isComplete) return null;
  final list = k.clientPreTax(c.value!);
  final share = list - c.value!;
  final missing = <Missing>[
    if (terms.discount > k.maxDiscountWithoutApproval && !execApproved) Missing.discountNeedsApproval,
  ];
  var discount = list * terms.discount;
  if (discount > share) {
    missing.add(Missing.discountAboveShare);
    discount = share;
  }
  if (missing.contains(Missing.discountNeedsApproval)) discount = 0;
  final pre = _roundUp(list - discount, terms.roundTo);
  final vat = _r2(pre * k.vatRate);
  return ClientQuote(
    truckPrice: c.value!,
    listPreTax: _r2(list),
    discountAmount: _r2(list - pre < 0 ? 0 : list - pre),
    clientPreTax: pre,
    vat: vat,
    clientTotal: _r2(pre + vat),
    dizielShare: _r2(pre - c.value!),
    missing: missing,
    indicative: c.indicative,
  );
}

/// Client-side detention: the same formula as the trip (x 1.03 / 0.93).
double clientDetention(double truckDetention, {PricingConstants k = const PricingConstants()}) => _r2(k.clientPreTax(truckDetention));

double _r2(double v) => (v * 100).roundToDouble() / 100;

double _roundUp(double v, int step) => step <= 1 ? _r2(v) : (v / step).ceil() * step.toDouble();
