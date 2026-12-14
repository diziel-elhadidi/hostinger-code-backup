import 'package:flutter/material.dart';

import '../theme/app_theme.dart';

/// Opens [body] as a full page with a back button.
Future<void> pushPage(BuildContext context, String title, Widget body) => Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => Scaffold(appBar: AppBar(title: Text(title)), body: body),
    ));

/// One bottom tab. The bottom bar holds three tabs only; everything else
/// lives in the ☰ drawer (approved design, 27 Nov 2026).
class ShellTab {
  const ShellTab({required this.label, required this.icon, required this.selectedIcon, required this.builder});

  final String label;
  final IconData icon;
  final IconData selectedIcon;
  final WidgetBuilder builder;
}

class DrawerEntry {
  const DrawerEntry({required this.label, required this.icon, required this.onTap, this.danger = false});

  final String label;
  final IconData icon;
  final void Function(BuildContext context) onTap;
  final bool danger;
}

/// App frame shared by the apps: black top bar with ☰, a subtitle line,
/// optional trailing actions, 3 bottom tabs and the drawer.
class DzShell extends StatefulWidget {
  const DzShell({
    super.key,
    required this.title,
    required this.subtitle,
    required this.tabs,
    required this.drawerEntries,
    this.badge,
    this.badgeColor,
    this.actions = const [],
    this.drawerFooter,
  }) : assert(tabs.length == 3 || tabs.length == 4, 'three tabs, or four for the staff app');

  final String title;
  final String subtitle;
  final String? badge;

  /// Role colour (see DzRoleColors): every user type keeps one colour across
  /// the apps, the cards and the guide.
  final Color? badgeColor;
  final List<ShellTab> tabs;
  final List<DrawerEntry> drawerEntries;
  final List<Widget> actions;
  final Widget? drawerFooter;

  @override
  State<DzShell> createState() => _DzShellState();
}

class _DzShellState extends State<DzShell> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(
          toolbarHeight: 68,
          titleSpacing: 0,
          title: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Text(widget.title, style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 20)),
                  if (widget.badge != null) ...[
                    const SizedBox(width: 8),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(color: widget.badgeColor ?? DzColors.blue, borderRadius: BorderRadius.circular(20)),
                      child: Text(widget.badge!, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: DzColors.onBrand)),
                    ),
                  ],
                ],
              ),
              Text(widget.subtitle, style: const TextStyle(fontSize: 12, color: DzColors.muted)),
            ],
          ),
          actions: [...widget.actions, const SizedBox(width: 8)],
        ),
        drawer: Drawer(
          child: SafeArea(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 20, 20, 8),
                  child: Text('القائمة والإعدادات', style: Theme.of(context).textTheme.titleLarge),
                ),
                const Divider(),
                Expanded(
                  child: ListView(
                    children: [
                      for (final e in widget.drawerEntries)
                        ListTile(
                          leading: Icon(e.icon, color: e.danger ? DzColors.danger : null),
                          title: Text(e.label, style: TextStyle(color: e.danger ? DzColors.danger : null)),
                          onTap: () {
                            Navigator.of(context).pop();
                            e.onTap(context);
                          },
                        ),
                    ],
                  ),
                ),
                if (widget.drawerFooter != null) Padding(padding: const EdgeInsets.all(16), child: widget.drawerFooter),
              ],
            ),
          ),
        ),
        body: widget.tabs[_tab].builder(context),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _tab,
          onDestinationSelected: (i) => setState(() => _tab = i),
          destinations: [
            for (final t in widget.tabs)
              NavigationDestination(icon: Icon(t.icon), selectedIcon: Icon(t.selectedIcon), label: t.label),
          ],
        ),
      );
}

/// One big action button in the "خطوات سريعة" row.
class QuickAction {
  const QuickAction({required this.label, required this.icon, required this.onTap, this.color = DzColors.ink, this.foreground});

  final String label;
  final IconData icon;
  final VoidCallback onTap;
  final Color color;
  final Color? foreground;

  /// Text/icon colour: light on the dark tiles, dark on brand/danger fills.
  Color get fg => foreground ?? ((color == DzColors.blue || color == DzColors.danger) ? DzColors.onBrand : DzColors.paper);
}

class QuickActionsRow extends StatelessWidget {
  const QuickActionsRow({super.key, required this.actions});

  final List<QuickAction> actions;

  Widget _tile(QuickAction a) => Material(
        color: a.color,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: a.color == DzColors.ink ? const BorderSide(color: DzColors.border) : BorderSide.none,
        ),
        child: InkWell(
          borderRadius: BorderRadius.circular(14),
          onTap: a.onTap,
          child: SizedBox(
            height: 84,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 10),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Icon(a.icon, color: a.fg),
                  const SizedBox(height: 6),
                  // Whole words only: a label that does not fit shrinks, it never breaks mid-word.
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(a.label,
                        maxLines: 1,
                        softWrap: false,
                        style: TextStyle(color: a.fg, fontWeight: FontWeight.w700, fontSize: 13)),
                  ),
                ],
              ),
            ),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('خطوات سريعة', style: Theme.of(context).textTheme.labelLarge?.copyWith(color: DzColors.muted)),
          const SizedBox(height: 8),
          LayoutBuilder(builder: (context, box) {
            // Phones get three equal tiles per row; wide screens keep one row.
            final perRow = box.maxWidth < 480 ? 3 : actions.length;
            final w = (box.maxWidth - 8 * (perRow - 1)) / perRow;
            return Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [for (final a in actions) SizedBox(width: w, child: _tile(a))],
            );
          }),
        ],
      );
}

/// Black summary card with a few big numbers (trips, distance, vehicles).
class StatsCard extends StatelessWidget {
  const StatsCard({super.key, required this.title, required this.stats, this.trailing});

  final String title;
  final List<(String value, String label)> stats;
  final String? trailing;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: DzColors.surfaceCard, borderRadius: BorderRadius.circular(22), border: Border.all(color: DzColors.border)),
        child: Column(
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(title, style: const TextStyle(color: DzColors.accent, fontWeight: FontWeight.w800)),
                ),
                if (trailing != null)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                    decoration: BoxDecoration(color: DzColors.raised, borderRadius: BorderRadius.circular(20)),
                    child: Text(trailing!, style: const TextStyle(color: DzColors.paper, fontWeight: FontWeight.w700, fontSize: 12)),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                for (final (value, label) in stats)
                  Expanded(
                    child: Column(
                      children: [
                        Text(value,
                            style: const TextStyle(
                                color: DzColors.paper,
                                fontSize: 24,
                                fontWeight: FontWeight.w900,
                                fontFeatures: [FontFeature.tabularFigures()])),
                        Text(label, textAlign: TextAlign.center, style: const TextStyle(color: DzColors.muted, fontSize: 12)),
                      ],
                    ),
                  ),
              ],
            ),
          ],
        ),
      );
}
