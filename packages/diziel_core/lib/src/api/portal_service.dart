import 'dart:convert';

import '../driver/driver_service.dart' show PlaceGeo;
import 'api_client.dart';

// What a client or supplier sees on diziel.app (`/api/portal/*`), the
// applicant's onboarding (`/api/me/*`) and the notification feed
// (`/api/notify`). The server decides what each account may see; the app
// only shows what comes back.

double? _d(Object? v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}');
int _i(Object? v, [int or = 0]) => v is num ? v.toInt() : int.tryParse('${v ?? ''}') ?? or;
String _s(Object? v) => v == null ? '' : '$v';
List<Map> _list(Object? v) => [for (final x in (v as List?) ?? const []) if (x is Map) x];

class MarketOffer {
  MarketOffer(Map j)
      : id = _s(j['id']),
        price = _d(j['price']) ?? 0,
        count = _i(j['count'], 1),
        total = _d(j['total']),
        availableDate = j['available_date'] as String?,
        trips = _i(j['trips']),
        onTime = _d(j['on_time']),
        accepted = j['accepted'] == true,
        firm = j['firm'] == true,
        canChoose = j['can_choose'] == true;

  final String id;
  final double price;
  final int count;
  final double? total;
  final String? availableDate;
  final int trips;

  /// Share of trips delivered on time (0..1), when the server knows it.
  final double? onTime;
  final bool accepted;
  final bool firm;
  final bool canChoose;
}

class ClientRequest {
  ClientRequest(Map j)
      : code = _s(j['code']),
        fromPlace = _s(j['from_place']),
        toPlace = _s(j['to_place']),
        cargo = _s(j['cargo']),
        tons = _d(j['tons']),
        trucks = _i(j['trucks_needed'], 1),
        state = _s(j['state']),
        note = _s(j['note']),
        price = _d(j['price']),
        offers = [for (final o in _list((j['market'] as Map?)?['offers'])) MarketOffer(o)],
        left = _i((j['market'] as Map?)?['left']),
        waiting = _i((j['market'] as Map?)?['waiting']),
        withdrawn = _list((j['market'] as Map?)?['withdrawn']).isNotEmpty;

  final String code;
  final String fromPlace;
  final String toPlace;
  final String cargo;
  final double? tons;
  final int trucks;
  final String state;
  final String note;
  final double? price;
  final List<MarketOffer> offers;

  /// Trucks still to choose.
  final int left;

  /// Suppliers who haven't answered yet.
  final int waiting;

  /// A chosen supplier pulled out; the client should pick again.
  final bool withdrawn;

  String get routeAr => '$fromPlace ← $toPlace';
  bool get needsChoice => left > 0 && offers.any((o) => o.canChoose);
}

class Shipment {
  Shipment(Map j)
      : code = _s(j['code']),
        fromPlace = _s(j['from_place']),
        toPlace = _s(j['to_place']),
        cargo = _s(j['cargo']),
        tons = _d(j['tons']),
        plate = _s(j['plate']),
        status = _s(j['status']),
        stage = _i(j['stage'], -1),
        driverName = _s(j['driver_name']),
        driverPhone = _s(j['driver_phone']),
        truckType = _s(j['truck_type']),
        trailer = _s(j['trailer']),
        clientOk = j['client_ok'] as String?,
        clientOkNote = _s(j['client_ok_note']),
        canDecide = j['can_decide'] == true,
        price = _d(j['price']),
        remaining = _d(j['remaining']);

  final String code;
  final String fromPlace;
  final String toPlace;
  final String cargo;
  final double? tons;
  final String plate;
  final String status;
  final int stage;
  final String driverName;
  final String driverPhone;
  final String truckType;
  final String trailer;

  /// null when the trip doesn't need the client's approval of the truck.
  final String? clientOk;
  final String clientOkNote;
  final bool canDecide;
  final double? price;
  final double? remaining;

  String get routeAr => '$fromPlace ← $toPlace';
}

class SupplierQuote {
  SupplierQuote(Map j)
      : code = _s(j['code']),
        state = _s(j['state']),
        open = j['open'] == true,
        late = j['late'] == true,
        deadline = j['deadline'] as String?,
        fromPlace = _s(j['from_place']),
        toPlace = _s(j['to_place']),
        cargo = _s(j['cargo']),
        tons = _d(j['tons']),
        trucksNeeded = _i(j['trucks_needed'], 1),
        noteOut = _s(j['note_out']),
        target = _d(j['target']),
        price = _d(j['price']),
        basis = j['basis'] as String?,
        trucks = _i(j['trucks'], 0),
        availableDate = j['available_date'] as String?,
        canWithdraw = j['can_withdraw'] == true,
        cancelUntil = j['cancel_until'] as String?,
        detTerms = _s((j['det'] as Map?)?['terms']),
        partyName = _s(j['party_name']),
        onBehalf = j['on_behalf'] == true;

  /// Agent only: whose trucks this request is on, and whether the agent prices it on the owner's behalf.
  final String partyName;
  final bool onBehalf;

  final String code;
  final String state;
  final bool open;
  final bool late;
  final String? deadline;
  final String fromPlace;
  final String toPlace;
  final String cargo;
  final double? tons;
  final int trucksNeeded;
  final String noteOut;

  /// Price Diziel offers the supplier per truck, when there is one.
  final double? target;
  final double? price;
  final String? basis;
  final int trucks;
  final String? availableDate;
  final bool canWithdraw;
  final String? cancelUntil;
  final String detTerms;

  String get routeAr => '$fromPlace ← $toPlace';
}

class FleetTruck {
  FleetTruck(Map j)
      : code = _s(j['code']),
        headPlate = _s(j['head_plate']),
        trailerPlate = _s(j['trailer_plate']),
        type = _s(j['type']),
        status = _s(j['status']),
        licenseStatus = _s(j['license_status']),
        daysLeft = j['days_left'] == null ? null : _i(j['days_left']),
        approval = _s(j['approval']),
        approvalNote = _s(j['approval_note']);

  final String code;
  final String headPlate;
  final String trailerPlate;
  final String type;
  final String status;
  final String licenseStatus;
  final int? daysLeft;
  final String approval;
  final String approvalNote;
}

class FleetDriver {
  FleetDriver(Map j)
      : code = _s(j['code']),
        name = _s(j['name']),
        phone = _s(j['phone']),
        status = _s(j['status']),
        licenseStatus = _s(j['license_status']),
        licenseExp = j['license_exp'] as String?,
        approval = _s(j['approval']),
        approvalNote = _s(j['approval_note']);

  final String code;
  final String name;
  final String phone;
  final String status;
  final String licenseStatus;
  final String? licenseExp;
  final String approval;
  final String approvalNote;
}

class PortalHome {
  PortalHome(Map j)
      : kind = _s(j['kind']),
        perms = {for (final e in ((j['perms'] as Map?) ?? const {}).entries) '${e.key}': e.value == true},
        whatsapp = _s((j['company'] as Map?)?['whatsapp']),
        requests = [for (final r in _list(j['requests'])) ClientRequest(r)],
        shipments = [for (final s in _list(j['shipments'])) Shipment(s)],
        quotes = [for (final q in _list(j['quotes'])) SupplierQuote(q)],
        trucks = [for (final t in _list(j['trucks'])) FleetTruck(t)],
        drivers = [for (final d in _list(j['drivers'])) FleetDriver(d)],
        truckTypes = [for (final t in (((j['lists'] as Map?)?['truck_types'] as List?) ?? const [])) '$t'],
        canCancel = {for (final c in ((j['can_cancel'] as List?) ?? const [])) '$c'},
        reports = [for (final r in _list(j['reports'])) ClientReport(r)],
        paymentsSent = [for (final p in _list(j['payments_sent'])) SentPayment(p)];

  final String kind;
  final Map<String, bool> perms;
  final String whatsapp;
  final List<ClientRequest> requests;
  final List<Shipment> shipments;
  final List<SupplierQuote> quotes;
  final List<FleetTruck> trucks;
  final List<FleetDriver> drivers;
  final List<String> truckTypes;

  /// Requests the client can still cancel for free (no trip opened yet).
  final Set<String> canCancel;
  final List<ClientReport> reports;
  final List<SentPayment> paymentsSent;

  bool can(String perm) => perms[perm] == true;
  List<ClientRequest> get needChoice => [for (final r in requests) if (r.needsChoice) r];
  List<Shipment> get needTruckOk => [for (final s in shipments) if (s.canDecide) s];
  List<SupplierQuote> get openQuotes => [for (final q in quotes) if (q.open) q];
}

class ClientReport {
  ClientReport(Map j)
      : code = _s(j['code']),
        date = _s(j['date']),
        type = _s(j['type']),
        status = _s(j['status']),
        shipment = j['shipment'] as String?,
        details = _s(j['details']),
        resolution = _s(j['resolution']);

  final String code;
  final String date;
  final String type;
  final String status;
  final String? shipment;
  final String details;
  final String resolution;
}

class SentPayment {
  SentPayment(Map j)
      : id = _i(j['id']),
        note = _s(j['note']),
        at = DateTime.tryParse(_s(j['at']));

  final int id;
  final String note;
  final DateTime? at;
}

/// Problem types the team files reports under (server list "incident_types").
const reportTypes = ['تأخير', 'تلف بضاعة', 'حادث', 'نزاع مالي', 'شكوى عميل', 'أخرى'];
const paymentMethods = ['تحويل بنكي', 'إنستاباي', 'محفظة إلكترونية', 'نقدي', 'شيك'];

class SharedDoc {
  SharedDoc(Map j)
      : id = _i(j['id']),
        group = _s(j['group']),
        kind = _s(j['kind']),
        name = _s(j['name']),
        note = _s(j['note']),
        at = DateTime.tryParse(_s(j['at'])),
        size = j['size'] == null ? null : _i(j['size']);

  final int id;

  /// "مستنداتي"، "رحلة OP-...", "العربية ...", "السواق ...".
  final String group;
  final String kind;
  final String name;
  final String note;
  final DateTime? at;
  final int? size;

  bool get isImage => RegExp(r'\.(jpe?g|png|webp|gif)$', caseSensitive: false).hasMatch(name);
}

/// What the driver can add to a trip.
const tripDocKinds = ['مصروفات طريق', 'صورة', 'بوليصة شحن'];

class OnboardingDoc {
  OnboardingDoc(Map j)
      : id = _i(j['id']),
        title = _s(j['title']),
        status = _s(j['status']),
        note = _s(j['note']),
        hasFile = j['has_file'] == true;

  final int id;
  final String title;
  final String status;

  /// Why the doc was rejected, when it was.
  final String note;
  final bool hasFile;
}

class Onboarding {
  Onboarding(Map j)
      : status = _s((j['signup'] as Map?)?['status']),
        reason = _s((j['signup'] as Map?)?['reason']),
        kindName = _s((j['signup'] as Map?)?['kind_name']),
        whatsapp = _s(j['whatsapp']),
        docs = [for (final d in _list(j['docs'])) OnboardingDoc(d)];

  final String status;
  final String reason;
  final String kindName;
  final String whatsapp;
  final List<OnboardingDoc> docs;
}

class ServerNotice {
  ServerNotice(Map j)
      : id = _i(j['id']),
        title = _s(j['title']),
        body = _s(j['body']),
        at = DateTime.tryParse(_s(j['at'])) ?? DateTime.now(),
        read = j['read_at'] != null;

  final int id;
  final String title;
  final String body;
  final DateTime at;
  final bool read;
}

/// A legal text (terms, privacy, driver consent) as the server serves it.
class LegalDoc {
  LegalDoc(Map j)
      : id = _i(j['id']),
        kind = _s(j['kind']),
        title = _s(j['title']),
        version = _i(j['version']),
        body = _s(j['body']);

  final int id;
  final String kind;
  final String title;
  final int version;

  /// Empty in the pending list; fetch the full text with `legalDoc`.
  final String body;
}

/// One trip as the client follows it: status, truck, driver, route on the map, stages with times, and the price breakdown
/// when the account may see money. It never carries a supplier-side number.
class ShipmentDetail {
  ShipmentDetail(Map j)
      : code = _s(j['code']),
        startDate = _s(j['start_date']),
        fromPlace = _s(j['from_place']),
        toPlace = _s(j['to_place']),
        fromGeo = PlaceGeo.tryParse(j['from_geo']),
        toGeo = PlaceGeo.tryParse(j['to_geo']),
        cargo = _s(j['cargo']),
        tons = j['tons'] is num ? (j['tons'] as num).toDouble() : null,
        plate = _s(j['plate']),
        status = _s(j['status']),
        stage = _i(j['stage'], -1),
        cancelled = j['cancelled'] == true,
        deliveryDate = j['delivery_date'] as String?,
        driverName = _s(j['driver_name']),
        driverPhone = _s(j['driver_phone']),
        truckType = _s(j['truck_type']),
        truckBrand = _s(j['truck_brand']),
        trailer = _s(j['trailer']),
        hasProof = j['pod'] == true,
        clientOk = j['client_ok'] as String?,
        liveLat = j['live'] is Map ? ((j['live'] as Map)['lat'] as num?)?.toDouble() : null,
        liveLng = j['live'] is Map ? ((j['live'] as Map)['lng'] as num?)?.toDouble() : null,
        liveAgeMin = j['live'] is Map ? ((j['live'] as Map)['age_min'] as num?)?.toInt() : null,
        path = [
          for (final p in (j['path'] as List? ?? const []))
            if (p is List && p.length >= 2 && p[0] is num && p[1] is num) ((p[0] as num).toDouble(), (p[1] as num).toDouble()),
        ],
        timeline = [for (final t in _list(j['timeline'])) (_s(t['status']), _s(t['at']))],
        stages = [for (final s in (j['stages'] as List? ?? const [])) '$s'],
        breakdown = [for (final b in _list(j['breakdown'])) (_s(b['l']), b['v'] is num ? (b['v'] as num).toDouble() : null, _s(b['k']))],
        price = j['price'] is num ? (j['price'] as num).toDouble() : null,
        remaining = j['remaining'] is num ? (j['remaining'] as num).toDouble() : null;

  final String code;
  final String startDate;
  final String fromPlace;
  final String toPlace;
  final PlaceGeo? fromGeo;
  final PlaceGeo? toGeo;
  final String cargo;
  final double? tons;
  final String plate;
  final String status;

  /// Index in [stages], -1 when the status is something else.
  final int stage;
  final bool cancelled;
  final String? deliveryDate;
  final String driverName;
  final String driverPhone;
  final String truckType;
  final String truckBrand;
  final String trailer;

  /// A signed delivery receipt was uploaded.
  final bool hasProof;
  final String? clientOk;
  final double? liveLat;
  final double? liveLng;
  final int? liveAgeMin;
  final List<(double, double)> path;
  final List<(String, String)> timeline;
  final List<String> stages;

  /// (label, value, kind): kind `sum` marks a total row. Empty when the account may not see money.
  final List<(String, double?, String)> breakdown;
  final double? price;
  final double? remaining;
  String get routeAr => '$fromPlace ← $toPlace';
}

/// A public status-only link for a trip (no login needed to open it).
class ShareLink {
  const ShareLink(this.url);

  final String url;
}

/// The account statement of the party: totals and the lines that move the balance.
class PortalStatement {
  PortalStatement(Map j)
      : direction = _s(j['direction']),
        currency = _s(j['currency']),
        invoiced = _d((j['totals'] as Map?)?['invoiced']) ?? 0,
        paid = _d((j['totals'] as Map?)?['paid']) ?? 0,
        balance = _d((j['totals'] as Map?)?['balance']) ?? 0,
        overdue = _d((j['totals'] as Map?)?['overdue']) ?? 0,
        lines = [for (final l in _list(j['lines'])) StatementLine(l)];

  final String direction;
  final String currency;
  final double invoiced;
  final double paid;
  final double balance;
  final double overdue;
  final List<StatementLine> lines;
}

class StatementLine {
  StatementLine(Map j)
      : date = _s(j['date']),
        type = _s(j['type']),
        operation = _s(j['operation']),
        from = _s(j['from_place']),
        to = _s(j['to_place']),
        invoice = _d(j['invoice']),
        payment = _d(j['payment']),
        pending = j['pending'] == true;

  final String date;
  final String type;
  final String operation;
  final String from;
  final String to;
  final double? invoice;
  final double? payment;
  final bool pending;
}

/// An employee of a client or owner, as the server keeps them. The permissions are the server's own keys.
class TeamAccount {
  TeamAccount(Map j)
      : id = _i(j['id']),
        username = _s(j['username']),
        name = _s(j['name']),
        active = j['active'] == true,
        pending = j['pending'] == true,
        rejected = j['rejected'] == true,
        mustChange = j['must_change'] == true,
        lastLogin = j['last_login'] as String?,
        perms = {for (final e in ((j['perms'] as Map?) ?? const {}).entries) '${e.key}': e.value == true};

  final int id;
  final String username;
  final String name;
  final bool active;

  /// Waiting for the company's approval before the account can sign in.
  final bool pending;
  final bool rejected;
  final bool mustChange;
  final String? lastLogin;
  final Map<String, bool> perms;

  String get statusAr => rejected ? 'الشركة رفضت الحساب' : pending ? 'مستني موافقة الشركة' : active ? 'شغّال' : 'موقوف';
}

class PortalTeam {
  PortalTeam(Map j)
      : members = [for (final m in _list(j['members'])) TeamAccount(m)],
        labels = {for (final e in ((j['labels'] as Map?) ?? const {}).entries) '${e.key}': '${e.value}'},
        max = _i(j['max'], 15);

  final List<TeamAccount> members;

  /// Permission key to its Arabic label. Only the permissions the owner of the account himself has.
  final Map<String, String> labels;
  final int max;
}

/// The login the server created for a new employee. The password is shown once.
class TeamCreated {
  const TeamCreated({required this.username, required this.password, required this.pending});

  final String username;
  final String password;
  final bool pending;
}

/// Answering a price request. The owner does it on `portal/quotes/*`, an agent on `agent/quotes/*`.
abstract class QuoteReplier {
  Future<void> replyQuote(String code, {bool acceptTarget = false, bool decline = false, double? price, String basis = 'للنقلة', int trucks = 1, String? availableDate, String note = ''});
  Future<void> withdrawQuote(String code, String note);
}


/// تذكرة تحصيل واحدة (`GET portal/collections`).
class PortalCollection {
  PortalCollection(Map j)
      : bolNo = _s(j['bol_no']),
        opCode = _s(j['op_code']),
        orderCode = _s(j['order_code']),
        amount = _d(j['amount']) ?? 0,
        total = _d(j['total']) ?? 0,
        paid = _d(j['paid']) ?? 0,
        dueDate = _s(j['due_date']),
        dueSource = _s(j['due_source']).isEmpty ? 'none' : _s(j['due_source']),
        deliveredOn = _s(j['delivered_on']),
        kind = _s(j['kind']),
        late = j['late'] == true;

  final String bolNo;
  final String opCode;
  final String orderCode;
  final double amount;
  final double total;
  final double paid;
  final String dueDate;
  final String dueSource;
  final String deliveredOn;
  final String kind;
  final bool late;

  double get due => amount - paid;
  String get dueLabel => switch (dueSource) {
        'manual' => dueDate.isEmpty ? 'الميعاد مش محدد' : 'ميعاد السداد $dueDate',
        'auto' || 'delivered' => dueDate.isEmpty ? 'الميعاد بيتحسب' : 'مستحق $dueDate',
        _ => 'الميعاد مش محدد',
      };
}

class PortalCollections {
  PortalCollections(Map j)
      : rows = [for (final r in _list(j['rows'])) PortalCollection(r)],
        total = _d(j['total']) ?? 0,
        today = _s(j['today']),
        kind = _s(j['kind']);

  final List<PortalCollection> rows;
  final double total;
  final String today;
  final String kind;
}

/// قناة سداد واحدة كما يرجّعها السيرفر (`GET portal/transfer/info`).
/// البيانات دي هي اللي بتتعرض للعميل، فمفيش أي قيمة مزروعة في التطبيق.
class TransferChannel {
  TransferChannel(Map j)
      : channel = _s(j['channel']),
        holder = _s(j['holder']),
        bank = _s(j['bank']),
        accountNo = _s(j['account_no']),
        iban = _s(j['iban']),
        address = _s(j['address']),
        note = _s(j['note']);

  final String channel;
  final String holder;
  final String bank;
  final String accountNo;
  final String iban;
  final String address;
  final String note;

  /// أسماء القنوات بتيجي من السيرفر عربية (`تحويل بنكي` · `إنستاباي` ·
  /// `فودافون كاش`)، فبنعرضها زي ما هي. المفاتيح الإنجليزية متغطية كمان.
  String get label => switch (channel) {
        'bank' || 'bank_transfer' => 'تحويل بنكي',
        'instapay' => 'إنستاباي',
        'vodafone' || 'vodafone_cash' => 'فودافون كاش',
        'easycash' || 'easy_cash' => 'إيزي كاش',
        _ => channel.isEmpty ? 'قناة سداد' : channel,
      };

  bool get hasDetails => accountNo.isNotEmpty || iban.isNotEmpty || holder.isNotEmpty || bank.isNotEmpty;
}

class TransferInfo {
  TransferInfo(Map j)
      : enabled = j['enabled'] != false,
        noNumber = j['no_number'] == true,
        cur = _s(j['cur']).isEmpty ? 'EGP' : _s(j['cur']),
        ref = _s(j['ref']),
        channel = _s(j['channel']),
        status = _s((j['state'] is Map) ? (j['state'] as Map)['status'] : ''),
        cst = _s(j['cst']),
        due = _d(j['due']) ?? 0,
        operation = _s(j['operation']),
        payNumber = _s(j['pay_number']),
        accounts = [for (final a in _list(j['accounts'])) TransferChannel(a)];

  final bool enabled;
  final bool noNumber;
  final String cur;
  final String ref;
  final String channel;
  final String status;
  final String cst;
  final double due;
  final String operation;
  final String payNumber;
  final List<TransferChannel> accounts;

  bool get hasDue => due > 0;
}

/// رد `POST portal/transfer`. **`match` معناه «المبلغ اللي كتبه العميل يساوي
/// المستحق» — مش «الحسابات أكدت».** الحالة من `status` بس.
class TransferReceipt {
  TransferReceipt(Map j)
      : id = _i(j['id']),
        status = _s(j['status']),
        transferRef = _s(j['transfer_ref']),
        match = j['match'] == true,
        due = _d(j['due']) ?? 0,
        payNumber = _s(j['pay_number']);

  final int id;
  final String status;
  final String transferRef;
  final bool match;
  final double due;
  final String payNumber;

  /// `status` بيرجع من السيرفر عربي: `مستني تأكيد التحويل` · `مدفوع` · `مرفوض`.
  bool get confirmed => status.trim() == 'مدفوع' || status.trim() == 'تم التأكيد';
  bool get rejected => status.trim() == 'مرفوض';

  String get labelAr {
    if (confirmed) return 'تم تأكيد التحويل';
    if (rejected) return 'مرفوض — كلّم الحسابات';
    return 'بانتظار تأكيد الحسابات';
  }

  /// معلومة مساعدة، مش حالة.
  bool get amountMatches => match;
}

abstract class PortalService implements QuoteReplier {
  Future<PortalTeam> team();
  Future<TeamCreated> addTeamMember(String name, Map<String, bool> perms);

  /// Changes a member. Returns the new temporary password when [reset] is true.
  Future<String?> updateTeamMember(int id, {String? name, Map<String, bool>? perms, bool? active, bool reset = false});
  Future<ShipmentDetail> shipment(String code);

  /// Creates a public status-only link for the trip.
  Future<ShareLink> shareLink(String code);
  Future<void> stopSharing(String code);
  Future<PortalStatement> statement();

  /// تذاكر التحصيلات: المبالغ المستحقة ومواعيدها.
  Future<PortalCollections> collections();

  /// بيانات السداد لعملية (`GET portal/transfer/info`). من غير `channel`
  /// السيرفر بيرجّع كل القنوات المفعّلة.
  Future<TransferInfo> transferInfo(String operation, {String? channel});

  /// إرسال إيصال تحويل (صورة base64 + رقم العملية). بيرجّع حالة السيرفر.
  Future<TransferReceipt> sendTransfer({
    required String operation,
    required String channel,
    required double amount,
    required String refNo,
    required String fileName,
    required List<int> bytes,
    String note = '',
  });
  /// The published text for a kind (`terms`, `privacy`...). Public, no sign-in needed. Null when nothing is published yet.
  Future<LegalDoc?> legalDoc(String kind, {String audience = 'all'});

  /// Texts this account must accept before going on. Empty when none.
  Future<List<LegalDoc>> legalPending();
  Future<void> legalAcceptAll();
  Future<PortalHome> home();
  Future<void> decideOffer(String request, String offerId, {required bool accept, double? price, String note = ''});
  Future<void> decideTruck(String shipment, {required bool ok, String note = ''});

  /// Supplier answers a price request: accept the offered price, send a
  /// price, or decline.
  Future<void> replyQuote(String code, {bool acceptTarget = false, bool decline = false, double? price, String basis = 'للنقلة', int trucks = 1, String? availableDate, String note = ''});
  Future<void> withdrawQuote(String code, String note);
  Future<String> addTruck({required String headPlate, required String type, String trailerPlate = '', double? tons, String? headExp, String? trailerExp});
  Future<String> addDriver({required String name, required String nationalId, required String phone, String licenseNo = '', String? licenseExp});

  Future<void> cancelRequest(String code, String reason);
  Future<String> report({required String type, required String details, String? shipment});
  Future<void> sendPayment({required double amount, required String method, String? ref, String note = '', required String fileName, required List<int> bytes});

  /// [driver] picks the driver's list (/api/driver/docs) instead of the party's.
  Future<List<SharedDoc>> docs({bool driver = false});
  Future<List<int>> docBytes(int id, {bool driver = false});
  /// بيرجّع بصمة sha256 اللي السيرفر حسبها للملف اللي وصل، أو null لو مش بيرجّعها.
  Future<String?> uploadTripDoc({required String trip, required String kind, double? amount, String note = '', required String fileName, required List<int> bytes});

  Future<Onboarding> onboarding();
  Future<String?> uploadDoc(int docId, String fileName, List<int> bytes);

  Future<List<ServerNotice>> notices();
  Future<void> markNoticesRead();
}

class HttpPortalService implements PortalService {
  HttpPortalService(this.api);

  final ApiClient api;

  @override
  Future<PortalCollections> collections() async => PortalCollections(await api.get('portal/collections') as Map);

  @override
  Future<TransferInfo> transferInfo(String operation, {String? channel}) async {
    final q = StringBuffer('portal/transfer/info?operation=${Uri.encodeQueryComponent(operation)}');
    if (channel != null && channel.isNotEmpty) q.write('&channel=${Uri.encodeQueryComponent(channel)}');
    return TransferInfo(await api.get(q.toString()) as Map);
  }

  @override
  Future<TransferReceipt> sendTransfer({
    required String operation,
    required String channel,
    required double amount,
    required String refNo,
    required String fileName,
    required List<int> bytes,
    String note = '',
  }) async =>
      TransferReceipt(await api.post('portal/transfer', {
        'operation': operation,
        'channel': channel,
        'amount': amount,
        'ref_no': refNo,
        if (note.isNotEmpty) 'note': note,
        'file_name': fileName,
        'data': base64Encode(bytes),
      }) as Map);

  @override
  Future<PortalTeam> team() async => PortalTeam(await api.get('portal/team') as Map);

  @override
  Future<TeamCreated> addTeamMember(String name, Map<String, bool> perms) async {
    final r = await api.post('portal/team', {'name': name, 'perms': perms}) as Map;
    return TeamCreated(username: _s(r['username']), password: _s(r['password']), pending: r['pending'] == true);
  }

  @override
  Future<String?> updateTeamMember(int id, {String? name, Map<String, bool>? perms, bool? active, bool reset = false}) async {
    final r = await api.put('portal/team/$id', {if (name != null) 'name': name, if (perms != null) 'perms': perms, if (active != null) 'active': active, if (reset) 'reset': true}) as Map;
    return r['password'] as String?;
  }

  @override
  Future<ShipmentDetail> shipment(String code) async => ShipmentDetail(await api.get('portal/shipment/$code') as Map);

  @override
  Future<ShareLink> shareLink(String code) async {
    final r = await api.post('portal/shipments/$code/share') as Map;
    return ShareLink('${api.baseUrl}${_s(r['path'])}');
  }

  @override
  Future<void> stopSharing(String code) async {
    await api.post('portal/shipments/$code/share-stop');
  }

  @override
  Future<PortalStatement> statement() async => PortalStatement(await api.get('portal/statement') as Map);

  @override
  Future<LegalDoc?> legalDoc(String kind, {String audience = 'all'}) async {
    try {
      return LegalDoc(await api.get('legal/$kind?audience=$audience') as Map);
    } on ApiException {
      return null;
    }
  }

  @override
  Future<List<LegalDoc>> legalPending() async {
    final r = await api.get('legal/status') as Map;
    return [for (final d in _list(r['pending'])) LegalDoc(d)];
  }

  @override
  Future<void> legalAcceptAll() async {
    await api.post('legal/accept', {'all': true});
  }

  @override
  Future<PortalHome> home() async => PortalHome(await api.get('portal/home') as Map);

  @override
  Future<void> decideOffer(String request, String offerId, {required bool accept, double? price, String note = ''}) =>
      api.post('portal/requests/$request/offers/$offerId', {'ok': accept, if (price != null) 'price': price, if (note.isNotEmpty) 'note': note});

  @override
  Future<void> decideTruck(String shipment, {required bool ok, String note = ''}) =>
      api.post('portal/shipments/$shipment/truck', {'ok': ok, if (note.isNotEmpty) 'note': note});

  @override
  Future<void> replyQuote(String code, {bool acceptTarget = false, bool decline = false, double? price, String basis = 'للنقلة', int trucks = 1, String? availableDate, String note = ''}) =>
      api.post('portal/quotes/$code', {
        if (acceptTarget) 'accept': true,
        if (decline) 'decline': true,
        if (!acceptTarget && !decline) ...{'price': price, 'basis': basis},
        'trucks': trucks,
        if (availableDate != null) 'available_date': availableDate,
        if (note.isNotEmpty) 'note': note,
      });

  @override
  Future<void> withdrawQuote(String code, String note) => api.post('portal/quotes/$code', {'cancel': true, 'note': note});

  @override
  Future<String> addTruck({required String headPlate, required String type, String trailerPlate = '', double? tons, String? headExp, String? trailerExp}) async {
    final r = await api.post('portal/trucks', {
      'head_plate': headPlate,
      'type': type,
      if (trailerPlate.isNotEmpty) 'trailer_plate': trailerPlate,
      if (tons != null) 'tons': tons,
      if (headExp != null) 'head_exp': headExp,
      if (trailerExp != null) 'trailer_exp': trailerExp,
    }) as Map;
    return _s(r['code']);
  }

  @override
  Future<String> addDriver({required String name, required String nationalId, required String phone, String licenseNo = '', String? licenseExp}) async {
    final r = await api.post('portal/drivers', {
      'name': name,
      'national_id': nationalId,
      'phone': phone,
      if (licenseNo.isNotEmpty) 'license_no': licenseNo,
      if (licenseExp != null) 'license_exp': licenseExp,
    }) as Map;
    return _s(r['code']);
  }

  @override
  Future<void> cancelRequest(String code, String reason) => api.post('portal/requests/$code/cancel', {'reason': reason});

  @override
  Future<String> report({required String type, required String details, String? shipment}) async =>
      _s((await api.post('portal/reports', {'type': type, 'details': details, if (shipment != null) 'shipment': shipment}) as Map)['code']);

  @override
  Future<void> sendPayment({required double amount, required String method, String? ref, String note = '', required String fileName, required List<int> bytes}) =>
      api.post('portal/payments', {'amount': amount, 'method': method, if (ref != null) 'ref': ref, if (note.isNotEmpty) 'note': note, 'name': fileName, 'data': base64Encode(bytes)});

  @override
  Future<List<SharedDoc>> docs({bool driver = false}) async =>
      [for (final d in _list((await api.get(driver ? 'driver/docs' : 'portal/docs') as Map)['docs'])) SharedDoc(d)];

  @override
  Future<List<int>> docBytes(int id, {bool driver = false}) => api.getBytes('${driver ? 'driver' : 'portal'}/docs/$id/file');

  @override
  Future<String?> uploadTripDoc({required String trip, required String kind, double? amount, String note = '', required String fileName, required List<int> bytes}) async {
    final r = await api.post('driver/docs', {'code': trip, 'kind': kind, if (amount != null) 'amount': amount, if (note.isNotEmpty) 'note': note, 'name': fileName, 'data': base64Encode(bytes)});
    return r is Map ? r['sha256'] as String? : null;
  }

  @override
  Future<Onboarding> onboarding() async => Onboarding(await api.get('me/onboarding') as Map);

  @override
  Future<String?> uploadDoc(int docId, String fileName, List<int> bytes) async {
    final r = await api.post('me/docs/$docId', {'name': fileName, 'data': base64Encode(bytes)});
    return r is Map ? r['sha256'] as String? : null;
  }

  @override
  Future<List<ServerNotice>> notices() async =>
      [for (final n in _list((await api.get('notify') as Map)['items'])) ServerNotice(n)];

  @override
  Future<void> markNoticesRead() => api.post('notify/read', {'all': true});
}

/// In-memory portal for development builds without a server.
class MockPortalService implements PortalService {
  MockPortalService({this.latency = const Duration(milliseconds: 250)});

  final Duration latency;
  bool _offerTaken = false;
  bool _truckOk = false;
  bool _quoteAnswered = false;

  final _team = <Map>[
    {'id': 1, 'username': 'ahmed.k', 'name': 'أحمد كمال (مسؤول مشتريات)', 'active': true, 'pending': false, 'perms': {'request': true, 'offers': true, 'approve_truck': true, 'accounts': false, 'map': true}},
    {'id': 2, 'username': 'sara.m', 'name': 'سارة محمود (حسابات)', 'active': true, 'pending': false, 'perms': {'accounts': true, 'map': false}},
    {'id': 3, 'username': 'khaled.h', 'name': 'خالد حسين', 'active': false, 'pending': true, 'perms': {'request': true}},
    {'id': 4, 'username': 'mona.a', 'name': 'منى عادل', 'active': false, 'pending': false, 'perms': {'request': true}},
  ];

  @override
  Future<PortalCollections> collections() async => PortalCollections(const {'rows': [], 'total': 0, 'kind': 'client'});

  /// السداد مش متاح على بيانات وهمية: رسالة واضحة بدل ما يبان شغال.
  @override
  Future<TransferInfo> transferInfo(String operation, {String? channel}) async =>
      throw const AuthException('السداد متاح على حساب حقيقي بس.');

  @override
  Future<TransferReceipt> sendTransfer({
    required String operation,
    required String channel,
    required double amount,
    required String refNo,
    required String fileName,
    required List<int> bytes,
    String note = '',
  }) async =>
      throw const AuthException('السداد متاح على حساب حقيقي بس.');

  @override
  Future<PortalTeam> team() async {
    await _wait();
    return PortalTeam({
      'members': _team,
      'labels': {
        'request': 'طلب نقل جديد',
        'approve_truck': 'الموافقة على السيارة المرشّحة أو رفضها',
        'offers': 'اختيار عرض السعر',
        'accounts': 'رؤية الحسابات والأسعار',
        'driver_phone': 'رؤية تليفون السائق أثناء الرحلة',
        'map': 'رؤية موقع الشاحنة على الخريطة',
      },
      'max': 15,
    });
  }

  @override
  Future<TeamCreated> addTeamMember(String name, Map<String, bool> perms) async {
    await _wait();
    _team.add({'id': _team.length + 1, 'username': 'new.${_team.length + 1}', 'name': name, 'active': false, 'pending': true, 'perms': perms});
    return TeamCreated(username: 'new.${_team.length}', password: 'k7mx2pq9ab', pending: true);
  }

  @override
  Future<String?> updateTeamMember(int id, {String? name, Map<String, bool>? perms, bool? active, bool reset = false}) async {
    await _wait();
    final m = _team.firstWhere((x) => x['id'] == id);
    if (perms != null) m['perms'] = perms;
    if (active != null) m['active'] = active;
    return reset ? 'r4tz8wnb3c' : null;
  }

  @override
  Future<ShipmentDetail> shipment(String code) async {
    await _wait();
    return ShipmentDetail({
      'code': code, 'from_place': 'الإسكندرية (ميناء الدخيلة)', 'to_place': 'العاشر من رمضان', 'cargo': 'سيراميك', 'tons': 18.5, 'plate': 'ط ب ر 1234', 'status': 'في الطريق', 'stage': 2,
      'driver_name': 'محمود السيد', 'truck_type': 'تريلا فرش', 'from_geo': {'name': 'ميناء الدخيلة', 'lat': 31.15, 'lng': 29.8}, 'to_geo': {'name': 'العاشر من رمضان', 'lat': 30.29, 'lng': 31.74},
      'live': {'lat': 30.9, 'lng': 30.2, 'age_min': 0}, 'path': [[31.1, 29.9], [31.0, 30.0], [30.9, 30.2]],
      'timeline': [{'status': 'جاري التنفيذ', 'at': '2026-11-20 08:00'}, {'status': 'تم التحميل', 'at': '2026-11-20 11:30'}, {'status': 'في الطريق', 'at': '2026-11-20 12:10'}],
      'stages': ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'],
    });
  }

  @override
  Future<ShareLink> shareLink(String code) async => ShareLink('http://localhost/s/mock-$code');

  @override
  Future<void> stopSharing(String code) async {}

  @override
  Future<PortalStatement> statement() async {
    await _wait();
    return PortalStatement({
      'direction': 'المستحق عليك للشركة',
      'currency': 'جنيه',
      'totals': {'invoiced': 86400, 'paid': 52000, 'balance': 34400, 'overdue': 9800},
      'lines': [
        {'type': 'نقلة', 'date': '2026-11-21', 'operation': 'OP-2026-0118', 'from_place': 'الإسكندرية', 'to_place': 'العاشر من رمضان', 'invoice': 22400},
        {'type': 'دفعة', 'date': '2026-11-19', 'operation': '', 'payment': 20000},
        {'type': 'نقلة', 'date': '2026-11-14', 'operation': 'OP-2026-0112', 'from_place': 'العين السخنة', 'to_place': 'أسيوط', 'invoice': 28600},
        {'type': 'نقلة', 'date': '2026-11-09', 'operation': 'OP-2026-0104', 'from_place': 'القاهرة', 'to_place': 'المنيا', 'invoice': 9800},
        {'type': 'دفعة', 'date': '2026-11-05', 'operation': '', 'payment': 32000},
        {'type': 'نقلة', 'date': '2026-11-02', 'operation': 'OP-2026-0099', 'from_place': 'دمياط', 'to_place': 'القاهرة', 'invoice': 25600, 'pending': true},
      ],
    });
  }

  @override
  Future<LegalDoc?> legalDoc(String kind, {String audience = 'all'}) async => null;

  @override
  Future<List<LegalDoc>> legalPending() async => const [];

  @override
  Future<void> legalAcceptAll() async {}
  final _trucks = <Map>[
    {'code': 'TR-1', 'head_plate': 'ط ب ر 1234', 'trailer_plate': 'ق ن 5521', 'type': 'تريلا فرش', 'status': 'متاحة', 'license_status': 'سارية', 'days_left': 210, 'approval': 'معتمد'},
  ];
  final _drivers = <Map>[
    {'code': 'DR-1', 'name': 'محمود السيد', 'phone': '01011112222', 'status': 'نشط', 'license_status': 'سارية', 'license_exp': '2027-08-01', 'approval': 'معتمد'},
  ];
  final _docs = <Map>[
    {'id': 1, 'title': 'بطاقة الرقم القومي', 'status': 'مطلوب', 'note': '', 'has_file': false},
    {'id': 2, 'title': 'السجل التجاري', 'status': 'مرفوض', 'note': 'الصورة مش واضحة', 'has_file': true},
  ];

  Future<void> _wait() => Future<void>.delayed(latency);

  @override
  Future<PortalHome> home() async {
    await _wait();
    return PortalHome({
      'kind': 'client',
      'perms': {'request': true, 'offers': true, 'approve_truck': true, 'accounts': true, 'quote': true, 'fleet': true},
      'company': {'whatsapp': '01000192313'},
      'requests': [
        {
          'code': 'RQ-2026-0001', 'from_place': 'العاشر من رمضان', 'to_place': 'الإسكندرية', 'cargo': 'سيراميك', 'tons': 25, 'trucks_needed': 1,
          'state': _offerTaken ? 'تم الاتفاق' : 'اختار من العروض',
          'market': {
            'left': _offerTaken ? 0 : 1, 'waiting': 1,
            'offers': [
              {'id': 'Q-1', 'price': 20600, 'count': 1, 'total': 20600, 'trips': 42, 'on_time': 0.95, 'accepted': _offerTaken, 'can_choose': !_offerTaken},
              {'id': 'Q-2', 'price': 22150, 'count': 1, 'total': 22150, 'trips': 8, 'on_time': 0.8, 'accepted': false, 'can_choose': !_offerTaken},
            ],
          },
        },
      ],
      'shipments': [
        {'code': 'OP-0001', 'from_place': 'السادس من أكتوبر', 'to_place': 'أسيوط', 'cargo': 'حديد', 'tons': 30, 'plate': 'ط ب ر 1234', 'status': 'جاري التنفيذ', 'stage': 0, 'driver_name': 'محمود السيد', 'truck_type': 'تريلا فرش', 'trailer': 'ق ن 5521', 'client_ok': _truckOk ? 'موافق' : 'بانتظار موافقة العميل', 'can_decide': !_truckOk},
      ],
      'quotes': [
        {'code': 'SPQ-0001', 'state': _quoteAnswered ? 'تم إرسال عرضك' : 'مطلوب ردّك', 'open': !_quoteAnswered, 'from_place': 'السخنة', 'to_place': 'المنيا', 'cargo': 'أسمنت', 'tons': 30, 'trucks_needed': 2, 'target': 18000, 'note_out': ''},
      ],
      'trucks': _trucks,
      'can_cancel': [if (!_cancelled.contains('RQ-2026-0001') && !_offerTaken) 'RQ-2026-0001'],
      'reports': _reports,
      'payments_sent': _payments,
      'drivers': _drivers,
      'lists': {'truck_types': ['تريلا فرش', 'تريلا جوانب', 'قلاب', 'جامبو']},
    });
  }

  @override
  Future<void> decideOffer(String request, String offerId, {required bool accept, double? price, String note = ''}) async {
    await _wait();
    if (accept) _offerTaken = true;
  }

  @override
  Future<void> decideTruck(String shipment, {required bool ok, String note = ''}) async {
    await _wait();
    _truckOk = ok;
  }

  @override
  Future<void> replyQuote(String code, {bool acceptTarget = false, bool decline = false, double? price, String basis = 'للنقلة', int trucks = 1, String? availableDate, String note = ''}) async {
    await _wait();
    _quoteAnswered = true;
  }

  @override
  Future<void> withdrawQuote(String code, String note) => _wait();

  @override
  Future<String> addTruck({required String headPlate, required String type, String trailerPlate = '', double? tons, String? headExp, String? trailerExp}) async {
    await _wait();
    final code = 'TR-${_trucks.length + 1}';
    _trucks.add({'code': code, 'head_plate': headPlate, 'trailer_plate': trailerPlate, 'type': type, 'status': 'متاحة', 'license_status': 'سارية', 'approval': 'بانتظار الموافقة'});
    return code;
  }

  @override
  Future<String> addDriver({required String name, required String nationalId, required String phone, String licenseNo = '', String? licenseExp}) async {
    await _wait();
    final code = 'DR-${_drivers.length + 1}';
    _drivers.add({'code': code, 'name': name, 'phone': phone, 'status': 'نشط', 'license_status': 'سارية', 'approval': 'بانتظار الموافقة'});
    return code;
  }

  final _shared = <Map>[
    {'id': 11, 'group': 'رحلة OP-0001 • السادس من أكتوبر ← أسيوط', 'kind': 'ترخيص', 'name': 'truck-license.png', 'note': 'رخصة القاطرة'},
    {'id': 12, 'group': 'رحلة OP-0001 • السادس من أكتوبر ← أسيوط', 'kind': 'رخصة قيادة', 'name': 'driver-license.png', 'note': ''},
    {'id': 13, 'group': 'رحلة OP-0001 • السادس من أكتوبر ← أسيوط', 'kind': 'بوليصة شحن', 'name': 'waybill.pdf', 'note': ''},
    {'id': 14, 'group': 'مستنداتي', 'kind': 'بطاقة / سجل تجاري', 'name': 'cr.png', 'note': 'السجل التجاري'},
  ];

  @override
  Future<List<SharedDoc>> docs({bool driver = false}) async {
    await _wait();
    return [for (final d in _shared) SharedDoc(d)];
  }

  @override
  Future<List<int>> docBytes(int id, {bool driver = false}) async {
    await _wait();
    // 1x1 PNG
    return base64Decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==');
  }

  @override
  Future<String?> uploadTripDoc({required String trip, required String kind, double? amount, String note = '', required String fileName, required List<int> bytes}) async {
    await _wait();
    _shared.insert(0, {'id': 100 + _shared.length, 'group': 'رحلة $trip', 'kind': kind, 'name': fileName, 'note': amount != null ? 'المبلغ ${amount.round()} ج.م' : note});
    return null;
  }

  final _reports = <Map>[];
  final _payments = <Map>[];
  final _cancelled = <String>{};

  @override
  Future<void> cancelRequest(String code, String reason) async {
    await _wait();
    _cancelled.add(code);
  }

  @override
  Future<String> report({required String type, required String details, String? shipment}) async {
    await _wait();
    final code = 'IC-${_reports.length + 1}';
    _reports.insert(0, {'code': code, 'date': DateTime.now().toIso8601String().substring(0, 10), 'type': type, 'status': 'مفتوح', 'shipment': shipment, 'details': details});
    return code;
  }

  @override
  Future<void> sendPayment({required double amount, required String method, String? ref, String note = '', required String fileName, required List<int> bytes}) async {
    await _wait();
    _payments.insert(0, {'id': _payments.length + 1, 'note': 'المبلغ ${amount.round()} ج.م • $method${ref != null ? ' • $ref' : ''}', 'at': DateTime.now().toIso8601String()});
  }

  @override
  Future<Onboarding> onboarding() async {
    await _wait();
    return Onboarding({'signup': {'status': 'بانتظار المراجعة', 'kind_name': 'عميل'}, 'whatsapp': '01000192313', 'docs': _docs});
  }

  @override
  Future<String?> uploadDoc(int docId, String fileName, List<int> bytes) async {
    await _wait();
    for (final d in _docs) {
      if (d['id'] == docId) {
        d['status'] = 'مرفوع';
        d['has_file'] = true;
        d['note'] = '';
      }
    }
    return null;
  }

  @override
  Future<List<ServerNotice>> notices() async => const [];

  @override
  Future<void> markNoticesRead() async {}
}

