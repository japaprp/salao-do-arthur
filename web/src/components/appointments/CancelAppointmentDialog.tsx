import React from 'react';
import {
  Alert,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  Typography,
} from '@mui/material';
import Button from '@/components/ui/Button';
import { useCancelAppointmentWithPolicy } from '@/hooks/useAppointments';
import { useBookWaitlistEntry, useWaitlistCandidates } from '@/hooks/useWaitlist';
import {
  formatAppointmentDate,
  formatAppointmentTime,
  formatCurrency,
  getAppointmentClientName,
} from '@/lib/formatters/appointments';
import { Appointment } from '@/types';

type Props = {
  appointment: Appointment | null;
  onClose: () => void;
  onDone: (message: string) => void;
};

export function CancelAppointmentDialog({ appointment, onClose, onDone }: Props) {
  const cancelWithPolicy = useCancelAppointmentWithPolicy();
  const bookWaitlistEntry = useBookWaitlistEntry();
  const date = appointment ? toDateInput(appointment.scheduledAt) : undefined;
  const { data: candidates } = useWaitlistCandidates(date, appointment?.serviceId);
  const isBusy = cancelWithPolicy.isLoading || bookWaitlistEntry.isLoading;

  const handleCancel = () => {
    if (!appointment) {
      return;
    }

    cancelWithPolicy.mutate(appointment.id, {
      onSuccess: (result) => {
        onDone(
          result.feeApplies
            ? `Cancelado. Taxa sugerida de ${formatCurrency(result.cancellationFee)}.`
            : 'Cancelado sem taxa pela política de 1 hora.',
        );
        onClose();
      },
      onError: (error) => {
        onDone(error instanceof Error ? error.message : 'Não foi possível cancelar.');
      },
    });
  };

  const handleBook = (waitlistEntryId: string, clientName: string) => {
    if (!appointment) {
      return;
    }

    bookWaitlistEntry.mutate(
      { id: waitlistEntryId, scheduledAt: appointment.scheduledAt },
      {
        onSuccess: () => {
          onDone(`Horário reservado para ${clientName}.`);
          onClose();
        },
        onError: (error) => {
          onDone(
            error instanceof Error
              ? error.message
              : 'Não foi possível reservar para esse cliente.',
          );
        },
      },
    );
  };

  return (
    <Dialog open={Boolean(appointment)} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Cancelar agendamento</DialogTitle>
      <DialogContent dividers>
        {appointment ? (
          <Stack spacing={2}>
            <Alert severity="warning">
              {getAppointmentClientName(appointment)} •{' '}
              {formatAppointmentDate(appointment.scheduledAt)} às{' '}
              {formatAppointmentTime(appointment.scheduledAt)}
            </Alert>

            <Typography variant="body2" color="text.secondary">
              Este horário fica livre assim que você cancelar. Quem está na lista de espera para esse
              dia aparece abaixo — reserve direto para não deixar a vaga vazia.
            </Typography>

            <Divider />

            <div>
              <Typography fontWeight={700} gutterBottom>
                Lista de espera para este dia
              </Typography>
              {!candidates || candidates.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  Ninguém esperando este horário. Você pode cancelar e deixar aberto.
                </Typography>
              ) : (
                <Stack spacing={1.25}>
                  {candidates.map((candidate) => {
                    const name = candidate.client?.user?.name ?? 'Cliente';
                    const phone = candidate.client?.user?.phone;
                    const message = buildOfferMessage(
                      name,
                      appointment.scheduledAt,
                      candidate.service?.name,
                    );

                    return (
                      <Stack
                        key={candidate.id}
                        direction={{ xs: 'column', sm: 'row' }}
                        spacing={1}
                        alignItems={{ xs: 'stretch', sm: 'center' }}
                        justifyContent="space-between"
                        sx={(theme) => ({
                          border: `1px solid ${theme.palette.divider}`,
                          borderRadius: 2,
                          px: 1.5,
                          py: 1,
                        })}
                      >
                        <div>
                          <Typography fontWeight={700}>{name}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {candidate.service?.name ?? 'Serviço'} •{' '}
                            {phone ?? 'sem telefone'}
                          </Typography>
                        </div>
                        <Stack direction="row" spacing={1}>
                          {phone ? (
                            <Button
                              variant="outlined"
                              size="small"
                              onClick={() => openWhatsApp(phone, message)}
                              disabled={isBusy}
                            >
                              WhatsApp
                            </Button>
                          ) : null}
                          <Button
                            variant="success"
                            size="small"
                            onClick={() => handleBook(candidate.id, name)}
                            disabled={isBusy}
                          >
                            Reservar para {name.split(' ')[0]}
                          </Button>
                        </Stack>
                      </Stack>
                    );
                  })}
                </Stack>
              )}
            </div>
          </Stack>
        ) : null}
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={onClose} disabled={isBusy}>
          Voltar
        </Button>
        <Button variant="primary" onClick={handleCancel} disabled={isBusy}>
          {cancelWithPolicy.isLoading ? 'Cancelando...' : 'Cancelar horário'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

function buildOfferMessage(name: string, scheduledAt: string, serviceName?: string) {
  const label = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(scheduledAt));

  return `Oi ${name}, abriu um horário na Barbearia do Artur para ${label}${
    serviceName ? ` (${serviceName})` : ''
  }. Você quer ficar com ele?`;
}

function openWhatsApp(phone: string, message: string) {
  const digits = phone.replace(/\D/g, '');
  if (!digits) {
    return;
  }

  const withCountry = digits.startsWith('55') ? digits : `55${digits}`;
  window.open(`https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`, '_blank');
}

function toDateInput(value: string) {
  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60 * 1000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}
