import assert from 'node:assert/strict';
import { assertPostgresQaTarget } from '../src/common/config/postgres-qa-target.ts';

const hosted = 'postgresql://qa:synthetic@ep-bold-sea-b62675to.c-2.sa-east-1.aws.neon.tech/arthur_ficticio?sslmode=require&sslaccept=strict';
const env = { NODE_ENV: 'development', ARTHUR_POSTGRES_QA: '1', DATABASE_URL: hosted };
const local = { ...env, NODE_ENV: 'test', DATABASE_URL: 'postgresql://qa:synthetic@127.0.0.1:55432/arthur_postgres_disposable_qa?sslmode=disable' };
assert.doesNotThrow(() => assertPostgresQaTarget(env));
assert.doesNotThrow(() => assertPostgresQaTarget(local));
for (const invalid of [
  { ...env, NODE_ENV: 'production' },
  { ...env, ARTHUR_POSTGRES_QA: undefined },
  { ...env, DATABASE_URL: hosted.replace('postgresql', 'mysql') },
  { ...env, DATABASE_URL: hosted.replace(/@[^/]+/, '@other.invalid') },
  { ...env, DATABASE_URL: hosted.replace('arthur_ficticio', 'outro_banco') },
  { ...env, DATABASE_URL: hosted.replace('strict', 'accept_invalid_certs') },
  { ...env, DATABASE_URL: hosted.replace('require', 'prefer') },
  { ...env, DATABASE_URL: hosted + '&host=%2Ftmp%2Fsocket' },
  { ...env, DATABASE_URL: hosted + '&sslmode=disable' },
  { ...env, DATABASE_URL: hosted + '&schema=other' },
  { ...env, DATABASE_URL: 'não é uma URL' },
  { ...local, HOST: '0.0.0.0' },
  { ...local, NODE_ENV: 'development' },
  { ...env, MERCADO_PAGO_ACCESS_TOKEN: 'fake-but-must-reject' },
  { ...env, FIREBASE_SERVICE_ACCOUNT_JSON: '{}' },
]) {
  assert.throws(() => assertPostgresQaTarget(invalid));
}
console.log('PASS: 2 destinos QA aceitos e 15 destinos/configurações recusados.');
