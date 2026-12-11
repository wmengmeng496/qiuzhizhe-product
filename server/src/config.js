import './env.js';
import { aiProvider } from '../config/ai.config.js';


function joinUrl(baseURL, path) {
  return `${baseURL.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
}

export const config = {
  port: Number(process.env.PORT || 8080),
  release: process.env.APP_RELEASE || process.env.GIT_COMMIT || 'development',
  publicUrl: process.env.PUBLIC_URL || process.env.APP_PUBLIC_URL || '',
  databaseUrl: process.env.DATABASE_URL || 'postgres://job_assistant:job_assistant@localhost:5432/job_assistant',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-change-me',
  adminToken: process.env.ADMIN_TOKEN || '',
  adminEncryptionKey: process.env.ADMIN_ENCRYPTION_KEY || process.env.JWT_SECRET || 'dev-only-admin-encryption-key',
  ai: {
    url: process.env.CUSTOM_PROXY_URL || joinUrl(aiProvider.baseURL, aiProvider.chatCompletionsPath),
    key: aiProvider.apiKey,
    timeoutMs: aiProvider.timeoutMs,
  },
  corsOrigin: process.env.CORS_ORIGIN || '*',
  wechat: {
    appId: process.env.WECHAT_APP_ID || '',
    appSecret: process.env.WECHAT_APP_SECRET || '',
    redirectUri: process.env.WECHAT_REDIRECT_URI || '',
  },
  sms: {
    required: process.env.SMS_REQUIRED !== 'false',
    accessKeyId: process.env.ALIBABA_CLOUD_ACCESS_KEY_ID || '',
    accessKeySecret: process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET || '',
    signName: process.env.ALIBABA_CLOUD_SMS_SIGN_NAME || '',
    templateCode: process.env.ALIBABA_CLOUD_SMS_TEMPLATE_CODE || '',
    endpoint: process.env.ALIBABA_CLOUD_SMS_ENDPOINT || 'dysmsapi.aliyuncs.com',
  },
  mail: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 465),
    secure: process.env.SMTP_SECURE !== 'false',
    user: process.env.SMTP_USER || '',
    password: process.env.SMTP_PASSWORD || '',
    from: process.env.SMTP_FROM || '',
  },
};

function hasConfiguredValue(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return Boolean(normalized)
    && normalized !== '*'
    && !normalized.startsWith('replace-with-')
    && !(normalized.startsWith('<') && normalized.endsWith('>'));
}

export function smsConfigStatus() {
  const missing = [
    ['ALIBABA_CLOUD_ACCESS_KEY_ID', config.sms.accessKeyId],
    ['ALIBABA_CLOUD_ACCESS_KEY_SECRET', config.sms.accessKeySecret],
    ['ALIBABA_CLOUD_SMS_SIGN_NAME', config.sms.signName],
    ['ALIBABA_CLOUD_SMS_TEMPLATE_CODE', config.sms.templateCode],
  ].filter(([, value]) => !hasConfiguredValue(value)).map(([name]) => name);
  return { configured: missing.length === 0, missing };
}

export function validateProductionConfig() {
  if (process.env.NODE_ENV !== 'production') return;

  const required = [
    ['JWT_SECRET', config.jwtSecret],
    ['DATABASE_URL', process.env.DATABASE_URL],
    ['CORS_ORIGIN', process.env.CORS_ORIGIN],
    ['ADMIN_TOKEN', config.adminToken],
    ['ADMIN_ENCRYPTION_KEY', process.env.ADMIN_ENCRYPTION_KEY],
    ...(config.sms.required ? smsConfigStatus().missing.map((name) => [name, '']) : []),
  ];
  const missing = required
    .filter(([, value]) => !hasConfiguredValue(value) || value === 'dev-only-change-me')
    .map(([name]) => name);
  if (missing.length > 0) {
    throw new Error(`生产环境缺少安全配置：${missing.join(', ')}`);
  }
  if (config.jwtSecret.length < 32) {
    throw new Error('生产环境 JWT_SECRET 至少需要 32 个字符');
  }
  if (config.adminToken.length < 32) throw new Error('生产环境 ADMIN_TOKEN 至少需要 32 个字符');
  if (config.adminEncryptionKey.length < 32) throw new Error('生产环境 ADMIN_ENCRYPTION_KEY 至少需要 32 个字符');
}

export const planLimits = {
  free: {
    resumeOptimize: 3,
    interviewReview: 1,
    careerPhoto: 1,
    allowedModels: ['gpt-5.6-sol', 'gpt-3.5', 'gpt-4o'],
  },
  pro: {
    resumeOptimize: 50,
    interviewReview: 10,
    careerPhoto: 10,
    allowedModels: ['gpt-5.6-sol', 'gpt-3.5', 'gpt-4o', 'gpt-4'],
  },
  ultimate: {
    resumeOptimize: 300,
    interviewReview: 100,
    careerPhoto: 50,
    allowedModels: ['gpt-5.6-sol', 'gpt-3.5', 'gpt-4o', 'gpt-4', 'claude-3', 'claude-3.5', 'gemini-pro'],
  },
};
