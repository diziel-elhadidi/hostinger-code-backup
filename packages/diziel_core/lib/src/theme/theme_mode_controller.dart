import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// وضع العرض: فاتح، غامق، أو حسب الجهاز (وده الافتراضي).
/// الاختيار محفوظ على الجهاز، فبيفضل زي ما المستخدم سيبه بعد قفل التطبيق.
class ThemeModeController extends ValueNotifier<ThemeMode> {
  ThemeModeController([ThemeMode initial = ThemeMode.system]) : super(initial);

  static const _key = 'dz_theme_mode';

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

  /// بيقرأ الاختيار المحفوظ مرة واحدة عند فتح التطبيق.
  Future<void> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final saved = prefs.getString(_key);
      if (saved == null) return;
      final mode = switch (saved) {
        'light' => ThemeMode.light,
        'dark' => ThemeMode.dark,
        _ => ThemeMode.system,
      };
      if (mode != value) value = mode;
    } catch (_) {
      // مفيش تخزين على الجهاز — بنكمل بالافتراضي.
    }
  }

  Future<void> setMode(ThemeMode mode) async {
    value = mode;
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_key, mode.name);
    } catch (_) {}
  }

  void cycle() {
    final next = switch (value) {
      ThemeMode.system => ThemeMode.light,
      ThemeMode.light => ThemeMode.dark,
      ThemeMode.dark => ThemeMode.system,
    };
    setMode(next);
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
