import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:barbearia_do_artur_mobile/shared/design_system/theme/design_tokens.dart';
import 'package:barbearia_do_artur_mobile/shared/design_system/widgets/app_surface_card.dart';

class IndividualCourseOffer extends StatelessWidget {
  const IndividualCourseOffer({super.key});

  static const int coursePriceInCents = 250000;

  @override
  Widget build(BuildContext context) {
    final price = NumberFormat.simpleCurrency(locale: 'pt_BR')
        .format(coursePriceInCents / 100);
    return ListView(
      children: [
        AppSurfaceCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Curso individual',
                style: Theme.of(context).textTheme.titleLarge,
              ),
              const SizedBox(height: AppSpacing.sm),
              Text(
                price,
                style: Theme.of(context).textTheme.titleMedium?.copyWith(
                      color: AppColors.primary,
                    ),
              ),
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
