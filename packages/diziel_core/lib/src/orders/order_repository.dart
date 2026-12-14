import '../auth/auth_repository.dart';
import '../codes/entity_code.dart';
import 'order.dart';

/// Server contract for orders. The server re-checks every rule in
/// [OrderDraft.validate] and owns pricing and the manual start gate.
abstract class OrderRepository {
  Future<OrderSummary> create(String clientId, OrderDraft draft);

  Future<List<OrderSummary>> myOrders(String clientId);
}

/// In-memory stand-in, development only.
class MockOrderRepository implements OrderRepository {
  MockOrderRepository({Duration latency = const Duration(milliseconds: 400)}) : _latency = latency;

  final Duration _latency;
  final _orders = <String, List<OrderSummary>>{};

  @override
  Future<OrderSummary> create(String clientId, OrderDraft draft) async {
    await Future<void>.delayed(_latency);
    final errors = draft.validate();
    if (errors.isNotEmpty) throw AuthException(errors.first);
    final order = OrderSummary(
      code: EntityCode.generate(EntityPrefix.ord),
      draft: draft,
      status: OrderStatus.underReview,
      createdAt: DateTime.now(),
    );
    _orders.putIfAbsent(clientId, () => []).insert(0, order);
    return order;
  }

  @override
  Future<List<OrderSummary>> myOrders(String clientId) async {
    await Future<void>.delayed(_latency);
    return List.unmodifiable(_orders[clientId] ?? const []);
  }
}
