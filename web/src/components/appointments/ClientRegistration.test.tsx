import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import ClientRegistration from '@/pages/auth/cadastro-cliente';
import { api } from '@/lib/api/client';
import { DEFAULT_TENANT_SUBDOMAIN } from '@/lib/auth/tenant';

jest.mock('@/lib/api/client', () => ({ api: { post: jest.fn() } }));
const post = jest.mocked(api.post);

beforeEach(() => jest.resetAllMocks());

function fillForm(confirmation: string) {
  render(<ClientRegistration />);
  fireEvent.change(screen.getByLabelText('Nome', { exact: false }), { target: { value: 'Cliente QA' } });
  fireEvent.change(screen.getByLabelText('E-mail', { exact: false }), { target: { value: 'cliente@example.invalid' } });
  fireEvent.change(screen.getByLabelText(/^Senha/), { target: { value: 'synthetic-pass' } });
  fireEvent.change(screen.getByLabelText(/Confirmar senha/), { target: { value: confirmation } });
  fireEvent.click(screen.getByRole('button', { name: 'Criar minha conta' }));
}

test('usa cadastro de cliente e oferece login só após retorno da API', async () => {
  post.mockResolvedValue({ id: 'cliente-qa' });
  fillForm('synthetic-pass');
  expect(await screen.findByText('Conta criada. Entre para acessar a agenda.')).toBeInTheDocument();
  expect(post).toHaveBeenCalledWith('/auth/register', {
    tenantSubdomain: DEFAULT_TENANT_SUBDOMAIN,
    name: 'Cliente QA', email: 'cliente@example.invalid', password: 'synthetic-pass',
  });
});

test('não envia o cadastro com senhas diferentes', () => {
  fillForm('senha-diferente');
  expect(screen.getByText('As senhas precisam ser iguais.')).toBeInTheDocument();
  expect(post).not.toHaveBeenCalled();
});
