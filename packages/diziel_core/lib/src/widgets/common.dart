import 'package:flutter/material.dart';

import '../models/account.dart';
import '../theme/app_theme.dart';

/// Shows a code (ORD-…, REF-…) left-to-right inside Arabic text so its parts
/// never flip (spec §48.5).
class CodeText extends StatelessWidget {
  const CodeText(this.code, {super.key, this.style});

  final String code;
  final TextStyle? style;

  @override
  Widget build(BuildContext context) => Text(
        '${String.fromCharCode(0x2066)}$code${String.fromCharCode(0x2069)}',
        textDirection: TextDirection.ltr,
        style: (style ?? const TextStyle()).copyWith(
          fontFeatures: const [FontFeature.tabularFigures()],
          letterSpacing: 0.5,
        ),
      );
}

class RoleStatusBadge extends StatelessWidget {
  const RoleStatusBadge(this.status, {super.key});

  final RoleStatus status;

  @override
  Widget build(BuildContext context) {
    final color = switch (status) {
      RoleStatus.active => DzColors.success,
      RoleStatus.pendingReview => DzColors.warning,
      RoleStatus.suspended => DzColors.danger,
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(status.labelAr, style: TextStyle(color: color, fontWeight: FontWeight.w600)),
    );
  }
}

/// A placeholder that says what will be here and what happens next, instead
/// of an empty screen (spec §31.3 point 4).
class ComingNext extends StatelessWidget {
  const ComingNext({super.key, required this.icon, required this.title, required this.message});

  final IconData icon;
  final String title;
  final String message;

  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 56, color: Theme.of(context).colorScheme.primary),
              const SizedBox(height: 16),
              Text(title, style: Theme.of(context).textTheme.titleLarge, textAlign: TextAlign.center),
              const SizedBox(height: 8),
              Text(message, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyMedium),
            ],
          ),
        ),
      );
}

void showError(BuildContext context, String message) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message), backgroundColor: DzColors.danger));
}
