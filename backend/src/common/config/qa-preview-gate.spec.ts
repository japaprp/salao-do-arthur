import { previewGate } from './qa-preview-gate';
const token = 'a'.repeat(64);
function invoke(path: string, method: string, header?: string) {
  const request = { path, method, get: () => header };
  const response = { set: jest.fn().mockReturnThis(), status: jest.fn().mockReturnThis(),
    json: jest.fn(), sendStatus: jest.fn() };
  const next = jest.fn();
  previewGate(token)(request as never, response as never, next);
  return { response, next };
}
describe('Arthur preview access', () => {
  it('refuses to initialize without an isolated token', () => {
    expect(() => previewGate('')).toThrow();
  });
  it.each(['/api/appointments/mine', '/api/auth/login', '/api/health/ready?other=1'])
      ('blocks application path without the token: %s', path => {
    const { response, next } = invoke(path, 'GET');
    expect(response.sendStatus).toHaveBeenCalledWith(404);
    expect(next).not.toHaveBeenCalled();
  });
  it('exposes only generic liveness to probe', () => {
    const { response,next } = invoke('/api/health/ready','GET');
    expect(response.json).toHaveBeenCalledWith({ status:'preview-running' });
    expect(next).not.toHaveBeenCalled();
  });
  it('allows an authorized request but rejects an incorrect token', () => {
    expect(invoke('/api/health/ready','GET',token).next).toHaveBeenCalledTimes(1);
    expect(invoke('/api/auth/login','POST','b'.repeat(64)).next).not.toHaveBeenCalled();
  });
});
