import { useState, type FormEvent } from 'react';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import Card from '@/components/ui/Card';
import { formatCurrency } from '@/lib/formatters/appointments';
import {
  calculateCutPlan, emptyCutPlan, exampleCutPlan, type CutPlanInput,
} from '@/lib/finance/cut-planner';

const fields: Array<[keyof CutPlanInput, string, boolean?]> = [
  ['price', 'Preço por corte (R$)', true],
  ['commission', 'Comissão sobre o preço (%)'],
  ['materials', 'Material por corte (R$)'],
  ['fees', 'Taxas e impostos por corte (R$)'],
  ['fixedCosts', 'Custos fixos do mês (R$)', true],
  ['ownerPay', 'Retirada mensal do dono (R$)'],
  ['days', 'Dias de trabalho no mês', true],
  ['investment', 'Investimento a recuperar (R$)'],
  ['months', 'Prazo para recuperar (meses)'],
];

export function CutPlanner() {
  const [input, setInput] = useState(emptyCutPlan);
  const [result, setResult] = useState<ReturnType<typeof calculateCutPlan> | null>(null);
  const calculate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setResult(calculateCutPlan(input));
  };
  return (
    <Card title="Conta por corte" subtitle="Simule a sobra por serviço e a meta de atendimentos.">
      <Stack spacing={2}>
        <Alert severity="info">
          Simulação: não registra lançamentos, não altera o caixa e não salva os valores.
        </Alert>
        <Typography variant="body2" color="text.secondary">
          Some aluguel, contas e salários fixos no custo mensal. Não inclua ali a comissão,
          os materiais por corte nem a retirada do dono, para evitar contar duas vezes.
        </Typography>
        <Box component="form" onSubmit={calculate} noValidate>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' } }}>
            {fields.map(([key, label, required]) => (
              <TextField
                key={key}
                id={`cut-planner-${key}`}
                label={label}
                required={required}
                value={input[key]}
                inputProps={{ inputMode: key === 'days' || key === 'months' ? 'numeric' : 'decimal', maxLength: 12 }}
                onChange={event => {
                  setInput(previous => ({ ...previous, [key]: event.target.value }));
                  setResult(null);
                }}
              />
            ))}
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mt: 2 }}>
            <Button type="submit" variant="contained">Calcular meta</Button>
            <Button type="button" onClick={() => { setInput(exampleCutPlan); setResult(calculateCutPlan(exampleCutPlan)); }}>
              Carregar exemplo ilustrativo
            </Button>
            <Button type="button" onClick={() => { setInput(emptyCutPlan); setResult(null); }}>Limpar</Button>
          </Stack>
        </Box>
        <Box aria-live="polite">
          {result?.status === 'invalid' && (
            <Alert severity="warning">
              Informe preço maior que zero, custos fixos (use 0 se não houver) e 1 a 31 dias de trabalho.
              Use valores sem separador de milhar, até duas casas decimais e comissão de 0 a 100%.
              Se houver investimento, informe um prazo inteiro de 1 a 999 meses.
            </Alert>
          )}
          {result?.status === 'no-margin' && (
            <Alert severity="warning">
              Sobra por corte: {formatCurrency(result.remainingPerCut / 100)}.
              Com margem zero ou negativa, aumentar o número de cortes não cobre os custos.
            </Alert>
          )}
          {result?.status === 'ready' && (
            <Stack spacing={1}>
              <Typography variant="h6" component="h3">
                Sobra por corte: {formatCurrency(result.remainingPerCut / 100)}
              </Typography>
              <Typography variant="body2">
                Comissão por corte: {formatCurrency(result.commissionPerCut / 100)}
              </Typography>
              <Typography>Cobrir os custos fixos: {result.operating.perDay} cortes/dia ({result.operating.perMonth} no mês).</Typography>
              <Typography>Com a retirada do dono: {result.withOwnerPay.perDay} cortes/dia ({result.withOwnerPay.perMonth} no mês).</Typography>
              {result.withInvestment && (
                <Typography>
                  Com recuperação do investimento: {result.withInvestment.perDay} cortes/dia ({result.withInvestment.perMonth} no mês),
                  reservando {formatCurrency(result.investmentPerMonth / 100)} por mês.
                </Typography>
              )}
              <Typography variant="body2" color="text.secondary">
                A meta diária é arredondada para cima e considera o mesmo preço e custo em todos os cortes.
              </Typography>
            </Stack>
          )}
        </Box>
      </Stack>
    </Card>
  );
}
