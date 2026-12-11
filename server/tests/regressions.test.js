import test from 'node:test';
import assert from 'node:assert/strict';
import { rateLimit } from '../src/rate-limit.js';
import { consumeDevResumeUsage, deleteDevUserData, getDevUsage, listDevResumeOptimizations, saveDevResumeOptimization } from '../src/dev-store.js';
import { optimizeSchema } from '../src/routes.js';
import { config, planLimits, smsConfigStatus } from '../src/config.js';
import { normalizeAuthInput } from '../src/auth.js';
import { deliverSmsCode, storeVerificationCode, verifyCode } from '../src/sms.js';

function request(ip = '127.0.0.1') {
  return { ip };
}

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; },
  };
}

test('rate limits are isolated per middleware instance', () => {
  const first = rateLimit({ windowMs: 60_000, max: 1 });
  const second = rateLimit({ windowMs: 60_000, max: 1 });
  let firstNext = 0;
  let secondNext = 0;

  first(request(), response(), () => { firstNext += 1; });
  first(request(), response(), () => { firstNext += 1; });
  second(request(), response(), () => { secondNext += 1; });

  assert.equal(firstNext, 1);
  assert.equal(secondNext, 1);
});

test('legacy account parser normalizes phone and email input', () => {
  const common = { password: 'secret123', termsAccepted: true, agreementVersion: '2026-07-24' };
  assert.equal(normalizeAuthInput({ ...common, account: '13800138000' }).phone, '13800138000');
  assert.equal(normalizeAuthInput({ ...common, account: 'USER@example.com' }).email, 'user@example.com');
  assert.throws(() => normalizeAuthInput({ ...common, account: 'not-an-account' }));
});


test('SMS codes are one-time and isolated by purpose', () => {
  const phone = '13800138000';
  storeVerificationCode(phone, '123456', 'login');
  assert.equal(verifyCode(phone, '123456', 'reset'), false);
  assert.equal(verifyCode(phone, '123456', 'login'), true);
  assert.equal(verifyCode(phone, '123456', 'login'), false);
});

test('SMS codes expire and are invalidated after five failed attempts', () => {
  const phone = '13900139000';
  storeVerificationCode(phone, '654321', 'login', Date.now() - 1);
  assert.equal(verifyCode(phone, '654321', 'login'), false);

  storeVerificationCode(phone, '654321', 'reset');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal(verifyCode(phone, '000000', 'reset'), false);
  }
  assert.equal(verifyCode(phone, '654321', 'reset'), false);
});

test('Alibaba Cloud SMS requests use the approved sign and template', async () => {
  const original = { ...config.sms };
  config.sms.signName = 'approved-sign';
  config.sms.templateCode = 'SMS_APPROVED';
  try {
    let sentRequest;
    const result = await deliverSmsCode('13800138000', '123456', {
      smsClient: { sendSms: async (request) => { sentRequest = request; return { body: { code: 'OK', requestId: 'request-1' } }; } },
    });
    assert.equal(sentRequest.phoneNumbers, '13800138000');
    assert.equal(sentRequest.signName, 'approved-sign');
    assert.equal(sentRequest.templateCode, 'SMS_APPROVED');
    assert.equal(sentRequest.templateParam, JSON.stringify({ code: '123456' }));
    assert.equal(result.requestId, 'request-1');
  } finally {
    Object.assign(config.sms, original);
  }
});

test('SMS configuration rejects empty and placeholder values', () => {
  const original = { ...config.sms };
  try {
    Object.assign(config.sms, {
      accessKeyId: 'replace-with-sms-ram-access-key-id',
      accessKeySecret: '<secret>',
      signName: '',
      templateCode: 'SMS_APPROVED',
    });
    assert.equal(smsConfigStatus().configured, false);
    assert.deepEqual(smsConfigStatus().missing, [
      'ALIBABA_CLOUD_ACCESS_KEY_ID',
      'ALIBABA_CLOUD_ACCESS_KEY_SECRET',
      'ALIBABA_CLOUD_SMS_SIGN_NAME',
    ]);
    Object.assign(config.sms, {
      accessKeyId: 'test-access-key',
      accessKeySecret: 'test-access-secret',
      signName: 'approved-sign',
      templateCode: 'SMS_APPROVED',
    });
    assert.deepEqual(smsConfigStatus(), { configured: true, missing: [] });
  } finally {
    Object.assign(config.sms, original);
  }
});

test('Alibaba Cloud SMS errors are converted to safe API errors', async () => {
  await assert.rejects(
    deliverSmsCode('13800138000', '123456', {
      smsClient: { sendSms: async () => ({ body: { code: 'isv.BUSINESS_LIMIT_CONTROL', message: 'provider detail' } }) },
    }),
    (error) => error.status === 429 && !error.message.includes('provider detail'),
  );
  await assert.rejects(
    deliverSmsCode('13800138000', 'not-a-code', { smsClient: { sendSms: async () => ({}) } }),
    (error) => error.status === 500,
  );
});

test('data deletion clears content but preserves development quota usage', () => {
  const user = { id: 'quota-regression-user', plan: 'free' };
  deleteDevUserData(user.id);
  consumeDevResumeUsage(user);
  saveDevResumeOptimization(user.id, { resume_content: 'private content' });

  deleteDevUserData(user.id, { preserveUsage: true });

  assert.equal(getDevUsage(user.id).resume_optimize_used, 1);
  assert.deepEqual(listDevResumeOptimizations(user.id), []);
});

test('resume schema accepts OCR-only input with up to five valid images', () => {
  const image = 'data:image/png;base64,AA==';
  const parsed = optimizeSchema.parse({
    resumeContent: '',
    jobRequirements: 'A'.repeat(20),
    resumePageImages: [image, image, image, image, image],
    aiConsent: true,
  });
  assert.equal(parsed.resumePageImages.length, 5);
});

test('resume schema rejects textless input without consent, images, or excessive pages', () => {
  const base = { resumeContent: '', jobRequirements: 'A'.repeat(20) };
  assert.throws(() => optimizeSchema.parse(base));
  assert.throws(() => optimizeSchema.parse({ ...base, resumePageImages: ['data:image/png;base64,AA=='], aiConsent: false }));
  assert.throws(() => optimizeSchema.parse({
    ...base,
    resumePageImages: Array.from({ length: 6 }, () => 'data:image/png;base64,AA=='),
    aiConsent: true,
  }));
});

test('resume schema rejects OCR images that exceed the total request budget', () => {
  assert.throws(() => optimizeSchema.parse({
    resumeContent: '',
    jobRequirements: 'A'.repeat(20),
    resumePageImages: [
      `data:image/png;base64,${'A'.repeat(2_999_960)}`,
      `data:image/png;base64,${'A'.repeat(2_999_960)}`,
      `data:image/png;base64,${'A'.repeat(100)}`,
    ],
    aiConsent: true,
  }));
});

test('normal text resume remains valid without OCR pages', () => {
  const parsed = optimizeSchema.parse({
    resumeContent: 'A'.repeat(20),
    jobRequirements: 'B'.repeat(20),
    aiConsent: true,
  });
  assert.deepEqual(parsed.resumePageImages, []);
  assert.equal(planLimits.free.resumeOptimize, 3);
});
