import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../auth/auth_repository.dart';
import '../theme/app_theme.dart';
import '../widgets/common.dart';
import 'staff_api.dart';
import 'staff_screens.dart';

/// The files kept on one record (license, receipt, POD photo, contract): the
/// same list, the same kinds and the same 8 MB / allowed-types rules as the
/// dashboard. Photos open full screen; other documents show their details.
class StaffAttachmentsSection extends StatefulWidget {
  const StaffAttachmentsSection({super.key, required this.entity, required this.code, this.canEdit = false});

  final String entity;
  final String code;
  final bool canEdit;

  @override
  State<StaffAttachmentsSection> createState() => _StaffAttachmentsSectionState();
}

class _StaffAttachmentsSectionState extends State<StaffAttachmentsSection> {
  Future<List<StaffAttachment>>? _f;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _f ??= _load();
  }

  Future<List<StaffAttachment>> _load() => StaffScope.of(context).api.attachments(widget.entity, widget.code);

  void _reload() => setState(() => _f = _load());

  Future<void> _add() async {
    final kinds = StaffScope.of(context).session.attachKinds;
    final added = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _UploadSheet(entity: widget.entity, code: widget.code, kinds: kinds),
    );
    if (!mounted || added != true) return;
    _reload();
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('اترفع المرفق')));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return FutureBuilder<List<StaffAttachment>>(
      future: _f,
      builder: (context, snap) {
        final items = snap.data ?? const <StaffAttachment>[];
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(DzSpace.md, DzSpace.lg, DzSpace.sm, 0),
              child: Row(children: [
                Expanded(child: Text(snap.hasData ? 'المرفقات (${items.length})' : 'المرفقات', style: theme.textTheme.titleSmall)),
                if (widget.canEdit)
                  TextButton.icon(
                    onPressed: _add,
                    icon: const Icon(Icons.upload_file_outlined, size: 18),
                    label: const Text('ارفع'),
                  ),
              ]),
            ),
            if (snap.connectionState == ConnectionState.waiting)
              const Padding(
                padding: EdgeInsets.symmetric(horizontal: DzSpace.md, vertical: DzSpace.sm),
                child: LinearProgressIndicator(),
              ),
            if (snap.hasError)
              Padding(
                padding: const EdgeInsets.fromLTRB(DzSpace.md, 0, DzSpace.md, DzSpace.sm),
                child: Row(children: [
                  Expanded(child: Text('مش قادرين نجيب المرفقات', style: theme.textTheme.bodySmall)),
                  TextButton(onPressed: _reload, child: const Text('جرّب تاني')),
                ]),
              ),
            if (snap.hasData && items.isEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(DzSpace.md, 0, DzSpace.md, DzSpace.sm),
                child: Text(
                  widget.canEdit ? 'مفيش مرفقات. ارفع صورة أو مستند.' : 'مفيش مرفقات على السجل ده',
                  style: theme.textTheme.bodySmall,
                ),
              ),
            for (final a in items) _AttachmentTile(attachment: a, onChanged: _reload),
          ],
        );
      },
    );
  }
}

class _AttachmentTile extends StatefulWidget {
  const _AttachmentTile({required this.attachment, required this.onChanged});

  final StaffAttachment attachment;
  final VoidCallback onChanged;

  @override
  State<_AttachmentTile> createState() => _AttachmentTileState();
}

class _AttachmentTileState extends State<_AttachmentTile> {
  bool _busy = false;

  Future<void> _open() async {
    final a = widget.attachment;
    if (!a.isImage) {
      await showModalBottomSheet<void>(context: context, builder: (_) => _DetailsSheet(attachment: a));
      return;
    }
    setState(() => _busy = true);
    try {
      final bytes = await StaffScope.of(context).api.attachmentBytes(a.id);
      if (!mounted) return;
      await Navigator.of(context).push(MaterialPageRoute<void>(
        builder: (_) => Scaffold(
          appBar: AppBar(title: Text(a.name)),
          backgroundColor: Colors.black,
          body: Center(child: InteractiveViewer(maxScale: 6, child: Image.memory(Uint8List.fromList(bytes)))),
        ),
      ));
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _delete() async {
    final a = widget.attachment;
    final ok = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('تحذف المرفق؟'),
        content: Text(a.name),
        actions: [
          TextButton(onPressed: () => Navigator.of(c).pop(false), child: const Text('لأ')),
          FilledButton(onPressed: () => Navigator.of(c).pop(true), child: const Text('احذف')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await StaffScope.of(context).api.deleteAttachment(a.id);
      widget.onChanged();
    } on AuthException catch (e) {
      if (mounted) showError(context, e.messageAr);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.attachment;
    final when = a.createdAt.length >= 10 ? a.createdAt.substring(0, 10) : a.createdAt;
    final parts = [a.kind, a.sizeLabel, when, a.createdBy].where((s) => s.trim().isNotEmpty).join(' • ');
    return ListTile(
      dense: true,
      leading: Icon(a.isImage
          ? Icons.image_outlined
          : a.mime.contains('pdf')
              ? Icons.picture_as_pdf_outlined
              : Icons.description_outlined),
      title: Text(a.name, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(parts, maxLines: 1, overflow: TextOverflow.ellipsis),
      trailing: _busy
          ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2))
          : a.canDelete
              ? IconButton(icon: const Icon(Icons.delete_outline), onPressed: _delete, tooltip: 'احذف')
              : const Icon(Icons.chevron_left, size: 18),
      onTap: _busy ? null : _open,
    );
  }
}

class _DetailsSheet extends StatelessWidget {
  const _DetailsSheet({required this.attachment});

  final StaffAttachment attachment;

  @override
  Widget build(BuildContext context) {
    final a = attachment;
    final theme = Theme.of(context);
    final when = a.createdAt.length >= 10 ? a.createdAt.substring(0, 10) : a.createdAt;
    final rows = <String, String>{
      'النوع': a.kind,
      'الحجم': a.sizeLabel,
      if (a.mime.isNotEmpty) 'الصيغة': a.mime,
      if (a.createdBy.isNotEmpty) 'رفعه': a.createdBy,
      if (when.isNotEmpty) 'التاريخ': when,
      if (a.note.isNotEmpty) 'ملاحظة': a.note,
    };
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(DzSpace.md),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(a.name, style: theme.textTheme.titleMedium),
          const SizedBox(height: DzSpace.sm),
          for (final e in rows.entries)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                SizedBox(width: 80, child: Text(e.key, style: theme.textTheme.bodySmall)),
                Expanded(child: Text(e.value)),
              ]),
            ),
          const SizedBox(height: DzSpace.md),
          Text('المرفقات اللي مش صور تتفتح من الداشبورد.', style: theme.textTheme.bodySmall),
        ]),
      ),
    );
  }
}

class _UploadSheet extends StatefulWidget {
  const _UploadSheet({required this.entity, required this.code, required this.kinds});

  final String entity;
  final String code;
  final List<String> kinds;

  @override
  State<_UploadSheet> createState() => _UploadSheetState();
}

class _UploadSheetState extends State<_UploadSheet> {
  static const _allowed = ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'doc', 'docx', 'xls', 'xlsx', 'txt'];

  late String _kind = widget.kinds.contains('أخرى') ? 'أخرى' : (widget.kinds.isEmpty ? 'أخرى' : widget.kinds.first);
  final _note = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _pick({ImageSource? source, bool file = false}) async {
    if (_busy) return;
    List<int>? bytes;
    var name = '';
    try {
      if (file) {
        final files = await FilePicker.pickFiles(type: FileType.custom, allowedExtensions: _allowed);
        if (files.isNotEmpty) {
          bytes = await files.first.readAsBytes();
          name = files.first.name;
        }
      } else {
        final shot = await ImagePicker().pickImage(source: source!, maxWidth: 2400, imageQuality: 88);
        if (shot != null) {
          name = shot.name.contains('.') ? shot.name : '${shot.name}.jpg';
          bytes = await shot.readAsBytes();
        }
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'مش قادرين نفتح الملف من الجهاز');
      return;
    }
    if (bytes == null || bytes.isEmpty || !mounted) return;
    if (bytes.length > 8 * 1024 * 1024) {
      setState(() => _error = 'حجم الملف أكبر من 8 ميجا');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await StaffScope.of(context).api.uploadAttachment(
            entity: widget.entity,
            code: widget.code,
            kind: _kind,
            name: name,
            bytes: bytes,
            note: _note.text,
          );
      if (mounted) Navigator.of(context).pop(true);
    } on AuthException catch (e) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = e.messageAr;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(DzSpace.md, DzSpace.md, DzSpace.md, MediaQuery.of(context).viewInsets.bottom + DzSpace.md),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('مرفق جديد', style: theme.textTheme.titleMedium),
          const SizedBox(height: DzSpace.md),
          DropdownButtonFormField<String>(
            initialValue: _kind,
            decoration: const InputDecoration(labelText: 'نوع المرفق', border: OutlineInputBorder()),
            items: [for (final k in (widget.kinds.isEmpty ? ['أخرى'] : widget.kinds)) DropdownMenuItem(value: k, child: Text(k))],
            onChanged: _busy ? null : (v) => setState(() => _kind = v ?? _kind),
          ),
          const SizedBox(height: DzSpace.sm),
          TextField(
            controller: _note,
            enabled: !_busy,
            maxLength: 300,
            decoration: const InputDecoration(labelText: 'ملاحظة (اختياري)', border: OutlineInputBorder(), counterText: ''),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(bottom: DzSpace.sm),
              child: Text(_error!, style: theme.textTheme.bodySmall?.copyWith(color: DzColors.danger)),
            ),
          const SizedBox(height: DzSpace.sm),
          if (_busy)
            const Padding(padding: EdgeInsets.all(DzSpace.sm), child: LinearProgressIndicator())
          else
            Row(children: [
              Expanded(
                child: FilledButton.icon(
                  onPressed: () => _pick(source: ImageSource.camera),
                  icon: const Icon(Icons.photo_camera_outlined, size: 18),
                  label: const Text('كاميرا'),
                ),
              ),
              const SizedBox(width: DzSpace.sm),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => _pick(source: ImageSource.gallery),
                  icon: const Icon(Icons.photo_library_outlined, size: 18),
                  label: const Text('صور'),
                ),
              ),
              const SizedBox(width: DzSpace.sm),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => _pick(file: true),
                  icon: const Icon(Icons.attach_file, size: 18),
                  label: const Text('ملف'),
                ),
              ),
            ]),
          const SizedBox(height: DzSpace.sm),
          Text('المسموح: PDF، صور، Word، Excel، نص. أقصى حجم 8 ميجا.', style: theme.textTheme.bodySmall),
        ]),
      ),
    );
  }
}
