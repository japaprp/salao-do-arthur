import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button as MuiButton,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  Stack,
  Step,
  StepLabel,
  Stepper,
  TextField,
  Typography,
} from '@mui/material';
import Button from '@/components/ui/Button';
import { useCreateAppointment } from '@/hooks/useAppointments';
import { useQuickCreateClient } from '@/hooks/useClients';
import { formatCurrency } from '@/lib/formatters/appointments';
import { Appointment, AppointmentStatus, Client, Professional, Service } from '@/types';

const SLOT_TIMES = [
  '09:00',
  '10:00',
  '11:00',
  '12:00',
  '13:00',
  '14:00',
  '15:00',
  '16:00',
  '17:00',
  '18:00',
];

const STEP_LABELS = ['Serviço', 'Horário', 'Cliente'];

type Props = {
  open: boolean;
  onClose: () => void;
  onCreated: (message: string) => void;
  initialDate?: string;
  initialTime?: string;
  appointments: Appointment[];
  professionals: Professional[];
  services: Service[];
  clients: Client[];
};

export function QuickAppointmentDialog({
  open,
  onClose,
  onCreated,
  initialDate,
  initialTime,
  appointments,
  professionals,
  services,
  clients,
}: Props) {
  const [activeStep, setActiveStep] = useState(0);
  const [serviceId, setServiceId] = useState('');
  const [date, setDate] = useState(initialDate ?? formatDateInput(new Date()));
  const [time, setTime] = useState(initialTime ?? '');
  const [clientId, setClientId] = useState('');
  const [newClientName, setNewClientName] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [showQuickClient, setShowQuickClient] = useState(false);
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const createAppointment = useCreateAppointment();
  const quickCreateClient = useQuickCreateClient();

  const activeProfessionals = useMemo(
    () => professionals.filter((professional) => professional.active),
    [professionals],
  );
  const professional = activeProfessionals[0];
  const selectedService = services.find((service) => service.id === serviceId);

  const occupiedByTime = useMemo(() => {
    const map = new Map<string, Appointment>();
    appointments
      .filter(
        (appointment) =>
          appointment.status !== AppointmentStatus.CANCELLED &&
          formatDateInput(new Date(appointment.scheduledAt)) === date,
      )
      .forEach((appointment) => map.set(formatTimeInput(new Date(appointment.scheduledAt)), appointment));
    return map;
  }, [appointments, date]);

  useEffect(() => {
    if (!open) {
      return;
    }

    setActiveStep(0);
    setServiceId('');
    setDate(initialDate ?? formatDateInput(new Date()));
    setTime(initialTime ?? '');
    setClientId('');
    setNewClientName('');
    setNewClientPhone('');
    setShowQuickClient(false);
    setNotes('');
    setFeedback(null);
  }, [open, initialDate, initialTime]);

  const handleClose = () => {
    if (createAppointment.isLoading || quickCreateClient.isLoading) {
      return;
    }

    onClose();
  };

  const handleQuickClient = () => {
    if (!newClientName.trim()) {
      setFeedback('Informe o nome do cliente.');
      return;
    }

    quickCreateClient.mutate(
      {
        name: newClientName.trim(),
        ...(newClientPhone.trim() ? { phone: newClientPhone.trim() } : {}),
      },
      {
        onSuccess: (client) => {
          setClientId(client.id);
          setShowQuickClient(false);
          setNewClientName('');
          setNewClientPhone('');
          setFeedback(null);
        },
        onError: (error) => {
          setFeedback(
            error instanceof Error ? error.message : 'Não foi possível cadastrar o cliente.',
          );
        },
      },
    );
  };

  const handleSubmit = () => {
    if (!selectedService || !professional || !clientId || !time) {
      setFeedback('Escolha serviço, horário e cliente para confirmar.');
      return;
    }

    const scheduledAt = new Date(`${date}T${time}:00`);

    createAppointment.mutate(
      {
        clientId,
        professionalId: professional.id,
        serviceId: selectedService.id,
        scheduledAt: scheduledAt.toISOString(),
        durationMinutes: selectedService.durationMinutes,
        price: selectedService.price,
        notes: notes.trim() || undefined,
      },
      {
        onSuccess: () => {
          onCreated(
            `Agendamento salvo: ${selectedService.name} em ${date.split('-').reverse().join('/')} às ${time}.`,
          );
          onClose();
        },
        onError: (error) => {
          setFeedback(
            error instanceof Error ? error.message : 'Não foi possível salvar o agendamento.',
          );
        },
      },
    );
  };

  const canAdvance =
    activeStep === 0 ? Boolean(selectedService) : activeStep === 1 ? Boolean(time) : Boolean(clientId);

  return (
    <Dialog open={open} onClose={handleClose} fullWidth maxWidth="sm">
      <DialogTitle>Novo agendamento</DialogTitle>
      <DialogContent dividers>
        <Stepper activeStep={activeStep} alternativeLabel sx={{ mb: 3 }}>
          {STEP_LABELS.map((label) => (
            <Step key={label}>
              <StepLabel>{label}</StepLabel>
            </Step>
          ))}
        </Stepper>

        {feedback ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {feedback}
          </Alert>
        ) : null}

        {!professional ? (
          <Alert severity="warning" sx={{ mb: 2 }}>
            Cadastre o profissional da barbearia antes de agendar.
          </Alert>
        ) : null}

        {activeStep === 0 ? (
          <Stack spacing={1.5}>
            <Typography variant="body2" color="text.secondary">
              Escolha o serviço. Duração e preço entram automaticamente.
            </Typography>
            {services.length === 0 ? (
              <Alert severity="info">Cadastre um serviço para começar.</Alert>
            ) : null}
            <Grid container spacing={1.5}>
              {services.map((service) => (
                <Grid item xs={12} sm={6} key={service.id}>
                  <Box
                    role="button"
                    tabIndex={0}
                    onClick={() => setServiceId(service.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        setServiceId(service.id);
                      }
                    }}
                    sx={(theme) => ({
                      border: '2px solid',
                      borderColor: serviceId === service.id ? 'primary.main' : theme.palette.divider,
                      borderRadius: 2,
                      p: 1.5,
                      cursor: 'pointer',
                      height: '100%',
                      bgcolor: serviceId === service.id ? 'action.selected' : 'background.paper',
                    })}
                  >
                    <Typography fontWeight={700}>{service.name}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {service.durationMinutes} min • {formatCurrency(service.price)}
                    </Typography>
                  </Box>
                </Grid>
              ))}
            </Grid>
          </Stack>
        ) : null}

        {activeStep === 1 ? (
          <Stack spacing={2}>
            <TextField
              type="date"
              label="Dia"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              InputLabelProps={{ shrink: true }}
              fullWidth
            />
            <Typography variant="body2" color="text.secondary">
              Horários vazios estão livres; os ocupados mostram o cliente.
            </Typography>
            <Grid container spacing={1}>
              {SLOT_TIMES.map((slot) => {
                const appointment = occupiedByTime.get(slot);
                const occupied = Boolean(appointment);
                const selected = time === slot;

                return (
                  <Grid item xs={6} sm={4} key={slot}>
                    <Box
                      role="button"
                      tabIndex={occupied ? -1 : 0}
                      aria-disabled={occupied}
                      onClick={() => {
                        if (!occupied) {
                          setTime(slot);
                        }
                      }}
                      onKeyDown={(event) => {
                        if (!occupied && (event.key === 'Enter' || event.key === ' ')) {
                          setTime(slot);
                        }
                      }}
                      sx={(theme) => ({
                        border: '2px solid',
                        borderColor: selected
                          ? 'primary.main'
                          : occupied
                            ? theme.palette.divider
                            : theme.palette.success.light,
                        borderRadius: 2,
                        p: 1,
                        minHeight: 76,
                        cursor: occupied ? 'not-allowed' : 'pointer',
                        bgcolor: occupied
                          ? 'action.disabledBackground'
                          : selected
                            ? 'action.selected'
                            : 'background.paper',
                      })}
                    >
                      <Typography fontWeight={800}>{slot}</Typography>
                      <Typography variant="caption" color={occupied ? 'text.secondary' : 'success.main'}>
                        {occupied
                          ? appointment?.client?.user?.name ?? 'Ocupado'
                          : 'Livre'}
                      </Typography>
                    </Box>
                  </Grid>
                );
              })}
            </Grid>
          </Stack>
        ) : null}

        {activeStep === 2 ? (
          <Stack spacing={2}>
            <TextField
              select
              fullWidth
              label="Cliente"
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
              SelectProps={{ native: true }}
            >
              <option value="">Selecione o cliente</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.user?.name ?? client.user?.email ?? 'Cliente sem nome'}
                </option>
              ))}
            </TextField>

            {!showQuickClient ? (
              <MuiButton
                size="small"
                variant="text"
                onClick={() => setShowQuickClient(true)}
                sx={{ alignSelf: 'flex-start' }}
              >
                + Cadastrar cliente novo
              </MuiButton>
            ) : (
              <Box sx={(theme) => ({ border: `1px solid ${theme.palette.divider}`, borderRadius: 2, p: 2 })}>
                <Stack spacing={1.5}>
                  <TextField
                    label="Nome do cliente"
                    size="small"
                    value={newClientName}
                    onChange={(event) => setNewClientName(event.target.value)}
                    fullWidth
                  />
                  <TextField
                    label="Telefone (WhatsApp)"
                    size="small"
                    value={newClientPhone}
                    onChange={(event) => setNewClientPhone(event.target.value)}
                    fullWidth
                  />
                  <Stack direction="row" spacing={1}>
                    <Button
                      variant="secondary"
                      size="small"
                      onClick={handleQuickClient}
                      disabled={quickCreateClient.isLoading}
                    >
                      {quickCreateClient.isLoading ? 'Salvando...' : 'Cadastrar e usar'}
                    </Button>
                    <MuiButton size="small" onClick={() => setShowQuickClient(false)}>
                      Voltar à lista
                    </MuiButton>
                  </Stack>
                </Stack>
              </Box>
            )}

            <Divider />
            <TextField
              label="Observações (opcional)"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              multiline
              minRows={2}
              fullWidth
            />

            <Box sx={(theme) => ({ bgcolor: theme.palette.action.hover, borderRadius: 2, p: 2 })}>
              <Typography fontWeight={700}>Resumo</Typography>
              <Typography variant="body2">
                {selectedService?.name ?? 'Serviço'} • {date.split('-').reverse().join('/')} às {time}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {professional?.user?.name ?? 'Profissional'} •{' '}
                {selectedService ? formatCurrency(selectedService.price) : '-'}
              </Typography>
            </Box>
          </Stack>
        ) : null}
      </DialogContent>

      <DialogActions>
        <MuiButton onClick={handleClose} disabled={createAppointment.isLoading}>
          Fechar
        </MuiButton>
        {activeStep > 0 ? (
          <MuiButton onClick={() => setActiveStep((step) => step - 1)}>Voltar</MuiButton>
        ) : null}
        {activeStep < 2 ? (
          <Button
            variant="primary"
            onClick={() => setActiveStep((step) => step + 1)}
            disabled={!canAdvance}
          >
            Continuar
          </Button>
        ) : (
          <Button
            variant="primary"
            onClick={handleSubmit}
            disabled={!canAdvance || createAppointment.isLoading || !professional}
          >
            {createAppointment.isLoading ? 'Salvando...' : 'Confirmar agendamento'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

function formatDateInput(value: Date) {
  const offset = value.getTimezoneOffset() * 60 * 1000;
  return new Date(value.getTime() - offset).toISOString().slice(0, 10);
}

function formatTimeInput(value: Date) {
  return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
}
