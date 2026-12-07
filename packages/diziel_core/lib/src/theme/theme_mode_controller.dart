import 'package:flutter/material.dart';

/// وضع العرض: فاتح، غامق، أو حسب الجهاز (وده الافتراضي).
/// التفضيل محفوظ في الذاكرة بس دلوقتي؛ لو عايزينه يفضل بعد قفل التطبيق
/// محتاجين حزمة تخزين (shared_preferences).
class ThemeModeController extends ValueNotifier<ThemeMode> {
  ThemeModeController([ThemeMode initial = ThemeMode.system]) : super(initial);

  String get labelAr => switch (value) {
        ThemeMode.light => 'فاتح',
        ThemeMode.dark => 'غامق',
        ThemeMode.system => 'حسب الجهاز',
      };

  IconData get icon => switch (value) {
        ThemeMode.light => Icons.light_mode_outlined,
        ThemeMode.dark => Icons.dark_mode_outlined,
        ThemeMode.system => Icons.brightness_auto_outlined,
      };

  void cycle() {
    value = switch (value) {
      ThemeMode.system => ThemeMode.light,
      ThemeMode.light => ThemeMode.dark,
      ThemeMode.dark => ThemeMode.system,
    };
  }
}

/// بيوصّل [ThemeModeController] لأي شاشة تحت التطبيق.
class ThemeModeScope extends InheritedNotifier<ThemeModeController> {
  const ThemeModeScope({super.key, required ThemeModeController controller, required super.child})
      : super(notifier: controller);

  static ThemeModeController of(BuildContext context) =>
      context.dependOnInheritedWidgetOfExactType<ThemeModeScope>()!.notifier!;
}

/// زرار صغير بيلف بين التلات أوضاع: حسب الجهاز ← فاتح ← غامق.
class ThemeModeButton extends StatelessWidget {
  const ThemeModeButton({super.key});

  @override
  Widget build(BuildContext context) {
    final controller = ThemeModeScope.of(context);
    return IconButton(
      tooltip: 'وضع العرض: ${controller.labelAr}',
      icon: Icon(controller.icon, size: 20),
      onPressed: () {
        controller.cycle();
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('وضع العرض: ${controller.labelAr}')));
      },
    );
  }
}
