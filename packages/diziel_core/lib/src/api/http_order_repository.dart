import '../orders/order.dart';
import '../orders/order_repository.dart';
import 'api_client.dart';

/// Client orders on diziel.app: a new order becomes a request ("طلب") that
/// the company reviews and approves from the staff system, exactly like a
/// request sent from the website.
class HttpOrderRepository implements OrderRepository {
  HttpOrderRepository(this.api);

  final ApiClient api;

  /// The server stores route, cargo, tons and trucks as fields; everything
  /// else the app collects goes into the notes so the reviewer sees it all.
  static String notesOf(OrderDraft d) {
    final lines = <String>[
      '${d.timing.labelAr}${d.scheduledAt != null ? ' · ${d.scheduledAt!.toIso8601String().substring(0, 16).replaceFirst('T', ' ')}' : ''}',
      '${d.scope.labelAr} · ${d.kind.labelAr}',
      if (d.vehicleType != null) 'العربية: ${d.vehicleType} · ${d.bodyType.labelAr}',
      for (var i = 0; i < d.parcels.length; i++)
        'طرد ${i + 1}: ${d.parcels[i].description} · ${d.parcels[i].lengthM}×${d.parcels[i].widthM}×${d.parcels[i].heightM} م · ${d.parcels[i].count} قطعة · ${d.parcels[i].weightTons} طن${d.parcels[i].priceEgp > 0 ? ' · ${d.parcels[i].priceEgp} ج.م' : ''}',
      if (d.returnLeg != null)
        'راجعة: ${d.returnLeg!.pickup} ← ${d.returnLeg!.dropoff} · ${d.returnLeg!.cargo} · ${d.returnLeg!.weightTons} طن${d.returnLeg!.priceEgp > 0 ? ' · ${d.returnLeg!.priceEgp} ج.م' : ''}',
      'مصاريف الطريق: ${d.terms.roadExpenses.labelAr} · التحميل والتفريغ: ${d.terms.loadingUnloading.labelAr}',
      if (d.terms.customs != null) 'التخليص الجمركي: ${d.terms.customs!.labelAr}',
      if (d.terms.permits.trim().isNotEmpty) 'تصاريح: ${d.terms.permits.trim()}',
      'العطلة: ${d.terms.effectiveDetentionPerDay} ج.م/يوم${d.terms.detentionAgreed ? ' (متفق عليه)' : ' (لو مفيش اتفاق)'}',
      if (d.initialPriceEgp > 0) 'سعر العميل المبدئي: ${d.initialPriceEgp} ج.م',
      if (d.notes.trim().isNotEmpty) d.notes.trim(),
    ];
    return lines.join('\n');
  }

  @override
  Future<OrderSummary> create(String clientId, OrderDraft draft) async {
    final errors = draft.validate();
    if (errors.isNotEmpty) throw ApiException(errors.first, 400, const {});
    final res = await api.post('portal/requests', {
      'from_place': draft.pickup.trim(),
      'to_place': draft.dropoff.trim(),
      'cargo': draft.cargo.trim().isNotEmpty ? draft.cargo.trim() : draft.parcels.map((p) => p.description).join('، '),
      'tons': draft.tons,
      'trucks_needed': draft.trucks,
      'notes': notesOf(draft),
    });
    return OrderSummary(
      code: (res as Map)['code'].toString(),
      draft: draft,
      status: OrderStatus.underReview,
      createdAt: DateTime.now(),
      stateAr: 'بانتظار موافقة الشركة',
    );
  }

  @override
  Future<List<OrderSummary>> myOrders(String clientId) async {
    final home = await api.get('portal/home') as Map;
    final requests = (home['requests'] as List?) ?? const [];
    return [
      for (final r in requests.cast<Map>())
        OrderSummary(
          code: r['code'].toString(),
          draft: OrderDraft(
            pickup: (r['from_place'] ?? '').toString(),
            dropoff: (r['to_place'] ?? '').toString(),
            cargo: (r['cargo'] ?? '').toString(),
            tons: (r['tons'] as num?)?.toDouble() ?? 0,
            trucks: (r['trucks_needed'] as num?)?.toInt() ?? 1,
          ),
          status: OrderStatus.underReview,
          createdAt: DateTime.tryParse((r['date'] ?? '').toString()) ?? DateTime.now(),
          stateAr: (r['state'] ?? '').toString(),
          priceEgp: (r['price'] as num?)?.toInt(),
        ),
    ];
  }
}
