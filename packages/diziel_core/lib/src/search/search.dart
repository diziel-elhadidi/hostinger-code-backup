import '../validation/egypt.dart';

/// Normalizes text so a search ignores how people happen to type it:
/// alef/ya/ta-marbuta variants, tashkeel and tatweel, Arabic-Indic digits,
/// case, and spaces/dashes (so "ن ص ر 1234" matches "نصر1234" and
/// "trp-4cc" matches "TRP-4CC972").
String normalizeForSearch(String input) {
  var s = normalizeDigits(input).toLowerCase();
  s = s
      .replaceAll(RegExp('[أإآٱ]'), 'ا')
      .replaceAll('ى', 'ي')
      .replaceAll('ة', 'ه')
      .replaceAll('ؤ', 'و')
      .replaceAll('ئ', 'ي')
      .replaceAll(RegExp('[ً-ْٰـ]'), '');
  return s.replaceAll(RegExp(r'[\s\-_.·/]+'), '');
}

/// True when every word of [query] appears in at least one of [fields],
/// in any order. An empty query matches everything.
bool matchesSearch(String query, Iterable<String?> fields) {
  final words = normalizeDigits(query).trim().split(RegExp(r'\s+')).where((w) => w.isNotEmpty).map(normalizeForSearch);
  if (words.isEmpty) return true;
  final haystack = fields.whereType<String>().map(normalizeForSearch).join('|');
  return words.every(haystack.contains);
}

/// One option of a filter group (e.g. status = "موقوف").
class FilterOption<T> {
  const FilterOption(this.labelAr, this.test);

  final String labelAr;
  final bool Function(T item) test;
}

/// A named group of options. Options inside a group are OR-ed; groups are
/// AND-ed with each other and with the search text.
class FilterGroup<T> {
  const FilterGroup(this.labelAr, this.options);

  final String labelAr;
  final List<FilterOption<T>> options;
}

class SortOption<T> {
  const SortOption(this.labelAr, this.compare);

  final String labelAr;
  final int Function(T a, T b) compare;
}

/// The current search, filters and sort for one list.
class ListQuery<T> {
  ListQuery({this.text = '', Map<int, Set<int>>? selected, this.sortIndex = 0}) : selected = selected ?? {};

  String text;

  /// Group index → selected option indexes.
  final Map<int, Set<int>> selected;
  int sortIndex;

  int get activeFilterCount => selected.values.fold(0, (n, s) => n + s.length);

  void clear() {
    text = '';
    selected.clear();
  }

  List<T> apply(
    List<T> items, {
    required Iterable<String?> Function(T item) searchFields,
    List<FilterGroup<T>> groups = const [],
    List<SortOption<T>> sorts = const [],
  }) {
    final result = items.where((item) {
      if (!matchesSearch(text, searchFields(item))) return false;
      for (final entry in selected.entries) {
        if (entry.value.isEmpty) continue;
        final options = groups[entry.key].options;
        if (!entry.value.any((i) => options[i].test(item))) return false;
      }
      return true;
    }).toList();
    if (sorts.isNotEmpty) result.sort(sorts[sortIndex.clamp(0, sorts.length - 1)].compare);
    return result;
  }
}
