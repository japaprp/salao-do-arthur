import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

/// Valores fornecidos pela API. Apenas exibe o sinal; não executa cobrança.
class AppointmentDepositNotice extends StatelessWidget {
  const AppointmentDepositNotice({
    super.key,
    required this.depositInCents,
    required this.balanceInCents,
  });

  final int depositInCents;
  final int balanceInCents;

  @override
  Widget build(BuildContext context) {
    final currency = NumberFormat.currency(locale: 'pt_BR', symbol: 'R\$');
    final deposit = currency.format(depositInCents / 100);
    final balance = currency.format(balanceInCents / 100);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Sinal para confirmar: $deposit'),
        Text('Saldo no atendimento: $balance'),
        const SizedBox(height: 8),
        const Text(
          'Se cancelar faltando 2 horas ou menos, o sinal não será devolvido, '
          'ressalvados os direitos do consumidor.',
        ),
      ],
    );
  }
}
