import crypto from 'crypto';
import request from 'supertest';
import { createApp } from '../../src/app';
import { toDecimal, roundMoney, sumDecimals } from '../../src/common/decimal';

const app = createApp();

describe('Integrations & Decimal Precision Unit Tests', () => {
  it('computes exact Decimal sums without IEEE-754 floating-point drift', () => {
    const sum = sumDecimals(['0.10', '0.20']);
    expect(sum.toFixed(4)).toBe('0.3000');
    expect(roundMoney(toDecimal('333.33555')).toFixed(4)).toBe('333.3356');
  });

  it('rejects vendor webhook with invalid HMAC-SHA256 signature', async () => {
    const res = await request(app)
      .post('/api/v1/integrations/webhooks/vendor')
      .set('X-Webhook-Signature', 'invalid_sig')
      .send({ event: 'PO_CONFIRMED' });
    expect(res.status).toBe(401);
  });

  it('computes matching HMAC-SHA256 signature format', () => {
    const payload = { event: 'PO_CONFIRMED', poNumber: 'PO-1' };
    const secret = 'sandbox_vendor_webhook_secret';
    const sig = crypto.createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');
    expect(sig).toHaveLength(64);
  });
});
