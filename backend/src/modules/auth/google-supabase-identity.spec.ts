import { NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { googleQaIsEnabled, verifyGoogleQaIdentity } from './google-supabase-identity';

const issuer = 'https://ubwpolbibgndwljkpqjk.supabase.co/auth/v1';
const sub = 'fb027ddc-ff88-48a2-9769-938ed1c91962';
const env = { ARTHUR_GOOGLE_QA: '1', ARTHUR_POSTGRES_QA: '1', ARTHUR_GOOGLE_QA_PUBLISHABLE_KEY: 'sb_publishable_test_only' };
const now = Math.floor(Date.now()/1000);
const claims = { iss: issuer, aud: 'authenticated', sub, exp: now+300, amr: [{method:'oauth', timestamp:now}] };
const googleUser = { id: sub, email_confirmed_at: '2030-01-01T00:00:00Z', identities: [{provider:'google'}] };
const fakeToken = (overrides: object = {}) => 'e30.' + Buffer.from(JSON.stringify({...claims,...overrides})).toString('base64url') + '.fixturesignature';
const mockApi = (data: object = googleUser, status = 200) =>
  jest.fn(async () => new Response(JSON.stringify(data), {status}));

describe('Arthur Google QA verification', () => {
  it('requires remote token validation against the configured Supabase project', async () => {
    const api = mockApi();
    const input = fakeToken();
    await expect(verifyGoogleQaIdentity(input, env, api)).resolves.toBe(sub);
    expect(api).toHaveBeenCalledWith(issuer+'/user', expect.objectContaining({
      redirect:'error', headers:{apikey:env.ARTHUR_GOOGLE_QA_PUBLISHABLE_KEY,Authorization:'Bearer '+input},
    }));
  });

  it('leaves production and unconfigured preview closed before network calls', async () => {
    const api = mockApi();
    await expect(verifyGoogleQaIdentity(fakeToken(), {...env, ARTHUR_POSTGRES_CUTOVER:'live'}, api))
      .rejects.toBeInstanceOf(NotFoundException);
    await expect(verifyGoogleQaIdentity(fakeToken(), {}, api)).rejects.toBeInstanceOf(NotFoundException);
    expect(api).not.toHaveBeenCalled();
  });

  it('opens only the hosted rehearsal with its exact synthetic database and restricted role', () => {
    const host = 'ep-bold-sea-b62675to.c-2.sa-east-1.aws.neon.tech';
    const rehearsal = {
      ...env, NODE_ENV:'production', ARTHUR_POSTGRES_CUTOVER:'rehearsal',
      ARTHUR_POSTGRES_EXPECTED_HOST:host, ARTHUR_POSTGRES_EXPECTED_DATABASE:'arthur_ficticio',
      ARTHUR_POSTGRES_URL:'postgres://arthur_render_preview_qa:fixture-only@'+host+'/arthur_ficticio',
    };
    expect(googleQaIsEnabled(rehearsal)).toBe(true);
    expect(googleQaIsEnabled({...rehearsal, ARTHUR_POSTGRES_CUTOVER:'live'})).toBe(false);
    expect(googleQaIsEnabled({...rehearsal, ARTHUR_POSTGRES_EXPECTED_DATABASE:'arthur_migracao'})).toBe(false);
    expect(googleQaIsEnabled({...rehearsal, ARTHUR_POSTGRES_URL:rehearsal.ARTHUR_POSTGRES_URL.replace('arthur_render_preview_qa','owner')})).toBe(false);
    expect(googleQaIsEnabled({...rehearsal, ARTHUR_POSTGRES_URL:rehearsal.ARTHUR_POSTGRES_URL.replace('/arthur_ficticio','/arthur_migracao')})).toBe(false);
    expect(googleQaIsEnabled({...rehearsal, ARTHUR_POSTGRES_EXPECTED_HOST:'different.neon.tech'})).toBe(false);
  });

  it.each([
    { iss:'https://unrelated.supabase.co/auth/v1' }, { aud:'anon' },
    { sub:'other' }, { exp:now-5 }, { amr:[{method:'password',timestamp:now}] },
    { amr:[{method:'oauth',timestamp:now-800}] },
  ])('rejects foreign, expired, stale or non-OAuth token claims: %j', async overrides => {
    await expect(verifyGoogleQaIdentity(fakeToken(overrides), env, mockApi()))
      .rejects.toBeInstanceOf(UnauthorizedException);
  });

  it.each([
    { email_confirmed_at:null },
    { identities:[{provider:'email'}] },
    { identities:[{provider:'google'},{provider:'other'}] },
  ])('rejects unconfirmed or non-Google identities: %j', async changes => {
    await expect(verifyGoogleQaIdentity(fakeToken(),env,mockApi({...googleUser,...changes})))
      .rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects an unverified JWT without fallback, and fails closed when Supabase is unavailable', async () => {
    await expect(verifyGoogleQaIdentity(fakeToken(),env,mockApi({},401)))
      .rejects.toBeInstanceOf(UnauthorizedException);
    await expect(verifyGoogleQaIdentity(fakeToken(),env,mockApi({},503)))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
