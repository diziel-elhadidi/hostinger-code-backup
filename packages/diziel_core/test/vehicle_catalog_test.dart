import 'dart:io';

import 'package:diziel_core/diziel_core.dart';
import 'package:flutter_test/flutter_test.dart';

/// Works whether tests run from the package or from the workspace root.
File _asset(String path) {
  final local = File('assets/images/$path');
  return local.existsSync() ? local : File('packages/diziel_core/assets/images/$path');
}

void main() {
  test('every vehicle type has a bundled photo and a unique code', () {
    expect(vehicleCatalog.map((v) => v.code).toSet().length, vehicleCatalog.length);
    for (final v in vehicleCatalog) {
      expect(_asset('vehicles/${v.image}').existsSync(), isTrue, reason: v.image);
    }
  });

  test('every document sample is bundled and each role has its documents', () {
    for (final d in documentSamples) {
      expect(_asset('documents/${d.image}').existsSync(), isTrue, reason: d.image);
    }
    expect(documentSamplesFor(AppRole.driver).map((d) => d.code), containsAll(['national_id', 'driver_license']));
    expect(documentSamplesFor(AppRole.owner).map((d) => d.code), contains('vehicle_license'));
    expect(documentSamplesFor(AppRole.client).map((d) => d.code), contains('national_id'));
  });
}
