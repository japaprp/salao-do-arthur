import 'package:flutter_test/flutter_test.dart';
import 'package:barbearia_do_artur_mobile/features/auth/domain/entities/auth_user.dart';

void main() {
  bool canManage(String role) => AuthUser(
        id: 'user-qa',
        email: 'qa@example.invalid',
        role: role,
        tenantId: 'tenant-qa',
      ).canManageBarbershop;

  test('mostra a gestão somente para os papéis autorizados pelo servidor', () {
    for (final role in ['OWNER', 'ADMIN', 'MANAGER']) {
      expect(canManage(role), isTrue);
    }
    for (final role in ['CLIENT', 'RECEPTION', 'PROFESSIONAL', '']) {
      expect(canManage(role), isFalse);
    }
  });
}
