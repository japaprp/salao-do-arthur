import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:barbearia_do_artur_mobile/core/network/api_client.dart';
import 'package:barbearia_do_artur_mobile/features/auth/application/providers/auth_providers.dart';
import 'package:barbearia_do_artur_mobile/shared/design_system/theme/design_tokens.dart';
import 'package:barbearia_do_artur_mobile/shared/design_system/widgets/app_surface_card.dart';

final individualCourseProvider = FutureProvider.autoDispose<IndividualCourseData?>((ref) async {
  final tenantId = ref.watch(authFlowControllerProvider).session?.user.tenantId;
  if (tenantId == null || tenantId.isEmpty) return null;

  final payload = await ref.watch(apiClientProvider).get('/settings/client-offers');
  return IndividualCourseData.fromJson(payload['course']);
});

class IndividualCourseData {
  const IndividualCourseData({
    required this.title,
    required this.priceInCents,
    this.description,
  });

  final String title;
  final int priceInCents;
  final String? description;

  static IndividualCourseData? fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return null;
    final title = raw['title'];
    final price = raw['priceInCents'];
    final description = raw['description'];
    if (raw['currency'] != 'BRL' ||
        title is! String ||
        title.trim().isEmpty ||
        price is! int ||
        price <= 0) {
      return null;
    }
    return IndividualCourseData(
      title: title,
      priceInCents: price,
      description: description is String ? description : null,
    );
  }
}

class IndividualCourseOffer extends ConsumerWidget {
  const IndividualCourseOffer({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return ref.watch(individualCourseProvider).when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (_, __) => Center(
        child: TextButton(
          onPressed: () => ref.invalidate(individualCourseProvider),
          child: const Text('Não foi possível consultar o curso. Tentar novamente'),
        ),
      ),
      data: (offer) => offer == null
          ? const Center(child: Text('Nenhum curso disponível no momento.'))
          : IndividualCourseCard(offer: offer),
    );
  }
}

class IndividualCourseCard extends StatelessWidget {
  const IndividualCourseCard({super.key, required this.offer});

  final IndividualCourseData offer;

  @override
  Widget build(BuildContext context) {
    final price = NumberFormat.simpleCurrency(locale: 'pt_BR')
        .format(offer.priceInCents / 100);
    return ListView(
      children: [
        AppSurfaceCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(offer.title, style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: AppSpacing.sm),
              Text(price,
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        color: AppColors.primary,
                      )),
              if (offer.description?.isNotEmpty == true) ...[
                const SizedBox(height: AppSpacing.sm),
                Text(offer.description!),
              ],
              const SizedBox(height: AppSpacing.sm),
              const Text(
                'Consulte a barbearia sobre vagas, datas e matrícula. '
                'A matrícula do curso não é feita pelo carrinho de produtos.',
              ),
            ],
          ),
        ),
      ],
    );
  }
}
