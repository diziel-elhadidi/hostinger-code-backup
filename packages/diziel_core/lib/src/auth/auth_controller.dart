import 'package:flutter/widgets.dart';

import '../models/account.dart';
import 'auth_repository.dart';

/// Session state for one app surface.
class AuthController extends ChangeNotifier {
  AuthController({required this.repository, required this.surface});

  final AuthRepository repository;
  final AppSurface surface;

  UserAccount? _account;
  AppRole? _activeRole;

  UserAccount? get account => _account;
  bool get isSignedIn => _account != null;

  /// The role this app is acting as. Every action is recorded under it (spec §19.1).
  AppRole? get activeRole => _activeRole;

  Map<AppRole, RoleStatus> get availableRoles => _account?.rolesFor(surface) ?? const {};

  void signedIn(UserAccount account) {
    _account = account;
    final roles = account.rolesFor(surface);
    _activeRole = roles.entries
            .firstWhere((e) => e.value == RoleStatus.active, orElse: () => roles.entries.first)
            .key;
    notifyListeners();
  }

  void switchRole(AppRole role) {
    if (!availableRoles.containsKey(role)) return;
    _activeRole = role;
    notifyListeners();
  }

  Future<void> logout() async {
    await repository.logout();
    _account = null;
    _activeRole = null;
    notifyListeners();
  }
}

/// Makes the [AuthController] reachable from any widget below it.
class AuthScope extends InheritedNotifier<AuthController> {
  const AuthScope({super.key, required AuthController controller, required super.child})
      : super(notifier: controller);

  static AuthController of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<AuthScope>()!.notifier!;
}
