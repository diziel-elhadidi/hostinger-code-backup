import 'package:flutter/material.dart';

/// Diziel design system v1 (dark first). Tokens are copied verbatim from the
/// approved supplier-registration section (partner-section.css, 4 Dec 2026):
/// bg #1B2A31, surface #24363D, text #CBD9DE, muted #93AAB2, line #33474F,
/// brand #4CB3CD. One design system for every app (spec §31.3).
///
/// Legacy names are kept so screens keep compiling; they now carry the new
/// palette: [ink] is the raised dark surface used by hero cards and tiles,
/// [paper] is the foreground text colour, [blue] is the brand colour.
class DzColors {
  DzColors._();

  /// Page background.
  static const bg = Color(0xFF1B2A31);

  /// Cards, inputs, app bar.
  static const surfaceCard = Color(0xFF24363D);

  /// Raised surface: rows, chips, hover.
  static const raised = Color(0xFF2A3E46);

  /// Tiles and hero blocks (same as card surface).
  static const ink = surfaceCard;

  /// Primary text.
  static const paper = Color(0xFFCBD9DE);

  /// Page background (legacy name).
  static const surface = bg;
  static const border = Color(0xFF33474F);
  static const borderStrong = Color(0xFF466069);
  static const muted = Color(0xFF93AAB2);

  /// Brand colour: primary actions, links, focus.
  static const blue = Color(0xFF4CB3CD);

  /// Brand accent for ordinary headings and role badges (owner decision: #00C2CB).
  /// Amber stays for warnings only.
  static const accent = Color(0xFF00C2CB);
  static const brandLight = Color(0xFF7FD3E4);

  /// Text/icon colour on top of [blue].
  static const onBrand = Color(0xFF04222B);

  /// Paid, valid, net amounts.
  static const success = Color(0xFF5BD69A);

  /// Detention, documents expiring within 30 days.
  static const amber = Color(0xFFF2C467);
  static const warning = Color(0xFFF2C467);

  /// Exceptions, overdue amounts, SOS.
  static const danger = Color(0xFFFF7B6E);
  static const dangerFill = Color(0xFFD64545);

  /// Map pins, same two colours as the site: trucks are brand cyan, the
  /// client / delivery point is orange. Stale positions use [warning].
  static const pinTruck = blue;
  static const pinClient = Color(0xFFE39A4F);
}

/// One colour per user type, the same everywhere: the shell badge, the cards
/// on the home screen and the guide page. Client = brand cyan, partner
/// (owner/driver/agent) = orange, staff (rep/ops) = indigo, admin = rose.
class DzRoleColors {
  DzRoleColors._();

  static const client = Color(0xFF4CB3CD);
  static const partner = Color(0xFFE8A34C);
  static const staff = Color(0xFF8E9BFF);
  static const admin = Color(0xFFF27D8E);

  /// [AppRole.name] → the role colour.
  static Color forRoleName(String role) => switch (role) {
        'client' || 'clientEmployee' || 'agentClient' => client,
        'driver' || 'owner' || 'agent' || 'partnerEmployee' => partner,
        'rep' || 'ops' => staff,
        _ => admin,
      };

  /// Background for chips and tiles that belong to a role.
  static Color tint(Color c) => c.withValues(alpha: 0.16);
}

/// Spacing scale: every gap comes from these four steps.
class DzSpace {
  DzSpace._();

  static const xs = 4.0;
  static const sm = 8.0;
  static const md = 16.0;
  static const lg = 24.0;
}

/// Corner radii: three steps, the same on every surface.
class DzRadius {
  DzRadius._();

  static const sm = 12.0;
  static const md = 14.0;
  static const lg = 22.0;
}

/// Type sizes for the inline cases the text theme does not cover.
class DzFont {
  DzFont._();

  static const small = 12.0;
  static const body = 16.0;
  static const title = 20.0;
}

class DzTheme {
  DzTheme._();

  /// Latin: Libre Franklin. Arabic: Readex Pro. Numbers and titles: Reem Kufi.
  static const _fontFallback = ['DZReadex', 'Noto Sans Arabic', 'Roboto'];
  static const _titleFallback = ['DZReem', 'DZReadex', 'Noto Sans Arabic'];

  /// Dark is the base design. Light is derived and only used if a surface asks.
  static ThemeData dark() => _build(Brightness.dark);
  static ThemeData light() => _build(Brightness.light);

  static ThemeData _build(Brightness brightness) {
    final dark = brightness == Brightness.dark;
    final bg = dark ? DzColors.bg : const Color(0xFFEAF5F8);
    final card = dark ? DzColors.surfaceCard : const Color(0xFFF2FAFC);
    final raised = dark ? DzColors.raised : const Color(0xFFE2F1F6);
    final text = dark ? DzColors.paper : const Color(0xFF1A3841);
    final line = dark ? DzColors.border : const Color(0xFFBFDDE6);
    final line2 = dark ? DzColors.borderStrong : const Color(0xFF93C4D2);
    final brandText = dark ? DzColors.brandLight : const Color(0xFF1B6E88);

    final scheme = ColorScheme(
      brightness: brightness,
      primary: DzColors.blue,
      onPrimary: DzColors.onBrand,
      secondary: DzColors.blue,
      onSecondary: DzColors.onBrand,
      tertiary: brandText,
      error: DzColors.danger,
      onError: DzColors.onBrand,
      surface: bg,
      onSurface: text,
      onSurfaceVariant: dark ? DzColors.muted : const Color(0xFF486E79),
      surfaceContainerLowest: bg,
      surfaceContainerLow: card,
      surfaceContainer: card,
      surfaceContainerHigh: raised,
      surfaceContainerHighest: raised,
      outline: line2,
      outlineVariant: line,
    );
    final base = ThemeData(colorScheme: scheme, useMaterial3: true, brightness: brightness);
    TextStyle? title(TextStyle? s, FontWeight w) => s?.copyWith(fontFamily: 'DZReem', fontFamilyFallback: _titleFallback, fontWeight: w);
    final tt = base.textTheme.apply(fontFamily: 'DZFrank', fontFamilyFallback: _fontFallback, bodyColor: text, displayColor: text);
    final r12 = RoundedRectangleBorder(borderRadius: BorderRadius.circular(12));
    final r14 = RoundedRectangleBorder(borderRadius: BorderRadius.circular(14));
    return base.copyWith(
      scaffoldBackgroundColor: bg,
      canvasColor: bg,
      dividerColor: line,
      dividerTheme: DividerThemeData(color: line, space: 1, thickness: 1),
      textTheme: tt.copyWith(
        headlineMedium: title(tt.headlineMedium, FontWeight.w700),
        headlineSmall: title(tt.headlineSmall, FontWeight.w700),
        titleLarge: title(tt.titleLarge, FontWeight.w700),
        titleMedium: title(tt.titleMedium, FontWeight.w600),
        titleSmall: title(tt.titleSmall, FontWeight.w600),
        labelLarge: tt.labelLarge?.copyWith(fontWeight: FontWeight.w600),
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: card,
        foregroundColor: text,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        shape: Border(bottom: BorderSide(color: line)),
      ),
      // Touch targets: 48px buttons (partner-section: min-height 48, radius 14).
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: DzColors.blue,
          foregroundColor: DzColors.onBrand,
          minimumSize: const Size.fromHeight(54),
          textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
          shape: r14,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(54),
          shape: r14,
          foregroundColor: text,
          side: BorderSide(color: line2),
        ),
      ),
      textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: brandText)),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: card,
        hintStyle: TextStyle(color: dark ? DzColors.muted : const Color(0xFF486E79)),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: line2)),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide(color: line2)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: DzColors.blue, width: 2)),
        errorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: DzColors.dangerFill)),
        focusedErrorBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: DzColors.dangerFill, width: 2)),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 16),
      ),
      cardTheme: CardThemeData(
        elevation: 0,
        color: card,
        surfaceTintColor: Colors.transparent,
        margin: const EdgeInsets.symmetric(vertical: 4),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22), side: BorderSide(color: line)),
      ),
      listTileTheme: ListTileThemeData(iconColor: brandText, textColor: text),
      chipTheme: base.chipTheme.copyWith(
        backgroundColor: raised,
        selectedColor: DzColors.blue,
        secondarySelectedColor: DzColors.blue,
        checkmarkColor: DzColors.onBrand,
        side: BorderSide(color: line),
        labelStyle: TextStyle(color: text, fontWeight: FontWeight.w600),
        secondaryLabelStyle: const TextStyle(color: DzColors.onBrand, fontWeight: FontWeight.w700),
        shape: const StadiumBorder(),
      ),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          backgroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? DzColors.blue : card),
          foregroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? DzColors.onBrand : text),
          side: WidgetStatePropertyAll(BorderSide(color: line2)),
          minimumSize: const WidgetStatePropertyAll(Size(0, 48)),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: card,
        surfaceTintColor: Colors.transparent,
        indicatorColor: dark ? const Color(0xFF2A3E46) : const Color(0xFFD9EDF3),
        iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(color: s.contains(WidgetState.selected) ? brandText : (dark ? DzColors.muted : const Color(0xFF486E79)))),
        labelTextStyle: WidgetStatePropertyAll(TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: text, fontFamilyFallback: _fontFallback)),
      ),
      drawerTheme: DrawerThemeData(backgroundColor: card),
      dialogTheme: DialogThemeData(backgroundColor: card, surfaceTintColor: Colors.transparent, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22))),
      bottomSheetTheme: BottomSheetThemeData(backgroundColor: card, surfaceTintColor: Colors.transparent, shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(22)))),
      snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, shape: r12),
      progressIndicatorTheme: const ProgressIndicatorThemeData(color: DzColors.blue, linearTrackColor: DzColors.border),
    );
  }
}
