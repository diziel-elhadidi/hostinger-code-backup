import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// The shared look of "nothing here yet" and "that failed": one icon in a soft
/// circle, one title, one line of help and an optional action. Every screen
/// uses these instead of its own Text, so the two states read the same
/// everywhere (design system, states).
enum DzStateTone { neutral, danger, warning }

class DzStateView extends StatelessWidget {
  const DzStateView({
    super.key,
    required this.icon,
    required this.title,
    this.line,
    this.action,
    this.tone = DzStateTone.neutral,
    this.compact = false,
  });

  final IconData icon;
  final String title;
  final String? line;
  final Widget? action;
  final DzStateTone tone;

  /// Tighter padding and a smaller icon, for a card, a sheet or a banner.
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final color = switch (tone) {
      DzStateTone.neutral => DzColors.muted,
      DzStateTone.danger => DzColors.danger,
      DzStateTone.warning => DzColors.warning,
    };
    final box = compact ? 44.0 : 56.0;
    return Padding(
      padding: EdgeInsets.all(compact ? DzSpace.md : DzSpace.lg),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: [
          Container(
            width: box,
            height: box,
            decoration: BoxDecoration(color: color.withValues(alpha: 0.12), shape: BoxShape.circle),
            child: Icon(icon, size: compact ? 22 : 28, color: color),
          ),
          SizedBox(height: compact ? DzSpace.sm : DzSpace.md),
          Text(
            title,
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: DzFont.body, fontWeight: FontWeight.w800),
          ),
          if (line != null) ...[
            const SizedBox(height: DzSpace.xs),
            Text(
              line!,
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: DzFont.small, color: DzColors.muted, height: 1.5),
            ),
          ],
          if (action != null) ...[
            const SizedBox(height: DzSpace.md),
            action!,
          ],
        ],
      ),
    );
  }
}

/// Nothing to show yet: an empty list, an empty tab, a filter with no hits.
class DzEmptyState extends StatelessWidget {
  const DzEmptyState({
    super.key,
    required this.title,
    this.line,
    this.icon = Icons.inbox_outlined,
    this.action,
    this.compact = false,
  });

  final String title;
  final String? line;
  final IconData icon;
  final Widget? action;
  final bool compact;

  @override
  Widget build(BuildContext context) =>
      DzStateView(icon: icon, title: title, line: line, action: action, compact: compact);
}

/// A load that failed, with one retry.
class DzErrorRetry extends StatelessWidget {
  const DzErrorRetry({super.key, required this.message, this.onRetry, this.compact = false});

  final String message;
  final VoidCallback? onRetry;
  final bool compact;

  @override
  Widget build(BuildContext context) => DzStateView(
        icon: Icons.cloud_off_outlined,
        title: message,
        tone: DzStateTone.danger,
        compact: compact,
        action: onRetry == null ? null : OutlinedButton(onPressed: onRetry, child: const Text('جرّب تاني')),
      );
}
