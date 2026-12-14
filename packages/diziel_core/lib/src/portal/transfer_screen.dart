import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:image_picker/image_picker.dart';

import '../api/portal_service.dart';
import '../app/services.dart';
import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';

String _money(double v, String cur) => '${v == v.roundToDouble() ? v.toInt() : v.toStringAsFixed(2)} $cur';

/// شاشة السداد: العميل يشوف المستحق، يختار القناة، ينسخ بياناتها، يرفع صورة
/// الإيصال ويكتب رقم العملية.
///
/// كل بيانات القنوات بتيجي من `GET portal/transfer/info` — مفيش أي رقم أو
/// آيبان مزروع في التطبيق. وبعد الإرسال العملية **مش** بتبقى مدفوعة: بتفضل
/// «بانتظار تأكيد الحسابات» لحد ما الحسابات تطابق المبلغ.
class TransferScreen extends StatefulWidget {
  const TransferScreen({super.key, required this.operation, this.subtitle});

  /// كود العملية اللي عليها المستحق (`op_code` في التحصيلات أو كود الرحلة).
  final String operation;
  final String? subtitle;

  @override
  State<TransferScreen> createState() => _TransferScreenState();
}

class _TransferScreenState extends State<TransferScreen> {
  Future<TransferInfo>? _info;
  final _refNo = TextEditingController();
  final _note = TextEditingController();
  XFile? _receipt;
  bool _busy = false;
  TransferReceipt? _sent;
  String? _error;

  PortalService get _portal => ServicesScope.of(context).portal;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _info ??= _portal.transferInfo(widget.operation);
  }

  @override
  void dispose() {
    _refNo.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _reload() async => setState(() {
        _info = _portal.transferInfo(widget.operation);
        _error = null;
      });

  Future<void> _copy(String value, String what) async {
    await Clipboard.setData(ClipboardData(text: value));
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('اتنسخ $what')));
  }

  Future<void> _pick(ImageSource source) async {
    final f = await ImagePicker().pickImage(source: source, imageQuality: 70, maxWidth: 1800);
    if (f != null && mounted) setState(() => _receipt = f);
  }

  Future<void> _pickReceipt() async {
    final src = await showModalBottomSheet<ImageSource>(
      context: context,
      builder: (c) => SafeArea(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          ListTile(leading: const Icon(Icons.photo_camera_outlined), title: const Text('صوّر الإيصال'), onTap: () => Navigator.pop(c, ImageSource.camera)),
          ListTile(leading: const Icon(Icons.photo_library_outlined), title: const Text('اختار من الصور'), onTap: () => Navigator.pop(c, ImageSource.gallery)),
        ]),
      ),
    );
    if (src != null) await _pick(src);
  }

  Future<void> _submit(TransferInfo info, String channel) async {
    final receipt = _receipt;
    if (receipt == null) {
      setState(() => _error = 'ارفع صورة الإيصال الأول.');
      return;
    }
    if (_refNo.text.trim().isEmpty) {
      setState(() => _error = 'اكتب رقم العملية اللي في الإيصال.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final bytes = await receipt.readAsBytes();
      final res = await _portal.sendTransfer(
        operation: widget.operation,
        channel: channel,
        amount: info.due,
        refNo: _refNo.text.trim(),
        note: _note.text.trim(),
        fileName: receipt.name.isEmpty ? 'receipt.jpg' : receipt.name,
        bytes: bytes,
      );
      if (mounted) setState(() => _sent = res);
    } on AuthException catch (e) {
      if (mounted) setState(() => _error = e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('السداد')),
        body: FutureBuilder<TransferInfo>(
          future: _info,
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) {
              return const Center(child: CircularProgressIndicator());
            }
            if (snap.hasError) {
              final err = snap.error;
              return Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(mainAxisSize: MainAxisSize.min, children: [
                    Text(err is AuthException ? err.messageAr : 'ما قدرناش نحمّل بيانات السداد.', textAlign: TextAlign.center),
                    const SizedBox(height: 12),
                    OutlinedButton(onPressed: _reload, child: const Text('جرّب تاني')),
                  ]),
                ),
              );
            }
            final info = snap.data!;
            if (_sent != null) return _sentView(info, _sent!);
            return _formView(info);
          },
        ),
      );

  /// بعد الإرسال: الحالة اللي السيرفر رجّعها. مفيش «مدفوع» من التطبيق.
  Widget _sentView(TransferInfo info, TransferReceipt r) => ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            color: r.confirmed
                ? DzColors.success.withValues(alpha: .12)
                : (r.rejected ? DzColors.danger.withValues(alpha: .12) : DzColors.warning.withValues(alpha: .16)),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(children: [
                  Icon(r.confirmed
                      ? Icons.verified_outlined
                      : (r.rejected ? Icons.cancel_outlined : Icons.hourglass_top_rounded),
                      color: r.confirmed ? DzColors.success : (r.rejected ? DzColors.danger : DzColors.warning)),
                  const SizedBox(width: 10),
                  Expanded(child: Text(r.labelAr, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16))),
                ]),
                const SizedBox(height: 8),
                Text(
                  r.confirmed
                      ? 'الحسابات أكدت وصول المبلغ. العملية اتقفلت.'
                      : r.rejected
                          ? 'الحسابات رفضت الإيصال. كلّم الحسابات قبل ما تبعت تاني.'
                          : 'استلمنا الإيصال. الحسابات هتراجع المبلغ وتأكده، وساعتها بس العملية تبقى مدفوعة.',
                  style: const TextStyle(height: 1.6),
                ),
                if (r.transferRef.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Text('مرجع التحويل: ${r.transferRef}', style: const TextStyle(color: DzColors.muted)),
                ],
              ]),
            ),
          ),
          const SizedBox(height: 12),
          OutlinedButton(onPressed: () => Navigator.of(context).pop(true), child: const Text('رجوع')),
        ],
      );

  Widget _formView(TransferInfo info) => ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (widget.subtitle != null) ...[
            Text(widget.subtitle!, style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 8),
          ],
          if (!info.enabled)
            const Card(child: Padding(padding: EdgeInsets.all(16), child: Text('السداد مش متاح للعملية دي دلوقتي. كلّم الحسابات لو محتاج تسدد.')))
          else if (!info.hasDue)
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('مفيش مستحق على العملية دي دلوقتي.', style: TextStyle(fontWeight: FontWeight.w700)),
                  if (info.status.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text('حالة التحويل: ${_statusAr(info.status)}', style: const TextStyle(color: DzColors.muted)),
                  ],
                ]),
              ),
            )
          else ...[
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Row(children: [
                  const Icon(Icons.account_balance_wallet_outlined),
                  const SizedBox(width: 10),
                  const Text('المستحق', style: TextStyle(fontWeight: FontWeight.w700)),
                  const Spacer(),
                  Text(_money(info.due, info.cur), style: const TextStyle(fontWeight: FontWeight.w900, fontSize: 18)),
                ]),
              ),
            ),
            if (info.status.isNotEmpty) ...[
              const SizedBox(height: 8),
              Row(children: [
                const Icon(Icons.info_outline, size: 18, color: DzColors.muted),
                const SizedBox(width: 6),
                Text('حالة التحويل: ${_statusAr(info.status)}', style: const TextStyle(color: DzColors.muted)),
              ]),
            ],
            const SizedBox(height: 14),
            const Text('حوّل على أي قناة من دول، وبعدين ارفع الإيصال تحت.', style: TextStyle(color: DzColors.muted, height: 1.6)),
            const SizedBox(height: 8),
            for (final a in info.accounts) _channelCard(info, a),
            const SizedBox(height: 16),
            const Divider(),
            const SizedBox(height: 8),
            const Text('بعد التحويل', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
            const SizedBox(height: 10),
            TextField(
              controller: _refNo,
              textInputAction: TextInputAction.next,
              decoration: const InputDecoration(labelText: 'رقم العملية (من الإيصال)', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _note,
              maxLines: 2,
              decoration: const InputDecoration(labelText: 'ملاحظة (اختياري)', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: _busy ? null : _pickReceipt,
              icon: const Icon(Icons.upload_file_outlined),
              label: Text(_receipt == null ? 'ارفع صورة الإيصال' : 'الإيصال: ${_receipt!.name}'),
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(_error!, style: const TextStyle(color: DzColors.danger, height: 1.5)),
            ],
            const SizedBox(height: 16),
            SizedBox(
              height: 50,
              child: FilledButton(
                onPressed: _busy ? null : () => _submit(info, info.channel.isEmpty ? (info.accounts.isEmpty ? '' : info.accounts.first.channel) : info.channel),
                child: _busy
                    ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2))
                    : const Text('إرسال الإيصال'),
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'بعد الإرسال العملية بتفضل «بانتظار تأكيد الحسابات» لحد ما الحسابات تطابق المبلغ. الإيصال لوحده مش إثبات دفع.',
              style: TextStyle(color: DzColors.muted, height: 1.6, fontSize: 12),
            ),
          ],
        ],
      );

  Widget _channelCard(TransferInfo info, TransferChannel a) {
    final rows = <(String, String)>[
      if (a.holder.isNotEmpty) ('صاحب الحساب', a.holder),
      if (a.bank.isNotEmpty) ('البنك', a.bank),
      if (a.accountNo.isNotEmpty) ('رقم الحساب', a.accountNo),
      if (a.iban.isNotEmpty) ('IBAN', a.iban),
      if (a.channel != 'bank' && a.channel != 'bank_transfer' && info.payNumber.isNotEmpty && info.payNumber != a.accountNo) ('رقم الدفع', info.payNumber),
      if (a.address.isNotEmpty) ('العنوان', a.address),
      if (a.note.isNotEmpty) ('ملاحظة', a.note),
    ];
    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            const Icon(Icons.account_balance_outlined, size: 20),
            const SizedBox(width: 8),
            Text(a.label, style: const TextStyle(fontWeight: FontWeight.w800)),
          ]),
          const SizedBox(height: 8),
          for (final r in rows)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Row(children: [
                Text('${r.$1}: ', style: const TextStyle(color: DzColors.muted)),
                Expanded(
                  child: SelectableText(
                    r.$2,
                    style: const TextStyle(fontFamily: 'monospace', fontWeight: FontWeight.w600),
                  ),
                ),
                IconButton(
                  tooltip: 'انسخ',
                  visualDensity: VisualDensity.compact,
                  icon: const Icon(Icons.copy_rounded, size: 18),
                  onPressed: () => _copy(r.$2, r.$1),
                ),
              ]),
            ),
        ]),
      ),
    );
  }

  /// حالات التحويل زي ما السيرفر بيبعتها. المجهول بيتعرض زي ما هو بدل ما
  /// يختفي، عشان ما نكدبش على العميل.
  static String _statusAr(String s) => switch (s) {
        'مستني تأكيد التحويل' || 'pending' || 'pending_review' || 'awaiting_review' => 'بانتظار تأكيد الحسابات',
        'مدفوع' || 'matched' || 'confirmed' || 'paid' => 'تم التأكيد',
        'مرفوض' || 'rejected' || 'declined' => 'مرفوض — كلّم الحسابات',
        _ => s,
      };
}
