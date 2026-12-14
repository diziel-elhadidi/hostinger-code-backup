import 'package:flutter/material.dart';

import 'vehicle_catalog.dart';

/// Horizontal strip of vehicle types with photos. Tapping one shows its
/// details; [onSelected] lets a screen (e.g. new order) pick it.
class VehicleTypeGallery extends StatelessWidget {
  const VehicleTypeGallery({super.key, this.title = 'أنواع العربيات', this.onSelected});

  final String title;
  final ValueChanged<VehicleTypeInfo>? onSelected;

  @override
  Widget build(BuildContext context) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          SizedBox(
            height: 176,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: vehicleCatalog.length,
              separatorBuilder: (_, __) => const SizedBox(width: 10),
              itemBuilder: (context, i) => _VehicleCard(
                info: vehicleCatalog[i],
                onTap: () => onSelected != null ? onSelected!(vehicleCatalog[i]) : _showDetails(context, vehicleCatalog[i]),
              ),
            ),
          ),
        ],
      );

  void _showDetails(BuildContext context, VehicleTypeInfo info) => showModalBottomSheet<void>(
        context: context,
        useSafeArea: true,
        builder: (context) => Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: AspectRatio(aspectRatio: 4 / 3, child: _dim(Image(image: info.imageProvider, fit: BoxFit.cover))),
              ),
              const SizedBox(height: 12),
              Text(info.nameAr, style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 4),
              Text(info.composition.labelAr),
              Text('مناسبة لـ: ${info.usesAr}'),
            ],
          ),
        ),
      );
}

class _VehicleCard extends StatelessWidget {
  const _VehicleCard({required this.info, required this.onTap});

  final VehicleTypeInfo info;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => SizedBox(
        width: 150,
        child: Card(
          clipBehavior: Clip.antiAlias,
          margin: EdgeInsets.zero,
          child: InkWell(
            onTap: onTap,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Expanded(child: _dim(Image(image: ResizeImage(info.imageProvider, width: 300), fit: BoxFit.cover))),
                Padding(
                  padding: const EdgeInsets.fromLTRB(10, 8, 10, 2),
                  child: Text(info.nameAr, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(10, 0, 10, 8),
                  child: Text(info.composition.labelAr, maxLines: 1, style: Theme.of(context).textTheme.bodySmall),
                ),
              ],
            ),
          ),
        ),
      );
}

/// "What a good photo looks like" before uploading a document.
class DocumentSampleCard extends StatelessWidget {
  const DocumentSampleCard({super.key, required this.title, required this.image, required this.tips});

  final String title;
  final ImageProvider image;
  final List<String> tips;

  @override
  Widget build(BuildContext context) => Card(
        clipBehavior: Clip.antiAlias,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            AspectRatio(aspectRatio: 4 / 3, child: Image(image: ResizeImage(image, width: 800), fit: BoxFit.cover)),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(title, style: Theme.of(context).textTheme.titleSmall),
                  const SizedBox(height: 4),
                  for (final tip in tips) Text('• $tip', style: Theme.of(context).textTheme.bodySmall),
                ],
              ),
            ),
          ],
        ),
      );
}


/// Dims the white-background vehicle photos so they sit on the dark cards
/// instead of showing as bright rectangles.
Widget _dim(Widget image) => ColorFiltered(
      colorFilter: const ColorFilter.mode(Color(0xFFB9C7CC), BlendMode.modulate),
      child: image,
    );
