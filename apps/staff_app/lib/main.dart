import 'package:diziel_core/diziel_core.dart';
import 'package:flutter/material.dart';

/// Diziel staff app (sales representatives, operations, accounts, admin).
/// Accounts are added by the admin on the internal system; roles and
/// permissions come from the server.
void main() {
  if (dizielApi.isEmpty) {
    runApp(const MaterialApp(home: Scaffold(body: Center(child: Text('ابني التطبيق بـ --dart-define=DIZIEL_API=https://...')))));
    return;
  }
  runApp(StaffApp(api: staffApiFor(dizielApi)));
}
