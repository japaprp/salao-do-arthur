import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:barbearia_do_artur_mobile/core/network/api_client.dart';
import 'package:barbearia_do_artur_mobile/features/appointments/domain/entities/appointment_service_option.dart';
import 'package:barbearia_do_artur_mobile/features/appointments/presentation/widgets/appointment_deposit_notice.dart';
import 'package:barbearia_do_artur_mobile/shared/design_system/widgets/app_primary_button.dart';

class BookingDepositAction extends ConsumerStatefulWidget {
  const BookingDepositAction({
    super.key,
    required this.service,
    required this.professionalId,
    required this.scheduledAt,
    required this.onConfirmed,
  });

  final AppointmentServiceOption? service;
  final String? professionalId;
  final DateTime? scheduledAt;
  final Future<void> Function() onConfirmed;

  @override
  ConsumerState<BookingDepositAction> createState() => _BookingDepositActionState();
}

class _BookingDepositActionState extends ConsumerState<BookingDepositAction>
    with WidgetsBindingObserver {
  Map<String, dynamic>? _offer;
  Map<String, dynamic>? _hold;
  Timer? _timer;
  bool _loading = true;
  bool _busy = false;
  bool _checking = false;
  bool _foreground = true;
  String? _message;

  ApiClient get _api => ref.read(apiClientProvider);
  String? get _status => _hold?['status'] as String?;
  String? get _id => _hold?['id'] as String?;
  bool get _waiting => _status == 'WAITING_PAYMENT';

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    unawaited(_load());
  }

  @override
  void dispose() {
    _timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    _foreground = state == AppLifecycleState.resumed;
    if (_foreground && _waiting) unawaited(_refresh());
    _updateTimer();
  }

  void _updateTimer() {
    if (!_foreground || !_waiting || !mounted) {
      _timer?.cancel();
      _timer = null;
    } else {
      _timer ??= Timer.periodic(const Duration(seconds: 5), (_) {
        unawaited(_refresh());
      });
    }
  }

  Future<void> _load() async {
    try {
      final offer = await _api.get('/booking-deposits/offer');
      final reply = await _api.get('/booking-deposits/current');
      if (!mounted) return;
      final hold = reply['booking'];
      setState(() {
        _offer = offer;
        _hold = hold is Map<String, dynamic> ? hold : null;
      });
      _updateTimer();
    } on DioException {
      if (mounted) setState(() => _message = 'Não foi possível consultar o sinal da agenda.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _refresh() async {
    final id = _id;
    if (id == null || _checking || !mounted) return;
    _checking = true;
    try {
      final hold = await _api.get('/booking-deposits/${Uri.encodeComponent(id)}');
      if (!mounted || id != _id) return;
      final wasConfirmed = _status == 'CONFIRMED';
      setState(() {
        _hold = hold;
        _message = null;
      });
      _updateTimer();
      if (_status == 'CONFIRMED' && !wasConfirmed) await widget.onConfirmed();
    } on DioException {
      if (mounted) setState(() => _message = 'Não deu para consultar agora. Você pode tentar novamente.');
    } finally {
      _checking = false;
    }
  }

  Future<void> _start(int price, int deposit) async {
    final service = widget.service;
    final professional = widget.professionalId;
    final start = widget.scheduledAt;
    if (_busy || service == null || professional == null || start == null) return;
    setState(() {
      _busy = true;
      _message = null;
    });
    try {
      final response = await _api.post('/booking-deposits', data: {
        'serviceId': service.id,
        'professionalId': professional,
        'scheduledAt': start.toUtc().toIso8601String(),
        'expectedServicePriceCents': price,
        'expectedDepositCents': deposit,
      });
      if (!mounted) return;
      setState(() => _hold = response);
      _updateTimer();
      if (_waiting) await _openCheckout();
    } on DioException {
      if (!mounted) return;
      setState(() => _message = 'Não foi possível iniciar o pagamento. Confira a agenda e tente novamente.');
      try {
        final reply = await _api.get('/booking-deposits/current');
        final hold = reply['booking'];
        if (mounted && hold is Map<String, dynamic>) {
          setState(() => _hold = hold);
          _updateTimer();
        }
      } on DioException {
        // Não reenviar uma cobrança automaticamente.
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openCheckout() async {
    final id = _id;
    if (_hold?['checkoutUrl'] == null && id != null && _waiting && !_busy) {
      setState(() => _busy = true);
      try {
        final result = await _api.post('/booking-deposits/${Uri.encodeComponent(id)}/checkout');
        if (!mounted || id != _id) return;
        setState(() => _hold = result);
        _updateTimer();
      } on DioException {
        if (mounted) setState(() => _message = 'O pagamento ainda não abriu. Tente novamente em instantes.');
        return;
      } finally {
        if (mounted) setState(() => _busy = false);
      }
    }
    final value = _hold?['checkoutUrl'];
    final url = value is String ? Uri.tryParse(value) : null;
    const hosts = {'www.mercadopago.com.br', 'mercadopago.com.br',
      'www.mercadopago.com', 'mercadopago.com'};
    if (url == null || url.scheme != 'https' || !hosts.contains(url.host) || url.userInfo.isNotEmpty) {
      if (mounted) setState(() => _message = 'O link do pagamento ainda não está disponível.');
      return;
    }
    if (!await launchUrl(url, mode: LaunchMode.externalApplication) && mounted) {
      setState(() => _message = 'Não foi possível abrir o Mercado Pago. Tente abrir o mesmo link abaixo.');
    }
  }

  void _clear() {
    setState(() {
      _hold = null;
      _message = null;
    });
    _updateTimer();
  }

  @override
  Widget build(BuildContext context) {
    final cents = ((widget.service?.price ?? 0) * 100).round();
    final percent = _offer?['depositPercent'];
    final minutes = _offer?['lateCancellationMinutes'];
    final deposit = percent is int && percent > 0 && percent <= 100
        ? (cents * percent + 50) ~/ 100 : 0;
    final allowed = _offer?['enabled'] == true;

    if (_loading) return const LinearProgressIndicator();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (_message != null) Text(_message!, style: Theme.of(context).textTheme.bodyMedium),
        if (_status == 'CONFIRMED') ...[
          const Text('Horário confirmado!'),
          Text('Saldo no atendimento: ${_money(_hold?['balanceCents'])}'),
          TextButton(onPressed: _clear, child: const Text('Fazer outro agendamento')),
        ] else if (_status == 'REVIEW') ...[
          const Text('Pagamento em conferência. Fale com a barbearia antes de pagar novamente.'),
          TextButton(onPressed: _refresh, child: const Text('Consultar confirmação')),
        ] else if (_status == 'EXPIRED') ...[
          const Text('O prazo de pagamento venceu. Confira com a barbearia se você já pagou.'),
          TextButton(onPressed: _clear, child: const Text('Voltar aos horários')),
        ] else if (_waiting) ...[
          const Text('Aguardando o sinal. Seu horário ainda não está confirmado.'),
          Text('Sinal: ${_money(_hold?['depositCents'])}'),
          AppPrimaryButton(label: 'Abrir pagamento', onPressed: _busy ? null : _openCheckout),
          TextButton(onPressed: _refresh, child: const Text('Consultar confirmação')),
        ] else if (!allowed) ...[
          const Text('O pagamento do sinal pelo app ainda não está disponível.'),
          TextButton(onPressed: _load, child: const Text('Atualizar')),
        ] else if (deposit > 0) ...[
          AppointmentDepositNotice(
            depositInCents: deposit,
            balanceInCents: cents - deposit,
            lateCancellationMinutes: minutes is int ? minutes : 0,
          ),
          const SizedBox(height: 12),
          AppPrimaryButton(
            label: 'Pagar sinal de ${_money(deposit)}',
            isLoading: _busy,
            onPressed: widget.scheduledAt == null || widget.professionalId == null
                ? null : () => _start(cents, deposit),
          ),
        ],
      ],
    );
  }

  String _money(Object? cents) =>
      NumberFormat.simpleCurrency(locale: 'pt_BR').format((cents is int ? cents : 0) / 100);
}
