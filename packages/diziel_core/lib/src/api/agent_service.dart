import '../auth/auth_repository.dart';
import 'api_client.dart';
import 'portal_service.dart';

String _s(Object? v) => v == null ? '' : '$v';
double _d(Object? v) => v is num ? v.toDouble() : double.tryParse('${v ?? ''}') ?? 0;
int _i(Object? v) => v is num ? v.toInt() : int.tryParse('${v ?? ''}') ?? 0;

/// A relationship (or invitation) between an agent and a truck owner. Each side
/// only sees the other side's name.
class AgentLink {
  AgentLink(Map j)
      : id = _i(j['id']),
        status = _s(j['status']),
        statusLabel = _s(j['status_label']),
        otherName = _s(j['other_name']),
        otherCode = _s(j['other_code']),
        note = _s(j['note']),
        mine = j['mine'] == true,
        canDecide = j['can_decide'] == true,
        canEnd = j['can_end'] == true;

  final int id;
  final String status;
  final String statusLabel;
  final String otherName;

  /// The other side's code (the owner's party code, or the agent's code).
  final String otherCode;
  final String note;

  bool get active => status == 'active';

  /// This side sent the invitation.
  final bool mine;
  final bool canDecide;
  final bool canEnd;
}

/// The owner gave an agent the management of one truck. The agent must confirm.
class TruckAssignment {
  TruckAssignment(Map j)
      : id = _i(j['id']),
        truck = _s(j['truck']),
        plate = _s(j['plate']),
        type = _s(j['type']),
        status = _s(j['status']),
        statusLabel = _s(j['status_label']),
        otherName = _s(j['other_name']),
        canDecide = j['can_decide'] == true;

  final int id;
  final String truck;
  final String plate;
  final String type;
  final String status;
  final String statusLabel;
  final String otherName;
  final bool canDecide;
}

/// One truck's private account: income from Diziel trips, external trips and manual entries, expenses by category, and profit.
class CarTruckSummary {
  CarTruckSummary(Map j)
      : truck = _s(j['truck']),
        plate = _s(j['plate']),
        type = _s(j['type']),
        fromDiziel = _d((j['income'] as Map?)?['from_diziel']),
        diziTrips = _i((j['income'] as Map?)?['diziel_trips']),
        external = _d((j['income'] as Map?)?['external']),
        manual = _d((j['income'] as Map?)?['manual']),
        income = _d((j['income'] as Map?)?['total']),
        expenses = _d((j['expenses'] as Map?)?['total']),
        byCategory = {for (final e in ((j['expenses'] as Map?)?['by_category'] as Map? ?? const {}).entries) '${e.key}': _d(e.value)},
        profit = _d(j['profit']),
        profitPerTrip = j['profit_per_trip'] is num ? (j['profit_per_trip'] as num).toDouble() : null;

  final String truck;
  final String plate;
  final String type;
  final double fromDiziel;
  final int diziTrips;
  final double external;
  final double manual;
  final double income;
  final double expenses;
  final Map<String, double> byCategory;
  final double profit;
  final double? profitPerTrip;
}

/// The private car account (maintenance, running costs, profit). Diziel never sees it and it is not in Diziel's books.
class CarAccount {
  CarAccount(Map j)
      : trucks = [for (final x in (j['trucks'] as List? ?? const [])) if (x is Map) CarTruckSummary(x)],
        income = _d((j['total'] as Map?)?['income']),
        expenses = _d((j['total'] as Map?)?['expenses']),
        profit = _d((j['total'] as Map?)?['profit']),
        expenseCategories = [for (final c in ((j['categories'] as Map?)?['expense'] as List? ?? const [])) '$c'],
        incomeCategories = [for (final c in ((j['categories'] as Map?)?['income'] as List? ?? const [])) '$c'],
        note = _s(j['note']);

  final List<CarTruckSummary> trucks;
  final double income;
  final double expenses;
  final double profit;
  final List<String> expenseCategories;
  final List<String> incomeCategories;
  final String note;
}

class CarEntry {
  CarEntry(Map j)
      : id = _i(j['id']),
        truck = _s(j['truck']),
        kind = _s(j['kind']),
        category = _s(j['category']),
        amount = _d(j['amount']),
        date = _s(j['date']),
        note = _s(j['note']),
        mine = j['mine'] == true,
        canVoid = j['can_void'] == true;

  final int id;
  final String truck;

  /// `income` or `expense`.
  final String kind;
  final String category;
  final double amount;
  final String date;
  final String note;
  final bool mine;
  final bool canVoid;
  bool get isExpense => kind == 'expense';
}

/// A repair payment recorded on one of the owner's / agent's own trucks.
class RepairPayment {
  RepairPayment(Map j)
      : id = _i(j['id']),
        truck = _s(j['truck']),
        plate = _s(j['plate']),
        date = _s(j['date']),
        workshop = _s(j['workshop']),
        description = _s(j['description']),
        amount = _d(j['amount']),
        status = _s(j['status']);

  final int id;
  final String truck;
  final String plate;
  final String date;
  final String workshop;
  final String description;
  final double amount;

  /// غير مدفوع / مدفوع جزئيًا / مدفوع
  final String status;

  bool get isPaid => status == 'مدفوع';
  bool get isPartial => status == 'مدفوع جزئيًا';
}

/// What a repair payment can be.
const repairPaymentStatuses = ['غير مدفوع', 'مدفوع جزئيًا', 'مدفوع'];

/// A request to change the agent of a truck, with the reasons of each side and the decision of Diziel.
class AgentChange {
  AgentChange(Map j)
      : id = _i(j['id']),
        truck = _s(j['truck']),
        plate = _s(j['plate']),
        fromName = _s(j['from_name']),
        toName = _s(j['to_name']),
        ownerName = _s(j['owner_name']),
        status = _s(j['status']),
        statusLabel = _s(j['status_label']),
        reason = _s(j['reason']),
        agentReason = _s(j['agent_reason']),
        adminReason = _s(j['admin_reason']),
        canAgentDecide = j['can_agent_decide'] == true,
        canCancel = j['can_cancel'] == true;

  final int id;
  final String truck;
  final String plate;
  final String fromName;

  /// Empty when the owner asked to drop the agent without naming a new one.
  final String toName;
  final String ownerName;
  final String status;
  final String statusLabel;
  final String reason;
  final String agentReason;
  final String adminReason;
  final bool canAgentDecide;
  final bool canCancel;
}

/// The agent's fixed percentage on one trip, set by Diziel. The owner accepts or rejects it.
class TripMargin {
  TripMargin(Map j)
      : operation = _s(j['operation']),
        route = _s(j['route']),
        date = _s(j['date']),
        plate = _s(j['plate']),
        price = j['price'] is num ? (j['price'] as num).toDouble() : null,
        pct = _d(j['pct']),
        agentAmount = j['agent_amount'] is num ? (j['agent_amount'] as num).toDouble() : null,
        ownerNet = j['owner_net'] is num ? (j['owner_net'] as num).toDouble() : null,
        status = _s(j['status']),
        statusLabel = _s(j['status_label']),
        reason = _s(j['reason']),
        agentName = _s(j['agent_name']),
        ownerName = _s(j['owner_name']),
        canDecide = j['can_decide'] == true;

  final String operation;
  final String route;
  final String date;
  final String plate;

  /// The trip price in EGP, when the trip has one in EGP.
  final double? price;
  final double pct;
  final double? agentAmount;
  final double? ownerNet;
  final String status;
  final String statusLabel;
  final String reason;
  final String agentName;
  final String ownerName;
  final bool canDecide;
}

/// A truck an agent proposes to register in an owner's name. The owner decides.
class TruckRequest {
  TruckRequest(Map j)
      : id = _i(j['id']),
        status = _s(j['status']),
        plate = _s(j['plate']),
        type = _s(j['type']),
        otherName = _s(j['other_name']),
        reason = _s(j['reason']),
        canCancel = j['can_cancel'] == true,
        canDecide = j['can_decide'] == true;

  final int id;
  final String status;
  final String plate;
  final String type;
  final String otherName;
  final String reason;
  final bool canCancel;
  final bool canDecide;

  String get statusAr => switch (status) {
        'pending' => 'مستنية رد المالك',
        'accepted' => 'المالك وافق',
        'rejected' => 'المالك رفض',
        'cancelled' => 'اتلغت',
        _ => status,
      };
}

/// The agent's own home: counts and balance from `agent/home`.
class AgentHome {
  AgentHome(Map j)
      : name = _s((j['agent'] as Map?)?['name']),
        code = _s((j['agent'] as Map?)?['code']),
        recruits = _i((j['sum'] as Map?)?['recruits']),
        activated = _i((j['sum'] as Map?)?['activated']),
        trips = _i((j['sum'] as Map?)?['trips']),
        monthTrips = _i((j['sum'] as Map?)?['month_trips']),
        earned = _d((j['sum'] as Map?)?['earned']),
        paid = _d((j['sum'] as Map?)?['paid']),
        balance = _d((j['sum'] as Map?)?['balance']),
        whatsapp = _s(j['whatsapp']);

  final String name;
  final String code;
  final int recruits;
  final int activated;
  final int trips;
  final int monthTrips;
  final double earned;
  final double paid;
  final double balance;
  final String whatsapp;
}

/// A truck on the agent's fleet: his own (registered in his name) or one he manages for an owner.
class AgentTruck {
  AgentTruck(Map j)
      : code = _s(j['code']),
        plate = _s(j['plate']),
        type = _s(j['type']),
        status = _s(j['status']),
        approval = _s(j['approval']),
        licenseStatus = _s(j['license_status']),
        daysLeft = j['days_left'] is num ? (j['days_left'] as num).toInt() : null,
        ownerName = _s(j['owner_name']);

  final String code;
  final String plate;
  final String type;
  final String status;
  final String approval;
  final String licenseStatus;
  final int? daysLeft;

  /// Only for managed trucks.
  final String ownerName;
}

class AgentFleet {
  AgentFleet(Map j)
      : hasOwnFleet = j['own_party'] != null && '${j['own_party']}'.isNotEmpty,
        own = [for (final x in (j['own'] as List? ?? const [])) if (x is Map) AgentTruck(x)],
        managed = [for (final x in (j['managed'] as List? ?? const [])) if (x is Map) AgentTruck(x)],
        note = _s(j['note']);

  /// Management enabled a private fleet (a supplier party) for this agent.
  final bool hasOwnFleet;
  final List<AgentTruck> own;
  final List<AgentTruck> managed;
  final String note;
}

/// Agent and owner relationship screens talk to this. [asAgent] picks the
/// agent's routes (`agent/*`) or the owner's (`portal/*`).
abstract class AgentService implements QuoteReplier {
  Future<AgentHome> home();

  /// Price requests on the agent's own trucks and on trucks he manages (answered on the owner's behalf).
  Future<List<SupplierQuote>> quotes();
  Future<AgentFleet> fleet();

  /// Adds a truck in the agent's own name. It waits for Diziel's approval like any truck.
  Future<String> addOwnTruck({required String headPlate, required String type, String trailerPlate = '', double? tons, String? headExp, String? trailerExp});
  Future<List<AgentLink>> links({required bool asAgent});

  /// Owner: trucks he gave to agents (and their answers). Agent: trucks owners gave him.
  Future<List<TruckAssignment>> assignments({required bool asAgent});

  /// Agent confirms or rejects managing a truck. [action]: accept or reject.
  Future<void> decideAssignment(int id, String action);

  /// Owner gives one of his approved trucks to an agent he is linked with.
  Future<void> assignAgent(String truck, String agentCode);

  Future<List<TruckRequest>> truckRequests({required bool asAgent});

  /// Agent proposes a truck in an owner's name ([partyCode] = a linked owner).
  Future<int> proposeTruck(String partyCode, {required String headPlate, required String type, String trailerPlate = '', double? tons, String? headExp, String? trailerExp});
  Future<void> cancelTruckRequest(int id);

  /// Owner answers an agent's proposal. [action]: accept (the truck is registered in his name) or reject.
  Future<void> decideTruckRequest(int id, String action, {String reason = ''});

  Future<CarAccount> carAccount({required bool asAgent});
  Future<List<CarEntry>> carEntries({required bool asAgent});

  /// [kind]: income or expense. [date] is an ISO date (today when null).
  Future<void> addCarEntry({required bool asAgent, required String truck, required String kind, required String category, required double amount, String? date, String note = ''});
  Future<void> voidCarEntry(int id, String reason, {required bool asAgent});

  /// Repair payments on the owner's / agent's own trucks.
  Future<List<RepairPayment>> repairPayments({required bool asAgent});
  Future<void> addRepairPayment({required bool asAgent, required String truck, required String date, required String workshop, required String description, required double amount, required String status});
  Future<List<AgentChange>> changes({required bool asAgent});

  /// Owner asks to change the agent of [truck]. [toAgent] may be empty (drop the agent). A reason is required.
  Future<void> requestChange(String truck, {String toAgent = '', required String reason});
  Future<void> cancelChange(int id);

  /// Current agent answers. [action]: approve or reject. A reason is required.
  Future<void> replyChange(int id, String action, String reason);
  Future<List<TripMargin>> margins({required bool asAgent});

  /// Owner answers the agent's percentage on a trip. [action]: accept or reject (reject needs a reason).
  Future<void> decideMargin(String operation, String action, {String reason = ''});

  /// Owner: [target] is the agent's code or phone. Agent: the owner's phone.
  Future<void> invite(String target, {required bool asAgent, String note = ''});

  /// [action]: accept, reject or end.
  Future<void> act(int id, String action, {required bool asAgent});
}

class HttpAgentService implements AgentService {
  HttpAgentService(this.api);

  final ApiClient api;

  @override
  Future<AgentHome> home() async => AgentHome(await api.get('agent/home') as Map);

  @override
  Future<List<SupplierQuote>> quotes() async {
    final r = await api.get('agent/quotes') as Map;
    return [for (final x in (r['quotes'] as List? ?? const [])) if (x is Map) SupplierQuote(x)];
  }

  @override
  Future<AgentFleet> fleet() async => AgentFleet(await api.get('agent/fleet') as Map);

  @override
  Future<CarAccount> carAccount({required bool asAgent}) async => CarAccount(await api.get(asAgent ? 'agent/car-account' : 'portal/car-account') as Map);

  @override
  Future<List<CarEntry>> carEntries({required bool asAgent}) async {
    final r = await api.get(asAgent ? 'agent/car-entries' : 'portal/car-entries') as Map;
    return [for (final x in (r['entries'] as List? ?? const [])) if (x is Map) CarEntry(x)];
  }

  @override
  Future<void> addCarEntry({required bool asAgent, required String truck, required String kind, required String category, required double amount, String? date, String note = ''}) async {
    await api.post(asAgent ? 'agent/car-entries' : 'portal/car-entries', {'truck': truck, 'kind': kind, 'category': category, 'amount': amount, if (date != null) 'date': date, if (note.isNotEmpty) 'note': note});
  }

  @override
  Future<void> voidCarEntry(int id, String reason, {required bool asAgent}) async {
    await api.post(asAgent ? 'agent/car-entries/$id/void' : 'portal/car-entries/$id/void', {'reason': reason});
  }

  @override
  Future<List<RepairPayment>> repairPayments({required bool asAgent}) async {
    final r = await api.get(asAgent ? 'agent/repair-payments' : 'portal/repair-payments') as Map;
    return [for (final x in (r['payments'] as List? ?? const [])) if (x is Map) RepairPayment(x)];
  }

  @override
  Future<void> addRepairPayment({required bool asAgent, required String truck, required String date, required String workshop, required String description, required double amount, required String status}) async {
    await api.post(asAgent ? 'agent/repair-payments' : 'portal/repair-payments', {
      'truck': truck,
      'date': date,
      'workshop': workshop,
      'description': description,
      'amount': amount,
      'status': status,
    });
  }

  @override
  Future<List<AgentChange>> changes({required bool asAgent}) async {
    final r = await api.get(asAgent ? 'agent/changes' : 'portal/agent-changes') as Map;
    return [for (final x in (r['changes'] as List? ?? const [])) if (x is Map) AgentChange(x)];
  }

  @override
  Future<void> requestChange(String truck, {String toAgent = '', required String reason}) async {
    await api.post('portal/trucks/$truck/agent-change', {if (toAgent.isNotEmpty) 'to_agent': toAgent, 'reason': reason});
  }

  @override
  Future<void> cancelChange(int id) async {
    await api.post('portal/agent-changes/$id/cancel');
  }

  @override
  Future<void> replyChange(int id, String action, String reason) async {
    await api.post('agent/changes/$id/$action', {'reason': reason});
  }

  @override
  Future<List<TripMargin>> margins({required bool asAgent}) async {
    final r = await api.get(asAgent ? 'agent/prices' : 'portal/agent-prices') as Map;
    return [for (final x in (r['prices'] as List? ?? const [])) if (x is Map) TripMargin(x)];
  }

  @override
  Future<void> decideMargin(String operation, String action, {String reason = ''}) async {
    await api.post('portal/shipments/$operation/agent-price/$action', {if (reason.isNotEmpty) 'reason': reason});
  }

  @override
  Future<List<TruckAssignment>> assignments({required bool asAgent}) async {
    final r = await api.get(asAgent ? 'agent/trucks' : 'portal/truck-agents') as Map;
    return [for (final x in ((asAgent ? r['trucks'] : r['assignments']) as List? ?? const [])) if (x is Map) TruckAssignment(x)];
  }

  @override
  Future<void> decideAssignment(int id, String action) async {
    await api.post('agent/trucks/$id/$action');
  }

  @override
  Future<void> assignAgent(String truck, String agentCode) async {
    await api.post('portal/trucks/$truck/agent', {'agent': agentCode});
  }

  @override
  Future<List<TruckRequest>> truckRequests({required bool asAgent}) async {
    final r = await api.get(asAgent ? 'agent/truck-requests' : 'portal/truck-requests') as Map;
    return [for (final x in (r['requests'] as List? ?? const [])) if (x is Map) TruckRequest(x)];
  }

  @override
  Future<int> proposeTruck(String partyCode, {required String headPlate, required String type, String trailerPlate = '', double? tons, String? headExp, String? trailerExp}) async {
    final r = await api.post('agent/truck-requests', {
      'party': partyCode,
      'head_plate': headPlate,
      'type': type,
      if (trailerPlate.isNotEmpty) 'trailer_plate': trailerPlate,
      if (tons != null) 'tons': tons,
      if (headExp != null) 'head_exp': headExp,
      if (trailerExp != null) 'trailer_exp': trailerExp,
    }) as Map;
    return _i(r['id']);
  }

  @override
  Future<void> cancelTruckRequest(int id) async {
    await api.post('agent/truck-requests/$id/cancel');
  }

  @override
  Future<void> decideTruckRequest(int id, String action, {String reason = ''}) async {
    await api.post('portal/truck-requests/$id/$action', {if (reason.isNotEmpty) 'reason': reason});
  }

  @override
  Future<String> addOwnTruck({required String headPlate, required String type, String trailerPlate = '', double? tons, String? headExp, String? trailerExp}) async {
    final r = await api.post('agent/own-trucks', {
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
  Future<void> replyQuote(String code, {bool acceptTarget = false, bool decline = false, double? price, String basis = 'للنقلة', int trucks = 1, String? availableDate, String note = ''}) =>
      api.post('agent/quotes/$code', {
        if (acceptTarget) 'accept': true,
        if (decline) 'decline': true,
        if (!acceptTarget && !decline) ...{'price': price, 'basis': basis},
        'trucks': trucks,
        if (availableDate != null) 'available_date': availableDate,
        if (note.isNotEmpty) 'note': note,
      });

  @override
  Future<void> withdrawQuote(String code, String note) => api.post('agent/quotes/$code', {'cancel': true, 'note': note});

  @override
  Future<List<AgentLink>> links({required bool asAgent}) async {
    final r = await api.get(asAgent ? 'agent/links' : 'portal/agent-links') as Map;
    return [for (final x in (r['links'] as List? ?? const [])) if (x is Map) AgentLink(x)];
  }

  @override
  Future<void> invite(String target, {required bool asAgent, String note = ''}) async {
    if (asAgent) {
      await api.post('agent/invites', {'phone': target.trim(), if (note.isNotEmpty) 'note': note});
    } else {
      await api.post('portal/agent-invites', {'agent': target.trim(), if (note.isNotEmpty) 'note': note});
    }
  }

  @override
  Future<void> act(int id, String action, {required bool asAgent}) async {
    await api.post(asAgent ? 'agent/links/$id/$action' : 'portal/agent-links/$id/$action');
  }
}

/// Development build without a server. The names, plates and amounts are made up, only to see the screens with realistic data.
class MockAgentService implements AgentService {
  MockAgentService({this.latency = const Duration(milliseconds: 200)});

  final Duration latency;
  Future<void> _wait() => Future<void>.delayed(latency);

  final _links = <Map>[
    {'id': 1, 'status': 'pending', 'status_label': 'مستنية رد', 'other_name': 'حسن إبراهيم محمد', 'other_code': 'SP-0041', 'initiated_by': 'owner', 'mine': false, 'can_decide': true, 'can_end': false, 'note': 'عندي 3 تريلات عايزك تشغّلهم'},
    {'id': 2, 'status': 'active', 'status_label': 'شغّالة', 'other_name': 'شركة النيل للنقل الثقيل', 'other_code': 'SP-0012', 'initiated_by': 'agent', 'mine': true, 'can_decide': false, 'can_end': true},
    {'id': 3, 'status': 'active', 'status_label': 'شغّالة', 'other_name': 'أحمد سعيد (مالك فرد)', 'other_code': 'SP-0027', 'initiated_by': 'owner', 'mine': false, 'can_decide': false, 'can_end': true},
    {'id': 4, 'status': 'pending', 'status_label': 'مستنية رد', 'other_name': 'محمود عبد الله', 'other_code': 'SP-0050', 'initiated_by': 'agent', 'mine': true, 'can_decide': false, 'can_end': false},
    {'id': 5, 'status': 'ended', 'status_label': 'منتهية', 'other_name': 'علي رمضان', 'other_code': 'SP-0008', 'initiated_by': 'owner', 'mine': false, 'can_decide': false, 'can_end': false},
  ];
  final _assigns = <Map>[
    {'id': 1, 'truck': 'TR-014', 'plate': 'ع ط ب 5821', 'type': 'تريلا فرش', 'status': 'pending', 'status_label': 'مستني تأكيدك', 'other_name': 'شركة النيل للنقل الثقيل', 'can_decide': true},
    {'id': 2, 'truck': 'TR-009', 'plate': 'ق ن د 3347', 'type': 'تريلا ستارة', 'status': 'active', 'status_label': 'مفعّل', 'other_name': 'أحمد سعيد (مالك فرد)', 'can_decide': false},
    {'id': 3, 'truck': 'TR-018', 'plate': 'م ر س 7702', 'type': 'قلاب', 'status': 'active', 'status_label': 'مفعّل', 'other_name': 'شركة النيل للنقل الثقيل', 'can_decide': false},
  ];
  final _requests = <Map>[
    {'id': 1, 'status': 'pending', 'plate': 'س م ر 9910', 'type': 'تريلا ستارة', 'other_name': 'أحمد سعيد (مالك فرد)', 'can_cancel': true, 'can_decide': false},
    {'id': 2, 'status': 'rejected', 'plate': 'ك ل م 1212', 'type': 'قلاب', 'other_name': 'شركة النيل للنقل الثقيل', 'reason': 'العربية اتباعت', 'can_cancel': false, 'can_decide': false},
    {'id': 3, 'status': 'accepted', 'plate': 'ع ط ب 5821', 'type': 'تريلا فرش', 'other_name': 'شركة النيل للنقل الثقيل', 'can_cancel': false, 'can_decide': false},
  ];
  final _changes = <Map>[
    {'id': 1, 'truck': 'TR-009', 'plate': 'ق ن د 3347', 'from_name': 'وكيل تجريبي', 'to_name': 'محمود الشناوي', 'owner_name': 'أحمد سعيد (مالك فرد)', 'status': 'pending_agent', 'status_label': 'بانتظار رد الوكيل', 'reason': 'تأخر الرد على طلبات الأسعار أكتر من مرة الشهر ده', 'can_agent_decide': true, 'can_cancel': true},
  ];
  final _margins = <Map>[
    {'operation': 'OP-2026-0112', 'route': 'العين السخنة ← أسيوط', 'date': '2026-11-14', 'plate': 'ق ن د 3347', 'price': 24000, 'pct': 3, 'agent_amount': 720, 'owner_net': 23280, 'status': 'accepted', 'status_label': 'موافق', 'agent_name': 'وكيل تجريبي', 'owner_name': 'أحمد سعيد (مالك فرد)', 'can_decide': false},
    {'operation': 'OP-2026-0118', 'route': 'الإسكندرية ← العاشر من رمضان', 'date': '2026-11-21', 'plate': 'ق ن د 3347', 'price': 18500, 'pct': 3, 'agent_amount': 555, 'owner_net': 17945, 'status': 'pending', 'status_label': 'بانتظار موافقة المالك', 'agent_name': 'وكيل تجريبي', 'owner_name': 'أحمد سعيد (مالك فرد)', 'can_decide': true},
    {'operation': 'OP-2026-0097', 'route': 'القاهرة ← المنيا', 'date': '2026-10-30', 'plate': 'م ر س 7702', 'price': 9800, 'pct': 3, 'agent_amount': 294, 'owner_net': 9506, 'status': 'rejected', 'status_label': 'مرفوضة', 'reason': 'النسبة عالية على رحلة قصيرة', 'agent_name': 'وكيل تجريبي', 'owner_name': 'شركة النيل للنقل الثقيل', 'can_decide': false},
  ];
  final _repairs = <Map>[
    {'id': 1, 'truck': 'TR-009', 'plate': 'ق ن د 3347', 'date': '2026-11-26', 'workshop': 'ورشة الحاج سيد — العاشر', 'description': 'تغيير طقم فرامل خلفي', 'amount': 8400, 'status': 'مدفوع'},
    {'id': 2, 'truck': 'TR-014', 'plate': 'ع ط ب 5821', 'date': '2026-11-30', 'workshop': 'ورشة النور — بلبيس', 'description': 'عمرة صندوق تروس', 'amount': 19500, 'status': 'مدفوع جزئيًا'},
    {'id': 3, 'truck': 'TR-009', 'plate': 'ق ن د 3347', 'date': '2026-12-03', 'workshop': 'ورشة الحاج سيد — العاشر', 'description': 'إصلاح تسريب زيت من الموتور', 'amount': 6200, 'status': 'غير مدفوع'},
  ];
  final _entries = <Map>[
    {'id': 1, 'truck': 'TR-009', 'kind': 'expense', 'category': 'وقود', 'amount': 3200, 'date': '2026-11-22', 'note': 'تعبئة قبل رحلة أسيوط', 'mine': true, 'can_void': true},
    {'id': 2, 'truck': 'TR-009', 'kind': 'expense', 'category': 'صيانة', 'amount': 2400, 'date': '2026-11-18', 'note': 'تغيير زيت وفلاتر', 'mine': true, 'can_void': true},
    {'id': 3, 'truck': 'TR-014', 'kind': 'expense', 'category': 'رسوم طريق', 'amount': 800, 'date': '2026-11-20', 'note': '', 'mine': true, 'can_void': true},
    {'id': 4, 'truck': 'TR-009', 'kind': 'income', 'category': 'إيراد خارجي', 'amount': 1500, 'date': '2026-11-10', 'note': 'نقلة خاصة', 'mine': true, 'can_void': true},
    {'id': 5, 'truck': 'TR-014', 'kind': 'expense', 'category': 'إطارات', 'amount': 4000, 'date': '2026-11-05', 'note': 'كفرين خلفي', 'mine': true, 'can_void': true},
  ];
  final _quotes = <Map>[
    {'code': 'QT-2026-0031', 'state': 'مطلوب ردّك', 'open': true, 'from_place': 'القاهرة', 'to_place': 'أسيوط', 'cargo': 'أسمنت', 'tons': 28, 'trucks_needed': 2, 'target': 21000, 'deadline': '2026-11-29', 'party_name': 'شركة النيل للنقل الثقيل', 'on_behalf': true},
    {'code': 'QT-2026-0029', 'state': 'اتبعت', 'open': true, 'from_place': 'الإسكندرية', 'to_place': 'سوهاج', 'cargo': 'حديد تسليح', 'tons': 25, 'trucks_needed': 1, 'price': 26500, 'basis': 'للنقلة', 'trucks': 1, 'party_name': 'وكيل تجريبي', 'on_behalf': false},
  ];

  @override
  Future<AgentHome> home() async {
    await _wait();
    return AgentHome({
      'agent': {'name': 'وكيل تجريبي', 'code': 'AG-0007'},
      'sum': {'recruits': 6, 'activated': 4, 'trips': 17, 'month_trips': 3, 'earned': 8400, 'paid': 5000, 'balance': 3400},
    });
  }

  @override
  Future<List<SupplierQuote>> quotes() async {
    await _wait();
    return [for (final q in _quotes) SupplierQuote(q)];
  }

  @override
  Future<void> replyQuote(String code, {bool acceptTarget = false, bool decline = false, double? price, String basis = 'للنقلة', int trucks = 1, String? availableDate, String note = ''}) async {
    await _wait();
    final q = _quotes.firstWhere((x) => x['code'] == code);
    q['state'] = decline ? 'اعتذرت' : 'اتبعت';
    q['price'] = acceptTarget ? q['target'] : price;
    q['open'] = !decline;
  }

  @override
  Future<void> withdrawQuote(String code, String note) async {}

  @override
  Future<AgentFleet> fleet() async {
    await _wait();
    return AgentFleet({
      'own_party': 'SP-A7',
      'own': [
        {'code': 'TR-009', 'plate': 'ق ن د 3347', 'type': 'تريلا ستارة', 'approval': 'معتمد', 'license_status': 'سارية'},
        {'code': 'TR-021', 'plate': 'ح ب ج 4410', 'type': 'تريلا فرش', 'approval': 'بانتظار الموافقة', 'license_status': 'سارية'},
      ],
      'managed': [
        {'code': 'TR-014', 'plate': 'ع ط ب 5821', 'type': 'تريلا فرش', 'approval': 'معتمد', 'license_status': 'ينتهي قريباً', 'owner_name': 'شركة النيل للنقل الثقيل'},
        {'code': 'TR-018', 'plate': 'م ر س 7702', 'type': 'قلاب', 'approval': 'معتمد', 'license_status': 'سارية', 'owner_name': 'شركة النيل للنقل الثقيل'},
      ],
      'note': 'عربياتك الخاصة بتتسجّل على حسابك كمورد، والباقي بتديره لملّاك.',
    });
  }

  @override
  Future<String> addOwnTruck({required String headPlate, required String type, String trailerPlate = '', double? tons, String? headExp, String? trailerExp}) async {
    await _wait();
    return 'TR-MOCK';
  }

  @override
  Future<CarAccount> carAccount({required bool asAgent}) async {
    await _wait();
    double sum(String t, String kind) => [for (final e in _entries) if (e['truck'] == t && e['kind'] == kind) (e['amount'] as num).toDouble()].fold(0, (a, b) => a + b);
    Map<String, double> byCat(String t) {
      final m = <String, double>{};
      for (final e in _entries) {
        if (e['truck'] == t && e['kind'] == 'expense') m[e['category'] as String] = (m[e['category']] ?? 0) + (e['amount'] as num).toDouble();
      }
      return m;
    }

    Map<String, Object?> truck(String code, String plate, String type, double dz, int trips, double ext) {
      final manual = sum(code, 'income');
      final exp = sum(code, 'expense');
      final income = dz + ext + manual;
      return {
        'truck': code, 'plate': plate, 'type': type,
        'income': {'from_diziel': dz, 'diziel_trips': trips, 'external': ext, 'manual': manual, 'total': income},
        'expenses': {'total': exp, 'by_category': byCat(code)},
        'profit': income - exp,
        'profit_per_trip': trips == 0 ? null : (income - exp) / trips,
      };
    }

    final a = truck('TR-009', 'ق ن د 3347', 'تريلا ستارة', 41200, 3, 6000);
    final b = truck('TR-014', 'ع ط ب 5821', 'تريلا فرش', 22800, 2, 0);
    double tot(String k) => ((a[k] as Map?) ?? const {}).isEmpty ? 0 : 0;
    final income = (a['income'] as Map)['total'] as double;
    final incomeB = (b['income'] as Map)['total'] as double;
    final exp = (a['expenses'] as Map)['total'] as double;
    final expB = (b['expenses'] as Map)['total'] as double;
    tot('x');
    return CarAccount({
      'trucks': [a, b],
      'total': {'income': income + incomeB, 'expenses': exp + expB, 'profit': income + incomeB - exp - expB},
      'categories': {
        'expense': ['وقود', 'صيانة', 'إطارات', 'قطع غيار', 'رسوم طريق', 'تأمين وتراخيص', 'مرتب سائق', 'غسيل وتشحيم', 'غرامات', 'أخرى'],
        'income': ['إيراد خارجي', 'أخرى'],
      },
      'note': 'حساب خاص بيك. ديزل ما بتشوفوش ومش داخل في دفاترها.',
    });
  }

  @override
  Future<List<CarEntry>> carEntries({required bool asAgent}) async {
    await _wait();
    return [for (final e in _entries) CarEntry(e)];
  }

  @override
  Future<void> addCarEntry({required bool asAgent, required String truck, required String kind, required String category, required double amount, String? date, String note = ''}) async {
    await _wait();
    _entries.insert(0, {'id': _entries.length + 10, 'truck': truck, 'kind': kind, 'category': category, 'amount': amount, 'date': date ?? '2026-11-28', 'note': note, 'mine': true, 'can_void': true});
  }

  @override
  Future<void> voidCarEntry(int id, String reason, {required bool asAgent}) async {
    await _wait();
    _entries.removeWhere((e) => e['id'] == id);
  }

  @override
  Future<List<RepairPayment>> repairPayments({required bool asAgent}) async {
    await _wait();
    return [for (final r in _repairs) RepairPayment(r)];
  }

  @override
  Future<void> addRepairPayment({required bool asAgent, required String truck, required String date, required String workshop, required String description, required double amount, required String status}) async {
    await _wait();
    _repairs.insert(0, {
      'id': _repairs.length + 10,
      'truck': truck,
      'plate': truck == 'TR-009' ? 'ق ن د 3347' : 'ع ط ب 5821',
      'date': date,
      'workshop': workshop,
      'description': description,
      'amount': amount,
      'status': status,
    });
  }

  @override
  Future<List<AgentChange>> changes({required bool asAgent}) async {
    await _wait();
    return [for (final c in _changes) AgentChange(c)];
  }

  @override
  Future<void> requestChange(String truck, {String toAgent = '', required String reason}) async {
    await _wait();
    _changes.insert(0, {'id': _changes.length + 1, 'truck': truck, 'plate': truck, 'from_name': 'وكيل تجريبي', 'to_name': '', 'owner_name': '', 'status': 'pending_agent', 'status_label': 'بانتظار رد الوكيل', 'reason': reason, 'can_agent_decide': false, 'can_cancel': true});
  }

  @override
  Future<void> cancelChange(int id) async {
    await _wait();
    final c = _changes.firstWhere((x) => x['id'] == id);
    c['status'] = 'cancelled';
    c['status_label'] = 'ملغي';
    c['can_cancel'] = false;
    c['can_agent_decide'] = false;
  }

  @override
  Future<void> replyChange(int id, String action, String reason) async {
    await _wait();
    final c = _changes.firstWhere((x) => x['id'] == id);
    c['status'] = action == 'approve' ? 'agent_approved' : 'agent_rejected';
    c['status_label'] = action == 'approve' ? 'الوكيل وافق (بانتظار الإدارة)' : 'الوكيل رفض (بانتظار الإدارة)';
    c['agent_reason'] = reason;
    c['can_agent_decide'] = false;
  }

  @override
  Future<List<TripMargin>> margins({required bool asAgent}) async {
    await _wait();
    return [for (final m in _margins) TripMargin(m)];
  }

  @override
  Future<void> decideMargin(String operation, String action, {String reason = ''}) async {
    await _wait();
    final m = _margins.firstWhere((x) => x['operation'] == operation);
    m['status'] = action == 'accept' ? 'accepted' : 'rejected';
    m['status_label'] = action == 'accept' ? 'موافق' : 'مرفوضة';
    m['reason'] = reason;
    m['can_decide'] = false;
  }

  @override
  Future<List<TruckAssignment>> assignments({required bool asAgent}) async {
    await _wait();
    return [for (final a in _assigns) TruckAssignment(asAgent ? a : {...a, 'can_decide': false, 'other_name': 'وكيل تجريبي'})];
  }

  @override
  Future<void> decideAssignment(int id, String action) async {
    await _wait();
    final a = _assigns.firstWhere((x) => x['id'] == id);
    a['status'] = action == 'accept' ? 'active' : 'rejected';
    a['status_label'] = action == 'accept' ? 'مفعّل' : 'مرفوض';
    a['can_decide'] = false;
  }

  @override
  Future<void> assignAgent(String truck, String agentCode) async {
    await _wait();
  }

  @override
  Future<List<TruckRequest>> truckRequests({required bool asAgent}) async {
    await _wait();
    return [for (final r in _requests) TruckRequest(asAgent ? r : {...r, 'can_cancel': false, 'can_decide': r['status'] == 'pending', 'other_name': 'وكيل تجريبي'})];
  }

  @override
  Future<int> proposeTruck(String partyCode, {required String headPlate, required String type, String trailerPlate = '', double? tons, String? headExp, String? trailerExp}) async {
    await _wait();
    final id = _requests.length + 1;
    _requests.insert(0, {'id': id, 'status': 'pending', 'plate': headPlate, 'type': type, 'other_name': 'المالك', 'can_cancel': true, 'can_decide': false});
    return id;
  }

  @override
  Future<void> cancelTruckRequest(int id) async {
    await _wait();
    final r = _requests.firstWhere((x) => x['id'] == id);
    r['status'] = 'cancelled';
    r['can_cancel'] = false;
  }

  @override
  Future<void> decideTruckRequest(int id, String action, {String reason = ''}) async {
    await _wait();
    final r = _requests.firstWhere((x) => x['id'] == id);
    r['status'] = action == 'accept' ? 'accepted' : 'rejected';
    r['reason'] = reason;
    r['can_decide'] = false;
  }

  @override
  Future<List<AgentLink>> links({required bool asAgent}) async {
    await _wait();
    return [for (final l in _links) AgentLink(l)];
  }

  @override
  Future<void> invite(String target, {required bool asAgent, String note = ''}) async {
    await _wait();
    if (target.trim().length < 5) throw const AuthException('مفيش حساب معتمد بالبيانات دي. راجع الرقم.');
    _links.insert(0, {'id': _links.length + 10, 'status': 'pending', 'status_label': 'مستنية رد', 'other_name': target.trim(), 'other_code': 'SP-0099', 'mine': true, 'can_decide': false, 'can_end': false});
  }

  @override
  Future<void> act(int id, String action, {required bool asAgent}) async {
    await _wait();
    final l = _links.firstWhere((x) => x['id'] == id);
    final next = {'accept': 'active', 'reject': 'rejected', 'end': 'ended'}[action] ?? l['status'];
    l['status'] = next;
    l['status_label'] = {'active': 'شغّالة', 'rejected': 'مرفوضة', 'ended': 'منتهية'}[next] ?? next;
    l['can_decide'] = false;
    l['can_end'] = next == 'active';
  }
}
