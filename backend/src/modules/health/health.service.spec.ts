import { ServiceUnavailableException } from '@nestjs/common';
import { HealthService } from './health.service';

describe('HealthService', () => {
  const prisma = {
    $queryRaw: jest.fn(),
  };

  let service: HealthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new HealthService(prisma as never);
  });

  it('reports readiness when the database responds', async () => {
    prisma.$queryRaw.mockResolvedValue([{ result: 1 }]);

    const result = await service.getReadiness();

    expect(result).toMatchObject({
      status: 'ok',
      mode: 'ready',
      database: 'up',
    });
  });

  it('does not expose database connection details in readiness errors', async () => {
    prisma.$queryRaw.mockRejectedValue(
      new Error('Access denied for user secret-user at db.internal:4000'),
    );

    let thrown: unknown;
    try {
      await service.getReadiness();
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ServiceUnavailableException);
    if (thrown instanceof ServiceUnavailableException) {
      const response = thrown.getResponse();
      expect(response).toMatchObject({
        status: 'error',
        database: 'down',
        message: 'Database unavailable',
      });
      expect(JSON.stringify(response)).not.toContain('secret-user');
    }
  });
});
