import { ForbiddenException } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { REFRESH_TOKEN_COOKIE_NAME } from './auth.constants';

describe('AuthController refresh token transport', () => {
  it('returns tokens to the native mobile client for secure device storage', async () => {
    const mobileSession = {
      accessToken: 'mobile-access-token',
      refreshToken: 'mobile-refresh-token',
      tokenType: 'Bearer' as const,
      expiresIn: '15m',
      refreshExpiresIn: '7d',
      user: { id: 'user-1', email: 'client@example.test' },
    };
    const authService = {
      login: jest.fn().mockResolvedValue(mobileSession),
    };
    const controller = new AuthController(authService as never, { get: jest.fn() } as never);

    const result = await controller.mobileLogin({} as never);

    expect(result).toEqual(mobileSession);
  });

  it('rotates mobile refresh tokens only when the body supplies a refresh token', async () => {
    const rotatedSession = {
      accessToken: 'rotated-access-token',
      refreshToken: 'rotated-refresh-token',
      tokenType: 'Bearer' as const,
      expiresIn: '15m',
      refreshExpiresIn: '7d',
      user: { id: 'user-1', email: 'client@example.test' },
    };
    const authService = {
      refresh: jest.fn().mockResolvedValue(rotatedSession),
    };
    const controller = new AuthController(authService as never, { get: jest.fn() } as never);

    const result = await controller.mobileRefresh({ refreshToken: 'current-refresh-token' });

    expect(authService.refresh).toHaveBeenCalledWith({
      refreshToken: 'current-refresh-token',
    });
    expect(result).toEqual(rotatedSession);
  });

  it('sets refresh token only in an HttpOnly cookie, not in the JSON response', async () => {
    const authService = {
      login: jest.fn().mockResolvedValue({
        accessToken: 'short-lived-access-token',
        refreshToken: 'long-lived-refresh-token',
        tokenType: 'Bearer',
        expiresIn: '15m',
        refreshExpiresIn: '7d',
        user: { id: 'user-1', email: 'artur@example.test' },
      }),
      getRefreshTokenMaxAgeMs: jest.fn().mockReturnValue(7 * 24 * 60 * 60 * 1000),
    };
    const configService = {
      get: jest.fn().mockReturnValue('production'),
    };
    const response = {
      cookie: jest.fn(),
    };
    const controller = new AuthController(authService as never, configService as never);

    const result = await controller.login({} as never, response as never);

    expect(result).toEqual({
      accessToken: 'short-lived-access-token',
      tokenType: 'Bearer',
      expiresIn: '15m',
      refreshExpiresIn: '7d',
      user: { id: 'user-1', email: 'artur@example.test' },
    });
    expect(result).not.toHaveProperty('refreshToken');
    expect(response.cookie).toHaveBeenCalledWith(
      REFRESH_TOKEN_COOKIE_NAME,
      'long-lived-refresh-token',
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: 'none' }),
    );
  });

  it('accepts refresh only from a configured production origin and rotates the HttpOnly cookie', async () => {
    const previousOrigins = process.env.CORS_ORIGINS;
    process.env.CORS_ORIGINS = 'https://barbearia.example.test';
    const authService = {
      refresh: jest.fn().mockResolvedValue({
        accessToken: 'new-access-token',
        refreshToken: 'new-refresh-token',
        tokenType: 'Bearer',
        expiresIn: '15m',
        refreshExpiresIn: '7d',
      }),
      getRefreshTokenMaxAgeMs: jest.fn().mockReturnValue(7 * 24 * 60 * 60 * 1000),
    };
    const response = { cookie: jest.fn() };
    const controller = new AuthController(
      authService as never,
      { get: jest.fn().mockReturnValue('production') } as never,
    );

    try {
      const result = await controller.refresh(
        {
          headers: { origin: 'https://barbearia.example.test' },
          cookies: { [REFRESH_TOKEN_COOKIE_NAME]: 'current-refresh-token' },
        } as never,
        {} as never,
        response as never,
      );

      expect(authService.refresh).toHaveBeenCalledWith({ refreshToken: 'current-refresh-token' });
      expect(response.cookie).toHaveBeenCalledWith(
        REFRESH_TOKEN_COOKIE_NAME,
        'new-refresh-token',
        expect.objectContaining({ httpOnly: true, secure: true, sameSite: 'none' }),
      );
      expect(result).not.toHaveProperty('refreshToken');
    } finally {
      if (previousOrigins === undefined) {
        delete process.env.CORS_ORIGINS;
      } else {
        process.env.CORS_ORIGINS = previousOrigins;
      }
    }
  });

  it('rejects production refresh requests from an untrusted origin before rotating tokens', async () => {
    const previousOrigins = process.env.CORS_ORIGINS;
    process.env.CORS_ORIGINS = 'https://barbearia.example.test';
    const authService = { refresh: jest.fn() };
    const controller = new AuthController(
      authService as never,
      { get: jest.fn().mockReturnValue('production') } as never,
    );

    try {
      await expect(controller.refresh(
        {
          headers: { origin: 'https://attacker.example.test' },
          cookies: { [REFRESH_TOKEN_COOKIE_NAME]: 'stolen-token' },
        } as never,
        {} as never,
        { cookie: jest.fn() } as never,
      )).rejects.toBeInstanceOf(ForbiddenException);

      expect(authService.refresh).not.toHaveBeenCalled();
    } finally {
      if (previousOrigins === undefined) {
        delete process.env.CORS_ORIGINS;
      } else {
        process.env.CORS_ORIGINS = previousOrigins;
      }
    }
  });
});
