import 'package:flutter/material.dart';

import 'search.dart';

/// Search box + one-tap quick filters + a full filter/sort sheet, shared by
/// every list in the apps so search works the same way everywhere.
///
/// The first filter group is shown as chips under the search box for one-tap
/// use; all groups and the sort order are in the "فلترة" sheet.
class SearchFilterBar<T> extends StatefulWidget {
  const SearchFilterBar({
    super.key,
    required this.query,
    required this.onChanged,
    required this.hint,
    required this.total,
    required this.shown,
    this.groups = const [],
    this.sorts = const [],
  });

  final ListQuery<T> query;
  final VoidCallback onChanged;
  final String hint;
  final int total;
  final int shown;
  final List<FilterGroup<T>> groups;
  final List<SortOption<T>> sorts;

  @override
  State<SearchFilterBar<T>> createState() => _SearchFilterBarState<T>();
}

class _SearchFilterBarState<T> extends State<SearchFilterBar<T>> {
  late final _text = TextEditingController(text: widget.query.text);

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _toggle(int group, int option) {
    final set = widget.query.selected.putIfAbsent(group, () => {});
    set.contains(option) ? set.remove(option) : set.add(option);
    widget.onChanged();
  }

  Future<void> _openSheet() async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (context) => StatefulBuilder(
        builder: (context, setSheet) {
          void update(VoidCallback f) {
            f();
            setSheet(() {});
            widget.onChanged();
          }

          return ListView(
            shrinkWrap: true,
            padding: const EdgeInsets.all(20),
            children: [
              Row(
                children: [
                  Expanded(child: Text('فلترة وترتيب', style: Theme.of(context).textTheme.titleLarge)),
                  TextButton(
                    onPressed: () => update(() {
                      widget.query.selected.clear();
                      widget.query.sortIndex = 0;
                    }),
                    child: const Text('مسح الكل'),
                  ),
                ],
              ),
              for (var g = 0; g < widget.groups.length; g++) ...[
                const SizedBox(height: 12),
                Text(widget.groups[g].labelAr, style: Theme.of(context).textTheme.titleSmall),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    for (var o = 0; o < widget.groups[g].options.length; o++)
                      FilterChip(
                        label: Text(widget.groups[g].options[o].labelAr),
                        selected: widget.query.selected[g]?.contains(o) ?? false,
                        onSelected: (_) => update(() {
                          final set = widget.query.selected.putIfAbsent(g, () => {});
                          set.contains(o) ? set.remove(o) : set.add(o);
                        }),
                      ),
                  ],
                ),
              ],
              if (widget.sorts.length > 1) ...[
                const SizedBox(height: 16),
                Text('الترتيب', style: Theme.of(context).textTheme.titleSmall),
                for (var s = 0; s < widget.sorts.length; s++)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(widget.query.sortIndex == s ? Icons.radio_button_checked : Icons.radio_button_off),
                    title: Text(widget.sorts[s].labelAr),
                    onTap: () => update(() => widget.query.sortIndex = s),
                  ),
              ],
              const SizedBox(height: 16),
              FilledButton(onPressed: () => Navigator.pop(context), child: Text('اعرض ${widget.shown} نتيجة')),
            ],
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final q = widget.query;
    final quick = widget.groups.isEmpty ? null : widget.groups.first;
    final filtered = q.text.isNotEmpty || q.activeFilterCount > 0;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: TextField(
                controller: _text,
                textInputAction: TextInputAction.search,
                decoration: InputDecoration(
                  hintText: widget.hint,
                  prefixIcon: const Icon(Icons.search),
                  suffixIcon: _text.text.isEmpty
                      ? null
                      : IconButton(
                          tooltip: 'مسح البحث',
                          icon: const Icon(Icons.close),
                          onPressed: () {
                            _text.clear();
                            q.text = '';
                            widget.onChanged();
                          },
                        ),
                ),
                onChanged: (v) {
                  q.text = v;
                  widget.onChanged();
                },
              ),
            ),
            if (widget.groups.isNotEmpty || widget.sorts.length > 1) ...[
              const SizedBox(width: 8),
              Badge(
                isLabelVisible: q.activeFilterCount > 0,
                label: Text('${q.activeFilterCount}'),
                child: IconButton.filledTonal(
                  tooltip: 'فلترة وترتيب',
                  iconSize: 26,
                  onPressed: _openSheet,
                  icon: const Icon(Icons.tune),
                ),
              ),
            ],
          ],
        ),
        if (quick != null) ...[
          const SizedBox(height: 8),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (var o = 0; o < quick.options.length; o++)
                  Padding(
                    padding: const EdgeInsetsDirectional.only(end: 8),
                    child: FilterChip(
                      label: Text(quick.options[o].labelAr),
                      selected: q.selected[0]?.contains(o) ?? false,
                      onSelected: (_) => _toggle(0, o),
                    ),
                  ),
              ],
            ),
          ),
        ],
        if (filtered)
          Padding(
            padding: const EdgeInsets.only(top: 6),
            child: Row(
              children: [
                Text('${widget.shown} من ${widget.total}', style: Theme.of(context).textTheme.bodySmall),
                const Spacer(),
                TextButton(
                  onPressed: () {
                    _text.clear();
                    q.clear();
                    widget.onChanged();
                  },
                  child: const Text('مسح البحث والفلاتر'),
                ),
              ],
            ),
          ),
      ],
    );
  }
}
