import type { NextFunction, Request, Response } from 'express';
import { cutoverConnection, cutoverGate, cutoverScope, validateCutoverStartup } from './postgres-cutover';

const fake = 'postgresql://arthur_app_cutover:test-only@ep-fixture-target-not-real.c-2.sa-east-1.aws.neon.tech/arthur_fixture_db';
const expected = {
  ARTHUR_POSTGRES_EXPECTED_HOST: 'ep-fixture-target-not-real.c-2.sa-east-1.aws.neon.tech',
  ARTHUR_POSTGRES_EXPECTED_DATABASE: 'arthur_fixture_db',
};
describe('PostgreSQL cutover safety', () => {
  it('requires explicit production scope', () => {
    expect(cutoverScope({ NODE_ENV: 'test' })).toBeUndefined();
    expect(() => cutoverScope({ NODE_ENV: 'test', ARTHUR_POSTGRES_CUTOVER: 'live' })).toThrow();
    expect(() => cutoverScope({ NODE_ENV: 'production', ARTHUR_POSTGRES_CUTOVER: 'wrong' })).toThrow();
    expect(cutoverScope({ NODE_ENV: 'production', ARTHUR_POSTGRES_CUTOVER: 'live' })).toBe('live');
  });
  it('rejects the old snapshot, QA/live mixup, non-application role and alternate db or port', () => {
    for (const v of [
      fake.replace('ep-fixture-target-not-real','ep-older-fixture-not-real'),
      fake.replace('arthur_app_cutover','admin'),
      fake.replace('/arthur_fixture_db','/other'),
      fake.replace('.tech/', '.tech:9999/'),
      fake.replace('postgresql:', 'mysql:'),
    ]) expect(() => cutoverConnection({ ...expected, ARTHUR_POSTGRES_URL: v }, 'live')).toThrow();
    expect(() => cutoverConnection({ ...expected, ARTHUR_POSTGRES_EXPECTED_DATABASE: 'arthur_fixture_rehearsal', DATABASE_URL: fake }, 'rehearsal')).toThrow();
    expect(() => cutoverConnection({ DATABASE_URL: fake }, 'live')).toThrow();
  });
  it('never forwards DSN parameters that could override enforced TLS', () => {
    expect(cutoverConnection({ ...expected, ARTHUR_POSTGRES_URL: fake + '?sslmode=disable&host=invalid' }, 'live')).toBe(fake);
  });
  it('uses a separate live URL so the original MySQL settings remain intact', () => {
    const old = 'mysql://fixture:fixture@localhost/fixture';
    expect(cutoverConnection({ ...expected, DATABASE_URL: old, ARTHUR_POSTGRES_URL: fake }, 'live')).toBe(fake);
    expect(() => cutoverConnection({ ...expected, DATABASE_URL: fake }, 'live')).toThrow();
  });
  it('never allows payment and push credentials in the rehearsal scope', () => {
    const env={ ...expected, DATABASE_URL: fake, NODE_ENV: 'production', ARTHUR_POSTGRES_CUTOVER: 'rehearsal' };
    expect(validateCutoverStartup(env)).toBe('rehearsal');
    expect(() => validateCutoverStartup({ ...env, MERCADO_PAGO_ACCESS_TOKEN: 'fixture' })).toThrow();
    expect(() => validateCutoverStartup({ ...env, FIREBASE_SERVICE_ACCOUNT_JSON: 'fixture' })).toThrow();
  });
  function invoke(active: () => Promise<boolean>, method: string, path: string) {
    const request = { method, path } as Request;
    const response = { set: jest.fn().mockReturnThis(), status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();
    return { run: cutoverGate(active)(request,response as unknown as Response,next as NextFunction),
             response,next };
  }
  it.each([
    ['GET','/api/appointments/mine'], ['POST','/api/auth/login'],
    ['POST','/api/payments/webhook'], ['PATCH','/api/appointments/123'],
    ['POST','/api/health/ready'], ['GET','/api/health/ready/extra'],
    ['GET','/api/health/Ready'], ['OPTIONS','/api/appointments'],
  ])('blocks %s %s in maintenance', async (method,path) => {
    const x=invoke(async () => false,method,path); await x.run;
    expect(x.next).not.toHaveBeenCalled(); expect(x.response.status).toHaveBeenCalledWith(503);
  });
  it('allows exact health probes but no business routes when control lookup fails', async () => {
    const down = jest.fn(async () => { throw new Error('no db'); });
    const a=invoke(down,'GET','/api/health/ready'); await a.run;
    expect(a.next).toHaveBeenCalled(); expect(down).not.toHaveBeenCalled();
    const b=invoke(down,'GET','/api/services/active'); await b.run;
    expect(b.next).not.toHaveBeenCalled(); expect(b.response.status).toHaveBeenCalledWith(503);
  });
  it('hands through after opening and never caches an active result', async () => {
    let active=true;
    const state=async () => active;
    const a=invoke(state,'POST','/api/appointments/book'); await a.run;
    expect(a.next).toHaveBeenCalled();
    active=false;
    const b=invoke(state,'POST','/api/appointments/book'); await b.run;
    expect(b.next).not.toHaveBeenCalled();
  });
});
