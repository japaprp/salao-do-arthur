import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:barbearia_do_artur_mobile/features/store/presentation/widgets/individual_course_offer.dart';

void main() {
  test('não inventa preço para um curso ausente ou sem valor', () {
    expect(IndividualCourseData.fromJson(null), isNull);
    expect(IndividualCourseData.fromJson({
      'title': 'Curso individual',
      'currency': 'BRL',
      'priceInCents': 0,
    }), isNull);
  });

  testWidgets('usa o título e o valor configurados, sem botão de compra',
      (tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: IndividualCourseCard(
            offer: IndividualCourseData(
              title: 'Curso atualizado',
              priceInCents: 270000,
              description: 'Turma individual',
            ),
          ),
        ),
      ),
    );
    expect(find.text('Curso atualizado'), findsOneWidget);
    expect(find.textContaining('2.700,00'), findsOneWidget);
    expect(find.text('Turma individual'), findsOneWidget);
    expect(find.byType(ElevatedButton), findsNothing);
  });
}
