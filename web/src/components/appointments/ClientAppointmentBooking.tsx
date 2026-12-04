import { FormEvent, useRef, useState } from 'react';
import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/client';
import { formatCurrency } from '@/lib/formatters/appointments';

type Service = { id: string; name: string; price: number | string; durationMinutes: number };
type Professional = { id: string; user?: { name?: string } };
type Slot = { startAt: string; endAt: string; label: string };

export function ClientAppointmentBooking() {
  const [serviceId, setServiceId] = useState('');
  const [professionalId, setProfessionalId] = useState('');
  const [date, setDate] = useState('');
  const [selectedStart, setSelectedStart] = useState('');
  const submitting = useRef(false);
  const queryClient = useQueryClient();
  const services = useQuery({
    queryKey: ['client-booking', 'services'],
    queryFn: () => api.get<Service[]>('/services/active'),
    retry: false,
  });
  const professionals = useQuery({
    queryKey: ['client-booking', 'professionals', serviceId],
    queryFn: () => api.get<Professional[]>(`/professionals/available/${encodeURIComponent(serviceId)}`),
    enabled: Boolean(serviceId),
    retry: false,
  });
  const slotQueryKey = ['client-booking', 'slots', serviceId, professionalId, date];
  const slots = useQuery({
    queryKey: slotQueryKey,
    queryFn: () => api.get<Slot[]>('/appointments/available-slots', {
      params: { serviceId, professionalId, date },
    }),
    enabled: Boolean(serviceId && professionalId && date),
    staleTime: 0,
    retry: false,
  });
  const selectedSlot = slots.data?.find((slot) => slot.startAt === selectedStart);
  const submit = useMutation({
    mutationFn: () => api.post('/appointments/book', {
      serviceId, professionalId, scheduledAt: selectedSlot?.startAt,
    }),
    retry: false,
    onSuccess: () => {
      setSelectedStart('');
      void queryClient.invalidateQueries({ queryKey: ['appointments', 'mine'] });
      void queryClient.invalidateQueries({ queryKey: slotQueryKey });
    },
    onError: () => {
      setSelectedStart('');
      void queryClient.invalidateQueries({ queryKey: ['appointments', 'mine'] });
      void queryClient.invalidateQueries({ queryKey: slotQueryKey });
    },
  });

  async function book(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !selectedSlot || slots.isFetching || slots.isError) return;
    submitting.current = true;
    try {
      await submit.mutateAsync();
    } catch {
      // A interface mostra o erro e consulta os dados antes de permitir outra tentativa.
    } finally {
      submitting.current = false;
    }
  }

  const failedQuery = [services, professionals, slots].find((query) => query.isError);
  return (
    <Stack component="form" aria-label="Marcar horário" onSubmit={book} spacing={2} sx={{ mb: 3 }}>
      <Typography variant="subtitle1" fontWeight={700}>Marcar horário</Typography>
      <Typography variant="body2" color="text.secondary">
        Os horários são fornecidos pela agenda da barbearia.
      </Typography>
      {failedQuery && (
        <Alert severity="error" action={<Button color="inherit" onClick={() => void failedQuery.refetch()}>Recarregar</Button>}>
          Não foi possível consultar a agenda. Tente recarregar.
        </Alert>
      )}
      <TextField select SelectProps={{ native: true }} label="Serviço" id="booking-service"
        InputLabelProps={{ shrink: true }} value={serviceId} disabled={services.isFetching || submit.isLoading}
        onChange={(event) => {
          setServiceId(event.target.value);
          setProfessionalId('');
          setSelectedStart('');
          submit.reset();
        }}>
        <option value="">Escolha o serviço</option>
        {(services.data ?? []).map((item) => (
          <option key={item.id} value={item.id}>
            {item.name} · {formatCurrency(Number(item.price))} · {item.durationMinutes} min
          </option>
        ))}
      </TextField>
      <TextField select SelectProps={{ native: true }} label="Profissional" id="booking-professional"
        InputLabelProps={{ shrink: true }} value={professionalId}
        disabled={!serviceId || professionals.isFetching || submit.isLoading}
        onChange={(event) => {
          setProfessionalId(event.target.value);
          setSelectedStart('');
          submit.reset();
        }}>
        <option value="">Escolha o profissional</option>
        {(professionals.data ?? []).map((item) => (
          <option key={item.id} value={item.id}>{item.user?.name ?? 'Profissional'}</option>
        ))}
      </TextField>
      <TextField type="date" label="Data" id="booking-date" InputLabelProps={{ shrink: true }}
        value={date} disabled={!professionalId || submit.isLoading}
        onChange={(event) => {
          setDate(event.target.value);
          setSelectedStart('');
          submit.reset();
        }} />
      {serviceId && professionalId && date && (
        <TextField select label="Horário disponível" id="booking-slot" InputLabelProps={{ shrink: true }}
          SelectProps={{ native: true }} value={selectedSlot?.startAt ?? ''}
          disabled={slots.isFetching || slots.isError || !(slots.data?.length) || submit.isLoading}
          onChange={(event) => {
            setSelectedStart(event.target.value);
            submit.reset();
          }}>
          <option value="">{slots.isFetching ? 'Consultando...' : 'Escolha o horário'}</option>
          {(slots.data ?? []).map((item) => <option key={item.startAt} value={item.startAt}>{item.label}</option>)}
        </TextField>
      )}
      {services.isSuccess && services.data.length === 0 && <Alert severity="info">Nenhum serviço ativo na agenda.</Alert>}
      {professionalId && date && slots.isSuccess && slots.data.length === 0 && (
        <Alert severity="info">Nenhum horário disponível nessa data. Escolha outro dia.</Alert>
      )}
      {submit.isSuccess && <Alert severity="success">Horário registrado. Consulte em Meus agendamentos.</Alert>}
      {submit.isError && (
        <Alert severity="warning">
          Não foi possível confirmar o agendamento. Confira Meus agendamentos antes de tentar outro horário.
        </Alert>
      )}
      <Button type="submit" variant="contained" disabled={!selectedSlot || slots.isFetching || slots.isError || submit.isLoading}>
        {submit.isLoading ? 'Registrando horário...' : 'Confirmar agendamento'}
      </Button>
    </Stack>
  );
}
