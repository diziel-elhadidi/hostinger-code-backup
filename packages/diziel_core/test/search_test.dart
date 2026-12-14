import 'package:diziel_core/diziel_core.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('search ignores alef/ya/ta-marbuta variants, digits and spaces', () {
    expect(matchesSearch('احمد', ['أحمد السيد']), isTrue);
    expect(matchesSearch('الاسكندريه', ['الإسكندرية ← القاهرة']), isTrue);
    expect(matchesSearch('مصطفي', ['مصطفى']), isTrue);
    expect(matchesSearch('نصر١٢٣٤', ['ن ص ر 1234']), isTrue);
    expect(matchesSearch('trp-4cc', ['TRP-4CC972']), isTrue);
    expect(matchesSearch('أسيوط سيد', ['العين السخنة ← أسيوط', 'سيد']), isTrue, reason: 'words across fields');
    expect(matchesSearch('أسوان', ['أسيوط']), isFalse);
    expect(matchesSearch('  ', ['x']), isTrue);
  });

  test('filters OR inside a group and AND across groups, then sort', () {
    final groups = [
      FilterGroup<int>('parity', [FilterOption('even', (n) => n.isEven), FilterOption('odd', (n) => n.isOdd)]),
      FilterGroup<int>('size', [FilterOption('big', (n) => n > 5)]),
    ];
    final sorts = [SortOption<int>('desc', (a, b) => b.compareTo(a))];
    final q = ListQuery<int>(selected: {0: {0}, 1: {0}});
    expect(q.apply([1, 2, 6, 7, 8], searchFields: (n) => ['$n'], groups: groups, sorts: sorts), [8, 6]);
    q.selected[0] = {0, 1};
    expect(q.apply([1, 2, 6, 7, 8], searchFields: (n) => ['$n'], groups: groups, sorts: sorts), [8, 7, 6]);
    expect(q.activeFilterCount, 3);
    q.clear();
    expect(q.apply([1, 2], searchFields: (n) => ['$n']), [1, 2]);
  });
}

