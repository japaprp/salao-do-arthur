import { validate } from 'class-validator';
import { UpdateSalonSettingsDto } from './update-salon-settings.dto';

describe('Configuração da taxa de reserva', () => {
  it('aceita a configuração em percentual inteiro e permite omitir a taxa', async () => {
    for (const amount of [undefined, 50, 60]) {
      const settings = Object.assign(new UpdateSalonSettingsDto(), { appointmentBookingDepositPercent: amount });
      expect(await validate(settings)).toHaveLength(0);
    }
  });

  it.each([0, -20, 20.5, 101, '50', null])('recusa um valor incompatível: %s', async (amount) => {
    const settings = Object.assign(new UpdateSalonSettingsDto(), { appointmentBookingDepositPercent: amount });
    const errors = await validate(settings);
    expect(errors.some(error => error.property === 'appointmentBookingDepositPercent')).toBe(true);
  });
});
