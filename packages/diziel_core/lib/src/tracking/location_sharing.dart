import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';

import '../theme/app_theme.dart';

/// Prominent disclosure shown BEFORE the system location prompt, as Google
/// Play and Apple require for background location: what we collect, when,
/// why, who sees it, and when it stops. Returns true only on explicit consent.
Future<bool> showLocationDisclosure(BuildContext context) async {
  final ok = await showModalBottomSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    isDismissible: false,
    builder: (context) => Padding(
      padding: const EdgeInsets.all(20),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Icon(Icons.location_on, size: 48, color: DzColors.blue),
          const SizedBox(height: 12),
          Text('ديزل محتاج يعرف مكانك أثناء الشغل', textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 16),
          const _Point(Icons.local_shipping, 'بنبعت موقعك أثناء الرحلة الشغالة، حتى لو التطبيق مقفول أو الشاشة مطفية. لو مفيش رحلة شغالة السيرفر مش بيحفظ حاجة.'),
          const _Point(Icons.visibility, 'بيشوفه العميل صاحب الشحنة، وصاحب العربية أو الوكيل، وفريق التشغيل، عشان يتابعوا الشحنة ويعرفوا ميعاد الوصول.'),
          const _Point(Icons.history, 'بنحتفظ بمسار الرحلة 90 يوم، وبعدها بيتمسح.'),
          const _Point(Icons.stop_circle_outlined, 'المشاركة بتقف لما السيرفر يبلّغنا إن الرحلة خلصت (بعد التسليم أو الإلغاء). لو النت ضعيف ممكن تتأخر، وتقدر توقفها بنفسك في أي وقت بزرار "جاهز · وقّف".'),
          const _Point(Icons.notifications_active_outlined, 'طول ما الموقع بيتشارك هيظهرلك إشعار ثابت.'),
          const SizedBox(height: 16),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('موافق، كمّل')),
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('مش دلوقتي')),
        ],
      ),
    ),
  );
  return ok ?? false;
}

class _Point extends StatelessWidget {
  const _Point(this.icon, this.text);

  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 22),
          const SizedBox(width: 10),
          Expanded(child: Text(text)),
        ]),
      );
}

enum SharingResult { started, declined, servicesOff, denied, deniedForever }

/// Sends the driver's position while ready or on a trip. On Android it runs
/// as a foreground service with a visible notification, so it keeps working
/// with the screen off (decision: native app, spec §18.2).
class LocationSharer extends ChangeNotifier {
  StreamSubscription<Position>? _sub;
  Position? last;

  bool get isSharing => _sub != null;

  Future<SharingResult> start(BuildContext context, {required void Function(Position) onPosition}) async {
    if (!await showLocationDisclosure(context)) return SharingResult.declined;
    if (!await Geolocator.isLocationServiceEnabled()) return SharingResult.servicesOff;
    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) permission = await Geolocator.requestPermission();
    if (permission == LocationPermission.denied) return SharingResult.denied;
    if (permission == LocationPermission.deniedForever) return SharingResult.deniedForever;

    final settings = defaultTargetPlatform == TargetPlatform.android
        ? AndroidSettings(
            accuracy: LocationAccuracy.high,
            distanceFilter: 50,
            intervalDuration: const Duration(seconds: 20),
            foregroundNotificationConfig: const ForegroundNotificationConfig(
              notificationTitle: 'ديزل بيشارك موقعك',
              notificationText: 'بتقف بعد ما الرحلة تخلص، أو افتح التطبيق وادوس "جاهز · وقّف".',
              enableWakeLock: true,
              setOngoing: true,
            ),
          )
        : AppleSettings(
            accuracy: LocationAccuracy.high,
            distanceFilter: 50,
            allowBackgroundLocationUpdates: true,
            showBackgroundLocationIndicator: true,
            pauseLocationUpdatesAutomatically: false,
          );
    _sub = Geolocator.getPositionStream(locationSettings: settings).listen((p) {
      last = p;
      onPosition(p);
      notifyListeners();
    });
    notifyListeners();
    return SharingResult.started;
  }

  Future<void> stop() async {
    await _sub?.cancel();
    _sub = null;
    notifyListeners();
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }
}

String sharingResultMessage(SharingResult r) => switch (r) {
      SharingResult.started => 'إنت جاهز للشغل، وموقعك بيتشارك',
      SharingResult.declined => 'مش هنشارك موقعك. التتبع على الخريطة مش هيشتغل لرحلتك.',
      SharingResult.servicesOff => 'شغّل الـ GPS من إعدادات الموبايل',
      SharingResult.denied => 'محتاجين إذن الموقع عشان تتبع الرحلة',
      SharingResult.deniedForever => 'إذن الموقع مقفول. افتحه من إعدادات التطبيق.',
    };
