import '@testing-library/jest-dom';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import FinancePage from '../../pages/finance';

jest.mock('@/components/layout/Layout', () => ({ __esModule: true, default: ({ children }: React.PropsWithChildren) => children }));
jest.mock('@/hooks/useFinance', () => ({
  useFinanceOverview: () => ({ data: { summary: { revenue: 42 }, recentTransactions: [] } }),
  useCreateFinanceTransaction: () => ({ isPending: false, mutateAsync: mockFinanceWrite }),
}));
let mockFinanceWrite: jest.Mock;
let mockRole = 'OWNER';
const mockPush = jest.fn();
jest.mock('next/router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: Boolean(mockRole), isLoading: false, user: mockRole ? { id: 'qa', role: mockRole } : null }),
}));
beforeEach(() => {
  mockRole = 'OWNER';
  mockPush.mockClear();
  mockFinanceWrite = jest.fn();
});

test('separates the example, editable scenario and clear action from recorded amounts', () => {
  render(<FinancePage />);
  expect(screen.getByRole('tabpanel', { name: /resumo financeiro/i })).toBeVisible();
  expect(screen.getByText(/dinheiro disponível no caixa/i)).toBeVisible();
  fireEvent.click(screen.getByRole('tab', { name: /conta por corte/i }));
  expect(screen.queryByRole('tabpanel', { name: /resumo financeiro/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /carregar exemplo/i }));
  expect(screen.getByText(/custos fixos: 10 cortes\/dia/)).toBeVisible();
  expect(screen.getByText(/retirada do dono: 17 cortes\/dia/)).toBeVisible();
  expect(screen.getByText(/investimento: 30 cortes\/dia/)).toBeVisible();
  fireEvent.change(screen.getByLabelText(/dias de trabalho/i), { target: { value: '0' } });
  expect(screen.queryByText(/custos fixos: 10 cortes/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Calcular meta' }));
  expect(screen.getByText(/1 a 31 dias/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Limpar' }));
  expect(screen.getByLabelText(/dias de trabalho/i)).toHaveValue('');
  expect(mockFinanceWrite).not.toHaveBeenCalled();
});

test.each(['RECEPTION', 'MANAGER', 'CLIENT', ''])('keeps the planner away from role %s', role => {
  mockRole = role;
  render(<FinancePage />);
  expect(screen.queryByRole('tab', { name: /conta por corte/i })).not.toBeInTheDocument();
});
