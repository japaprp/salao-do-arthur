import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:barbearia_do_artur_mobile/features/store/presentation/widgets/individual_course_offer.dart';

void main() {
  testWidgets('mostra preço do curso e não abre checkout de produto',
      (tester) async {
    await tester.pumpWidget(
      const MaterialApp(home: Scaffold(body: IndividualCourseOffer())),
    );

    expect(IndividualCourseOffer.coursePriceInCents, 250000);
    expect(find.text('Curso individual'), findsOneWidget);
    expect(find.textContaining('2.500,00'), findsOneWidget);
    expect(find.textContaining('não é feita pelo carrinho'), findsOneWidget);
    expect(find.byType(ElevatedButton), findsNothing);
  });
}
