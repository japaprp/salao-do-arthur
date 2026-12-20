import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';

export function previewGate(configuredToken: string | undefined): RequestHandler {
  if (!configuredToken || !/^[a-f0-9]{64}$/.test(configuredToken)) {
    throw new Error('A prévia exige um token de acesso exclusivo configurado no cofre.');
  }
  const expected = Buffer.from(configuredToken, 'ascii');
  return (request, response, next): void => {
    const header = request.get('x-arthur-qa-access');
    if (!header || !/^[a-f0-9]{64}$/.test(header) ||
        !timingSafeEqual(Buffer.from(header, 'ascii'), expected)) {
      if (request.method === 'GET' && request.path === '/api/health/ready') {
        // Render may probe reachability without a credential. Do not expose
        // any API data; full database readiness is checked with the QA token.
        response.set('Cache-Control', 'no-store').status(200).json({ status: 'preview-running' });
        return;
      }
      response.set('Cache-Control', 'no-store').sendStatus(404);
      return;
    }
    next();
  };
}
