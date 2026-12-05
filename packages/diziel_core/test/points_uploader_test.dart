import 'dart:async';

import 'package:diziel_core/src/tracking/points_uploader.dart';
import 'package:flutter_test/flutter_test.dart';

/// Server stand-in. [state]: running trip, finished trip, or no trip yet.
enum _Trip { running, finished, none }

class _FakeServer {
  _Trip state = _Trip.running;
  Object? failWith;
  final received = <int>[];

  Future<UploadOutcome> send(List<int> batch) async {
    if (failWith != null) throw failWith!;
    switch (state) {
      case _Trip.running:
        received.addAll(batch);
        return UploadOutcome.accepted;
      case _Trip.finished:
        return uploadOutcomeFrom({'ok': true, 'ended': true, 'reason': 'completed', 'saved': 0});
      case _Trip.none:
        return uploadOutcomeFrom({'ok': true, 'ended': true, 'reason': 'no_trip', 'saved': 0});
    }
  }
}

void main() {
  late _FakeServer server;
  late int completed;
  late int noTrip;
  late PointsUploader<int> up;

  setUp(() {
    server = _FakeServer();
    completed = 0;
    noTrip = 0;
    up = PointsUploader<int>(send: server.send, onCompleted: () async => completed++, onNoTrip: () async => noTrip++);
  });

  test('reply mapping: only an explicit ended is not accepted', () {
    expect(uploadOutcomeFrom({'ok': true, 'saved': 3}), UploadOutcome.accepted);
    expect(uploadOutcomeFrom({'ended': false}), UploadOutcome.accepted);
    expect(uploadOutcomeFrom({'ended': 'true'}), UploadOutcome.accepted);
    expect(uploadOutcomeFrom({'ended': true, 'reason': 'completed'}), UploadOutcome.tripCompleted);
    expect(uploadOutcomeFrom({'ended': true, 'reason': 'no_trip'}), UploadOutcome.noTrip);
    expect(uploadOutcomeFrom({'ended': true}), UploadOutcome.tripCompleted); // older server
  });

  test('running trip: points keep flowing, nothing stops', () async {
    for (var round = 0; round < 3; round++) {
      up.add(round * 2);
      up.add(round * 2 + 1);
      await up.flush();
    }
    expect(server.received, [0, 1, 2, 3, 4, 5]);
    expect([completed, noTrip], [0, 0]);
  });

  test('finished trip: completed fires once, buffer is empty', () async {
    up.add(1);
    await up.flush();
    server.state = _Trip.finished;
    up.add(2);
    await up.flush();
    expect(completed, 1);
    expect(noTrip, 0);
    expect(up.pending, 0);
  });

  test('no trip yet: noTrip fires, completed does not, points are dropped, then a trip starts and upload resumes', () async {
    server.state = _Trip.none;
    up.add(1);
    await up.flush();
    expect(noTrip, 1);
    expect(completed, 0);
    expect(up.pending, 0);
    up.clear();
    server.state = _Trip.running; // a trip started
    up.add(7);
    await up.flush();
    expect(server.received, [7]);
    expect(completed, 0);
  });

  test('errors (exception, timeout, 503) change nothing and keep the newest 40 points', () async {
    for (final err in <Object>[Exception('offline'), TimeoutException('slow'), StateError('HTTP 503')]) {
      server.failWith = err;
      for (var i = 0; i < 100; i++) {
        up.add(i);
      }
      await up.flush();
      expect([completed, noTrip], [0, 0]);
      expect(up.pending, 40);
      server.failWith = null;
      await up.flush();
      expect(up.pending, 0);
      expect(server.received.last, 99);
      server.received.clear();
    }
    expect([completed, noTrip], [0, 0]);
  });

  test('a flush during a running flush is skipped', () async {
    final gate = Completer<UploadOutcome>();
    var calls = 0;
    final slow = PointsUploader<int>(send: (b) { calls++; return gate.future; }, onCompleted: () async {}, onNoTrip: () async {});
    slow.add(1);
    final first = slow.flush();
    slow.add(2);
    await slow.flush();
    expect(calls, 1);
    gate.complete(UploadOutcome.accepted);
    await first;
  });
}
