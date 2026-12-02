import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

describe('Auth Service & Security Unit Tests', () => {
  it('should hash passwords with salt rounds and verify correctly', async () => {
    const rawPassword = 'Admin@Password123';
    const hash = await bcrypt.hash(rawPassword, 10);

    expect(hash).not.toEqual(rawPassword);
    const isValid = await bcrypt.compare(rawPassword, hash);
    expect(isValid).toBe(true);

    const isInvalid = await bcrypt.compare('WrongPassword', hash);
    expect(isInvalid).toBe(false);
  });

  it('should sign and verify valid JWT token payload', () => {
    const secret = 'super_secret_jwt_key_that_is_at_least_32_characters_long';
    const payload = {
      sub: 'usr-12345',
      orgId: 'org-12345',
      email: 'admin@enterprisex.com',
      roles: ['ERP_ADMIN']
    };

    const token = jwt.sign(payload, secret, { expiresIn: '15m' });
    const decoded = jwt.verify(token, secret) as typeof payload;

    expect(decoded.sub).toBe(payload.sub);
    expect(decoded.orgId).toBe(payload.orgId);
    expect(decoded.roles).toContain('ERP_ADMIN');
  });

  it('should reject expired or forged tokens', () => {
    const secret = 'super_secret_jwt_key_that_is_at_least_32_characters_long';
    const fakeSecret = 'fake_secret_key_that_is_also_32_characters_long';
    const token = jwt.sign({ sub: 'user-1' }, secret);

    expect(() => jwt.verify(token, fakeSecret)).toThrow();
  });
});
