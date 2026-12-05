import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

/// Base layer for every map in the apps: plain OpenStreetMap tiles with a dark
/// colour matrix applied to each tile, the same treatment the website uses.
/// No API key, no paid tile provider: the filter turns the light OSM tiles into
/// the dark palette (land #1A1E20, water #34444C, road labels #B9DEF0) so the
/// map sits inside the dark design system instead of glowing white behind it.
/// OSM prints Egyptian place names in Arabic on the tiles themselves, so no
/// extra label layer is needed.
class EgyptBaseLayers {
  /// Invert + hue-rotate(180°) to get a dark map, then desaturate and tint
  /// toward the brand slate so parks and motorways stop shouting.
  static const darkMatrix = <double>[
    -0.081, -0.699, -0.070, 0, 228.75, // R
    -0.250, -0.686, -0.084, 0, 274.10, // G
    -0.270, -0.904, 0.074, 0, 296.50, // B
    0, 0, 0, 1, 0, // A
  ];

  static Widget _darkTile(BuildContext context, Widget tileWidget, TileImage tile) {
    return ColorFiltered(
      colorFilter: const ColorFilter.matrix(darkMatrix),
      child: tileWidget,
    );
  }

  static TileLayer tiles() => TileLayer(
        urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        userAgentPackageName: 'app.diziel',
        maxZoom: 19,
        tileBuilder: _darkTile,
      );

  /// Keeps the camera over Egypt (with the Red Sea and the Mediterranean coast).
  static final cameraConstraint = CameraConstraint.contain(
    bounds: LatLngBounds(const LatLng(21.5, 24.5), const LatLng(32.2, 35.2)),
  );

  static const attribution = RichAttributionWidget(showFlutterMapAttribution: false, attributions: [
    TextSourceAttribution('OpenStreetMap'),
  ]);
}
