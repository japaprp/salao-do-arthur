import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreateWaitlistEntryDto, WaitlistEntry } from '@/types';
import { api } from '@/lib/api/client';
import { normalizeAppointment } from '@/lib/api/normalizers';

function normalizeWaitlistEntry(raw: unknown): WaitlistEntry {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const client =
    value.client && typeof value.client === 'object'
      ? (value.client as WaitlistEntry['client'])
      : null;
  const service =
    value.service && typeof value.service === 'object'
      ? (value.service as WaitlistEntry['service'])
      : null;

  return {
    id: String(value.id ?? ''),
    tenantId: String(value.tenantId ?? ''),
    clientId: String(value.clientId ?? ''),
    serviceId: String(value.serviceId ?? ''),
    preferredProfessionalId:
      value.preferredProfessionalId == null ? null : String(value.preferredProfessionalId),
    preferredDate: value.preferredDate == null ? null : String(value.preferredDate),
    timeWindowStart: value.timeWindowStart == null ? null : String(value.timeWindowStart),
    timeWindowEnd: value.timeWindowEnd == null ? null : String(value.timeWindowEnd),
    status: String(value.status ?? 'WAITING'),
    notes: value.notes == null ? null : String(value.notes),
    createdAt: String(value.createdAt ?? ''),
    client: client ?? undefined,
    service: service ?? undefined,
  };
}

export const useWaitlist = () =>
  useQuery<WaitlistEntry[]>({
    queryKey: ['waitlist'],
    queryFn: async () => {
      const response = await api.get<unknown[]>('/appointments/waitlist');
      return Array.isArray(response) ? response.map(normalizeWaitlistEntry) : [];
    },
  });

export const useWaitlistCandidates = (date?: string, serviceId?: string) =>
  useQuery<WaitlistEntry[]>({
    queryKey: ['waitlist', 'candidates', date, serviceId],
    enabled: Boolean(date),
    queryFn: async () => {
      const response = await api.get<unknown[]>('/appointments/waitlist/candidates', {
        params: {
          ...(date ? { date } : {}),
          ...(serviceId ? { serviceId } : {}),
        },
      });
      return Array.isArray(response) ? response.map(normalizeWaitlistEntry) : [];
    },
  });

export const useCreateWaitlistEntry = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: CreateWaitlistEntryDto) =>
      normalizeWaitlistEntry(await api.post('/appointments/waitlist', data)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['waitlist'] });
    },
  });
};

export const useDeleteWaitlistEntry = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      normalizeWaitlistEntry(await api.delete(`/appointments/waitlist/${id}`)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['waitlist'] });
    },
  });
};

export const useBookWaitlistEntry = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, scheduledAt }: { id: string; scheduledAt: string }) => {
      const response = await api.post<{ appointment?: unknown }>(
        `/appointments/waitlist/${id}/book`,
        { scheduledAt },
      );

      return {
        appointment: normalizeAppointment(response.appointment ?? {}),
      };
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['appointments'] });
      queryClient.invalidateQueries({ queryKey: ['waitlist'] });
      queryClient.invalidateQueries({ queryKey: ['reports-overview'] });
    },
  });
};
