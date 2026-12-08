import 'package:flutter/widgets.dart';

import '../orders/order_repository.dart';
import '../team/team_repository.dart';
import '../api/http_services.dart';
import '../driver/driver_service.dart';
import '../api/portal_service.dart';
import '../tracking/tracking.dart';
import '../api/agent_service.dart';

/// Backend services shared by every screen of an app.
class DzServices {
  DzServices({required this.team, required this.orders, required this.tracking, required this.catalog, required this.driver, required this.portal, AgentService? agent}) : agent = agent ?? const UnavailableAgentService();

  final TeamRepository team;
  final OrderRepository orders;
  final TrackingService tracking;
  final CatalogService catalog;
  final DriverService driver;
  final PortalService portal;

  /// Agent and owner relationships. Defaults to sample data when a backend does not provide it.
  final AgentService agent;
}

class ServicesScope extends InheritedWidget {
  const ServicesScope({super.key, required this.services, required super.child});

  final DzServices services;

  static DzServices of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<ServicesScope>()!.services;

  @override
  bool updateShouldNotify(ServicesScope oldWidget) => services != oldWidget.services;
}
