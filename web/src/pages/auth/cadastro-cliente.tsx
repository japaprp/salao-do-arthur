import { FormEvent, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { Alert, Button, Container, Paper, Stack, TextField, Typography } from '@mui/material';
import { isAxiosError } from 'axios';
import { api } from '@/lib/api/client';
import { DEFAULT_TENANT_SUBDOMAIN } from '@/lib/auth/tenant';

export default function ClientRegistration() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(false);
  const [message, setMessage] = useState('');

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || created) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get('name') ?? '').trim();
    const email = String(data.get('email') ?? '').trim();
    const password = String(data.get('password') ?? '');
    if (!name || !email || password.length < 8) {
      setMessage('Informe seu nome, e-mail e uma senha de pelo menos 8 caracteres.');
      return;
    }
    if (password !== data.get('confirmation')) {
      setMessage('As senhas precisam ser iguais.');
      return;
    }
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await api.post('/auth/register', { tenantSubdomain: DEFAULT_TENANT_SUBDOMAIN, name, email, password });
      form.reset();
      setCreated(true);
    } catch (error) {
      setMessage(isAxiosError(error) && error.response?.status === 409
        ? 'Não foi possível criar uma nova conta com esse e-mail. Se já se cadastrou, entre na sua conta.'
        : 'Não foi possível confirmar o cadastro agora. Se a conta já tiver sido criada, tente entrar.');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  return (
    <Container component="main" maxWidth="sm" sx={{ py: 5 }}>
      <Head><title>Cadastro de cliente | Barbearia do Artur</title></Head>
      <Paper sx={{ p: { xs: 2, sm: 4 } }}>
        <Stack spacing={2}>
          <Typography component="h1" variant="h4">Criar conta de cliente</Typography>
          <Typography color="text.secondary">Use sua conta para marcar e acompanhar horários na barbearia.</Typography>
          {created ? <Alert severity="success">Conta criada. Entre para acessar a agenda.</Alert> : (
            <Stack component="form" spacing={2} onSubmit={createAccount}>
              {message && <Alert severity="warning">{message}</Alert>}
              <TextField label="Nome" name="name" autoComplete="name" required disabled={busy} />
              <TextField label="E-mail" name="email" type="email" autoComplete="email" required disabled={busy} />
              <TextField label="Senha" name="password" type="password" autoComplete="new-password"
                required inputProps={{ minLength: 8 }} disabled={busy} />
              <TextField label="Confirmar senha" name="confirmation" type="password"
                autoComplete="new-password" required inputProps={{ minLength: 8 }} disabled={busy} />
              <Button type="submit" variant="contained" disabled={busy}>
                {busy ? 'Criando conta...' : 'Criar minha conta'}
              </Button>
            </Stack>
          )}
          <Button component={Link} href="/auth/login" variant={created ? 'contained' : 'text'}>Ir para o login</Button>
        </Stack>
      </Paper>
    </Container>
  );
}
