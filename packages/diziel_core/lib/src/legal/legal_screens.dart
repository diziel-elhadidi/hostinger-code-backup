import 'package:flutter/material.dart';

import '../api/portal_service.dart';
import '../app/services.dart';
import '../widgets/common.dart';

/// Reads one published legal text (terms, privacy...). Works before sign-in.
class LegalDocScreen extends StatelessWidget {
  const LegalDocScreen({super.key, required this.kind, required this.title, this.audience = 'all'});

  final String kind;
  final String title;
  final String audience;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(title)),
        body: FutureBuilder<LegalDoc?>(
          future: ServicesScope.of(context).portal.legalDoc(kind, audience: audience),
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
            final d = snap.data;
            if (d == null) {
              return const Center(
                child: Padding(padding: EdgeInsets.all(24), child: Text('النص ده لسه ما اتنشرش.', textAlign: TextAlign.center)),
              );
            }
            return SingleChildScrollView(
              padding: const EdgeInsets.all(20),
              child: SelectableText(d.body, style: Theme.of(context).textTheme.bodyLarge?.copyWith(height: 1.7)),
            );
          },
        ),
      );
}

/// Shown after sign-in when a published text needs this account's acceptance.
/// If the check fails (offline, staff account) the app is let through; the
/// server still refuses what the account may not do.
class LegalGate extends StatefulWidget {
  const LegalGate({super.key, required this.child});

  final Widget child;

  @override
  State<LegalGate> createState() => _LegalGateState();
}

class _LegalGateState extends State<LegalGate> {
  Future<List<LegalDoc>>? _pending;
  bool _busy = false;
  bool _agreed = false;
  bool _passed = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _pending ??= ServicesScope.of(context).portal.legalPending().catchError((_) => <LegalDoc>[]);
  }

  Future<void> _accept() async {
    setState(() => _busy = true);
    try {
      await ServicesScope.of(context).portal.legalAcceptAll();
      if (mounted) setState(() => _passed = true);
    } catch (e) {
      if (mounted) showError(context, 'ما قدرناش نسجّل موافقتك. جرّب تاني.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_passed) return widget.child;
    return FutureBuilder<List<LegalDoc>>(
      future: _pending,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) {
          return const Scaffold(body: Center(child: CircularProgressIndicator()));
        }
        final docs = snap.data ?? const <LegalDoc>[];
        if (docs.isEmpty) return widget.child;
        return Scaffold(
          appBar: AppBar(title: const Text('قبل ما نكمّل')),
          body: SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('فيه نصوص محتاجة موافقتك', style: Theme.of(context).textTheme.titleLarge),
                  const SizedBox(height: 12),
                  for (final d in docs)
                    Card(
                      child: ListTile(
                        title: Text(d.title),
                        subtitle: Text('النسخة ${d.version}'),
                        trailing: const Icon(Icons.chevron_left),
                        onTap: () => Navigator.of(context).push(
                          MaterialPageRoute<void>(builder: (_) => LegalDocScreen(kind: d.kind, title: d.title)),
                        ),
                      ),
                    ),
                  const Spacer(),
                  CheckboxListTile(
                    value: _agreed,
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    title: const Text('قرأت النصوص دي وموافق عليها'),
                    onChanged: (v) => setState(() => _agreed = v ?? false),
                  ),
                  const SizedBox(height: 8),
                  FilledButton(onPressed: _busy || !_agreed ? null : _accept, child: const Text('موافق وكمّل')),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
