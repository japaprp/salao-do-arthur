import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ClientAppointmentBooking } from './ClientAppointmentBooking';
import { api } from '@/lib/api/client';

jest.mock('@/lib/api/client', () => ({ api: { get: jest.fn(), post: jest.fn() } }));
const get = jest.mocked(api.get);
const post = jest.mocked(api.post);
const date = '2030-01-15';
const startAt = '2030-01-15T10:00:00';
const slot = { startAt, endAt: '2030-01-15T10:30:00', label: '10:00 - 10:30' };

beforeEach(() => {
  jest.resetAllMocks();
  get.mockImplementation(async (endpoint) => {
    switch (endpoint) {
      case '/services/active': return [{ id: 'corte', name: 'Corte', price: 35, durationMinutes: 30 }];
      case '/professionals/available/corte': return [{ id: 'prof-1', user: { name: 'Profissional QA' } }];
      case '/appointments/available-slots': return [slot];
      default: throw new Error('Consulta não esperada.');
    }
  });
});

async function chooseSlot() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><ClientAppointmentBooking /></QueryClientProvider>);
  await screen.findByRole('option', { name: /Corte/ });
  fireEvent.change(screen.getByLabelText('Serviço'), { target: { value: 'corte' } });
  await screen.findByRole('option', { name: 'Profissional QA' });
  fireEvent.change(screen.getByLabelText('Profissional'), { target: { value: 'prof-1' } });
  fireEvent.change(screen.getByLabelText('Data'), { target: { value: date } });
  await screen.findByRole('option', { name: '10:00 - 10:30' });
  fireEvent.change(screen.getByLabelText('Horário disponível'), { target: { value: startAt } });
  return screen.getByRole('button', { name: 'Confirmar agendamento' });
}

test('envia o horário devolvido pela agenda e confirma apenas após resposta da API', async () => {
  post.mockResolvedValue({ id: 'agenda-qa' });
  const confirm = await chooseSlot();
  fireEvent.click(confirm);
  expect(await screen.findByText(/Horário registrado/)).toBeInTheDocument();
  expect(get).toHaveBeenCalledWith('/appointments/available-slots', {
    params: { serviceId: 'corte', professionalId: 'prof-1', date },
  });
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith('/appointments/book', {
    serviceId: 'corte', professionalId: 'prof-1', scheduledAt: startAt,
  });
});

test('recusa da API não aparece como reserva concluída nem reenvia automaticamente', async () => {
  post.mockRejectedValue(new Error('Horário não disponível'));
  const confirm = await chooseSlot();
  fireEvent.click(confirm);
  expect(await screen.findByText(/Não foi possível confirmar o agendamento/)).toBeInTheDocument();
  expect(screen.queryByText(/Horário registrado/)).not.toBeInTheDocument();
  expect(post).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Confirmar agendamento' })).toBeDisabled());
});
