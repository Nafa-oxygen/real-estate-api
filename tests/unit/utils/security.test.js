'use strict';

const jwt = require('jsonwebtoken');
const { PasswordHasher, TokenService } = require('../../../src/utils/security');
const { UnauthorizedError } = require('../../../src/utils/errors');

const authConfig = {
  jwtSecret: 'unit-test-secret-with-at-least-32-characters',
  jwtExpiresIn: '1h',
  jwtIssuer: 'test',
};

describe('PasswordHasher', () => {
  test('hashes with bcrypt and verifies passwords', async () => {
    const hasher = new PasswordHasher(4);
    const hash = await hasher.hash('Secret123');
    expect(hash).toMatch(/^\$2[aby]\$04\$/);
    expect(hash).not.toContain('Secret123');
    await expect(hasher.compare('Secret123', hash)).resolves.toBe(true);
    await expect(hasher.compare('wrong', hash)).resolves.toBe(false);
  });
});

describe('TokenService', () => {
  const tokens = new TokenService(authConfig);

  test('signs a token with subject and role and verifies it', () => {
    const token = tokens.sign({ id: 42, role: 'admin' });
    const payload = tokens.verify(token);
    expect(payload.sub).toBe('42');
    expect(payload.role).toBe('admin');
    expect(payload.iss).toBe('test');
  });

  test('rejects tampered tokens', () => {
    const token = jwt.sign({ role: 'admin' }, 'another-secret-another-secret-123', {
      subject: '1',
      issuer: 'test',
    });
    expect(() => tokens.verify(token)).toThrow(UnauthorizedError);
    expect(() => tokens.verify('not-a-token')).toThrow('Invalid token');
  });

  test('rejects expired tokens with a clear message', () => {
    const expired = jwt.sign(
      { role: 'user', exp: Math.floor(Date.now() / 1000) - 10 },
      authConfig.jwtSecret,
      {
        subject: '1',
        issuer: 'test',
      },
    );
    expect(() => tokens.verify(expired)).toThrow('Token has expired');
  });
});
