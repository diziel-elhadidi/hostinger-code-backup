/// What the server said about an upload.
enum UploadOutcome {
  /// Points accepted (a trip is running).
  accepted,

  /// The server said, explicitly, that the trip finished (delivered or cancelled).
  tripCompleted,

  /// The server said, explicitly, that the driver has no running trip right now.
  noTrip,
}

/// Maps the server's reply to `driver/points`. Only an explicit `ended: true` is anything but
/// [UploadOutcome.accepted]. A missing reason (older server) counts as finished, the safe side for privacy.
UploadOutcome uploadOutcomeFrom(Map reply) {
  if (reply['ended'] != true) return UploadOutcome.accepted;
  return reply['reason'] == 'no_trip' ? UploadOutcome.noTrip : UploadOutcome.tripCompleted;
}

/// Buffers location points and uploads them in batches.
///
/// [send] returns [UploadOutcome.tripCompleted] or [UploadOutcome.noTrip] only for the
/// server's explicit `ended` answer. Any error (no signal, timeout, 5xx) must be thrown,
/// never mapped to an outcome: a failed upload keeps the newest points and changes nothing.
/// [onCompleted] and [onNoTrip] run only after that explicit answer.
class PointsUploader<T> {
  PointsUploader({required this.send, required this.onCompleted, required this.onNoTrip, this.maxKept = 40});

  final Future<UploadOutcome> Function(List<T> batch) send;
  final Future<void> Function() onCompleted;
  final Future<void> Function() onNoTrip;

  /// How many of the newest points survive a failed upload.
  final int maxKept;

  final _buffer = <T>[];
  bool _busy = false;

  int get pending => _buffer.length;

  void add(T point) => _buffer.add(point);

  /// Drops buffered points (used while waiting for a trip: nothing stale gets uploaded later).
  void clear() => _buffer.clear();

  /// Uploads what is buffered. Returns normally in every case.
  Future<void> flush() async {
    if (_busy || _buffer.isEmpty) return;
    _busy = true;
    final batch = List<T>.of(_buffer);
    _buffer.clear();
    var outcome = UploadOutcome.accepted;
    try {
      outcome = await send(batch);
    } catch (_) {
      // No signal, timeout or server error: keep the newest points, try next round.
      _buffer.insertAll(0, batch.skip(batch.length > maxKept ? batch.length - maxKept : 0));
    } finally {
      _busy = false;
    }
    switch (outcome) {
      case UploadOutcome.accepted:
        break;
      case UploadOutcome.tripCompleted:
        await onCompleted();
      case UploadOutcome.noTrip:
        await onNoTrip();
    }
  }
}
