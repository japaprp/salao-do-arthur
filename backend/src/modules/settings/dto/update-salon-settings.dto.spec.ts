import { validate } from 'class-validator';
import { UpdateSalonSettingsDto } from './update-salon-settings.dto';

describe('Configuração da taxa de reserva', () => {
  it('aceita a configuração em centavos e permite omitir a taxa', async () => {
    for (const amount of [undefined, 2000, 2500]) {
      const settings = Object.assign(new UpdateSalonSettingsDto(), { appointmentBookingFeeCents: amount });
      expect(await validate(settings)).toHaveLength(0);
    }
  });

  it.each([0, -20, 20.5, '2000', null])('recusa um valor incompatível: %s', async (amount) => {
    const settings = Object.assign(new UpdateSalonSettingsDto(), { appointmentBookingFeeCents: amount });
    const errors = await validate(settings);
    expect(errors.some(error => error.property === 'appointmentBookingFeeCents')).toBe(true);
  });
});
