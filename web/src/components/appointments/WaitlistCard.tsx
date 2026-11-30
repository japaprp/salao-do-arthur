import React, { useState } from 'react';
import { Alert, Chip, Grid, Stack, TextField, Typography } from '@mui/material';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import {
  useCreateWaitlistEntry,
  useDeleteWaitlistEntry,
  useWaitlist,
} from '@/hooks/useWaitlist';
import { Client, Service } from '@/types';

type Props = {
  clients: Client[];
  services: Service[];
};

export function WaitlistCard({ clients, services }: Props) {
  const { data: entries, isLoading, error } = useWaitlist();
  const createEntry = useCreateWaitlistEntry();
  const deleteEntry = useDeleteWaitlistEntry();
  const [clientId, setClientId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [preferredDate, setPreferredDate] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const waitlist = entries ?? [];

  const handleSubmit = () => {
    if (!clientId || !serviceId) {
      setFeedback('Escolha o cliente e o serviço.');
      return;
    }

    createEntry.mutate(
      {
        clientId,
        serviceId,
        ...(preferredDate ? { preferredDate: new Date(`${preferredDate}T12:00:00`).toISOString() } : {}),
      },
      {
        onSuccess: () => {
          setClientId('');
          setServiceId('');
          setPreferredDate('');
          setFeedback(null);
        },
        onError: (mutationError) => {
          setFeedback(
            mutationError instanceof Error
              ? mutationError.message
              : 'Não foi possível adicionar à lista de espera.',
          );
        },
      },
    );
  };

  return (
    <Card
      title="Lista de espera"
      subtitle="Quem avisar que quer um horário entra aqui. Se alguém cancelar, o Artur reserva com um clique."
      density="compact"
      sx={{ mb: 4 }}
      action={
        <Chip
          label={`${waitlist.length} esperando`}
          color={waitlist.length > 0 ? 'warning' : 'default'}
          variant="outlined"
          size="small"
        />
      }
    >
      <Stack spacing={2}>
        {feedback ? <Alert severity="error">{feedback}</Alert> : null}
        {error ? (
          <Alert severity="error">
            {error instanceof Error ? error.message : 'Erro ao carregar a lista de espera.'}
          </Alert>
        ) : null}

        <Grid container spacing={2}>
          <Grid item xs={12} md={4}>
            <TextField
              select
              fullWidth
              size="small"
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
          </Grid>
          <Grid item xs={12} md={4}>
            <TextField
              select
              fullWidth
              size="small"
              label="Serviço"
              value={serviceId}
              onChange={(event) => setServiceId(event.target.value)}
              SelectProps={{ native: true }}
            >
              <option value="">Selecione o serviço</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </TextField>
          </Grid>
          <Grid item xs={12} md={2}>
            <TextField
              type="date"
              fullWidth
              size="small"
              label="Dia preferido"
              value={preferredDate}
              onChange={(event) => setPreferredDate(event.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </Grid>
          <Grid item xs={12} md={2}>
            <Button
              variant="secondary"
              fullWidth
              onClick={handleSubmit}
              disabled={!clientId || !serviceId || createEntry.isLoading}
            >
              {createEntry.isLoading ? 'Salvando...' : 'Adicionar'}
            </Button>
          </Grid>
        </Grid>

        {isLoading ? (
          <Typography variant="body2" color="text.secondary">
            Carregando lista de espera...
          </Typography>
        ) : waitlist.length === 0 ? (
          <Typography variant="body2" color="text.secondary">
            Ninguém na lista de espera agora.
          </Typography>
        ) : (
          <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ gap: 1 }}>
            {waitlist.map((entry) => (
              <Chip
                key={entry.id}
                label={`${entry.client?.user?.name ?? 'Cliente'} • ${entry.service?.name ?? 'Serviço'}${
                  entry.preferredDate ? ` • ${formatDateLabel(entry.preferredDate)}` : ''
                }`}
                onDelete={() => deleteEntry.mutate(entry.id)}
                color="warning"
                variant="outlined"
              />
            ))}
          </Stack>
        )}
      </Stack>
    </Card>
  );
}

function formatDateLabel(value: string) {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' }).format(new Date(value));
}
