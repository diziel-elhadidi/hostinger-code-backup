import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Six separate boxes for a 6-digit code: one digit per box, advance on type,
/// back on delete, and a pasted 6-digit code fills all six at once.
///
/// One implementation for every place that asks for a code: portal login,
/// portal signup and the app login. Do not write a second one.
class CodeBoxes extends StatefulWidget {
  const CodeBoxes({super.key, this.length = 6, this.autofocus = true, this.onCompleted, this.onChanged});

  final int length;
  final bool autofocus;
  final ValueChanged<String>? onCompleted;
  final ValueChanged<String>? onChanged;

  @override
  State<CodeBoxes> createState() => CodeBoxesState();
}

class CodeBoxesState extends State<CodeBoxes> {
  late final List<TextEditingController> _c = List.generate(widget.length, (_) => TextEditingController());
  late final List<FocusNode> _f = List.generate(widget.length, (_) => FocusNode());
  bool _filling = false;

  String get value => _c.map((x) => x.text).join();

  @override
  void initState() {
    super.initState();
    for (var i = 0; i < _c.length; i++) {
      _c[i].addListener(() => _onChanged(i));
    }
    if (widget.autofocus) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _f.first.requestFocus();
      });
    }
  }

  @override
  void dispose() {
    for (final c in _c) {
      c.dispose();
    }
    for (final f in _f) {
      f.dispose();
    }
    super.dispose();
  }

  void clear() {
    _filling = true;
    for (final c in _c) {
      c.clear();
    }
    _filling = false;
    if (mounted) _f.first.requestFocus();
  }

  void _onChanged(int i) {
    if (_filling) return;
    final text = _c[i].text.replaceAll(RegExp(r'[^0-9]'), '');
    if (text.length > 1) {
      _fill(text);
      return;
    }
    if (text.isNotEmpty && i < _c.length - 1) {
      _f[i + 1].requestFocus();
    }
    _report();
  }

  /// A pasted (or fast-typed) run of digits lands across the boxes in order.
  void _fill(String digits) {
    _filling = true;
    final d = digits.replaceAll(RegExp(r'[^0-9]'), '');
    for (var i = 0; i < _c.length; i++) {
      _c[i].text = i < d.length ? d[i] : '';
    }
    _filling = false;
    final last = d.length >= _c.length ? _c.length - 1 : d.length;
    if (last >= 0 && last < _c.length) _f[last].requestFocus();
    _report();
  }

  void _report() {
    final v = value;
    widget.onChanged?.call(v);
    if (v.length == _c.length) widget.onCompleted?.call(v);
  }

  KeyEventResult _onKey(int i, KeyEvent e) {
    if (e is! KeyDownEvent) return KeyEventResult.ignored;
    if (e.logicalKey != LogicalKeyboardKey.backspace) return KeyEventResult.ignored;
    if (_c[i].text.isNotEmpty) return KeyEventResult.ignored;
    if (i > 0) {
      _c[i - 1].text = '';
      _f[i - 1].requestFocus();
      _report();
      return KeyEventResult.handled;
    }
    return KeyEventResult.ignored;
  }

  @override
  Widget build(BuildContext context) {
    final rtl = Directionality.of(context) == TextDirection.rtl;
    final boxes = <Widget>[
      for (var i = 0; i < _c.length; i++)
        SizedBox(
          width: 44,
          child: KeyboardListener(
            focusNode: FocusNode(),
            onKeyEvent: (e) => _onKey(i, e),
            child: TextField(
              controller: _c[i],
              focusNode: _f[i],
              autofocus: widget.autofocus && i == 0,
              textAlign: TextAlign.center,
              textDirection: TextDirection.ltr,
              keyboardType: TextInputType.number,
              autofillHints: const [AutofillHints.oneTimeCode],
              inputFormatters: [
                FilteringTextInputFormatter.digitsOnly,
                LengthLimitingTextInputFormatter(widget.length),
              ],
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600),
              decoration: const InputDecoration(counterText: '', contentPadding: EdgeInsets.symmetric(vertical: 12)),
            ),
          ),
        ),
    ];
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      textDirection: rtl ? TextDirection.rtl : TextDirection.ltr,
      children: [for (final b in boxes) Padding(padding: const EdgeInsets.symmetric(horizontal: 3), child: b)],
    );
  }
}
