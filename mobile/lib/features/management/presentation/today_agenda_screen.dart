import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:barbearia_do_artur_mobile/app/navigation/app_route.dart';
import 'package:barbearia_do_artur_mobile/core/network/api_client.dart';
import 'package:barbearia_do_artur_mobile/features/auth/application/providers/auth_providers.dart';
import 'package:barbearia_do_artur_mobile/features/auth/domain/entities/auth_user.dart';

final todayAgendaProvider =
    FutureProvider.autoDispose<List<Map<String, dynamic>>>((ref) async {
  final user = ref.watch(authFlowControllerProvider).session?.user;
  if (user?.canManageBarbershop != true) return [];
  return ref.watch(apiClientProvider).getList('/booking-deposits/staff/today');
});

class TodayAgendaScreen extends ConsumerWidget {
  const TodayAgendaScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final rows = ref.watch(todayAgendaProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Agenda de hoje'),
        actions: [
          IconButton(tooltip: 'Atualizar agenda',
            onPressed: () => ref.invalidate(todayAgendaProvider), icon: const Icon(Icons.refresh)),
          IconButton(tooltip: 'Sair',
            onPressed: () => ref.read(authFlowControllerProvider.notifier).signOut(),
            icon: const Icon(Icons.logout)),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(16),
              child: SizedBox(
                width: double.infinity,
                child: OutlinedButton.icon(
                  onPressed: () => context.go(AppRoute.management),
                  icon: const Icon(Icons.tune),
                  label: const Text('Editar preços, serviços e lojinha'),
                ),
              ),
            ),
            Expanded(
              child: rows.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (_, __) => Center(
                  child: TextButton(
                    onPressed: () => ref.invalidate(todayAgendaProvider),
                    child: const Text('Não deu para carregar. Tentar novamente'),
                  ),
                ),
                data: (items) => items.isEmpty
                    ? const Center(child: Text('Nenhum horário para hoje.'))
                    : ListView.builder(
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        itemCount: items.length,
                        itemBuilder: (context, index) => _TodayAgendaCard(items[index]),
                      ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _TodayAgendaCard extends StatelessWidget {
  const _TodayAgendaCard(this.data);

  final Map<String, dynamic> data;

  @override
  Widget build(BuildContext context) {
    final confirmed = data['confirmed'] == true;
    final received = _money(data['receivedCents']);
    final balance = _money(data['balanceCents']);
    return Card(
      child: ListTile(
        title: Text('${data['time']} · ${data['title']}'),
        subtitle: Text(
          confirmed ? '${data['description']}\nSinal recebido: $received  ·  Falta: $balance'
            : 'Aguardando pagamento. Ainda não confirmado.',
        ),
        leading: Icon(confirmed ? Icons.event_available : Icons.hourglass_bottom),
        isThreeLine: confirmed,
      ),
    );
  }

  String _money(Object? cents) =>
      NumberFormat.simpleCurrency(locale: 'pt_BR').format((cents is int ? cents : 0) / 100);
}
