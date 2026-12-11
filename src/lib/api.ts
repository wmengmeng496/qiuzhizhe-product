const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';
const TOKEN_KEY = 'job_assistant_token';
const USER_KEY = 'job_assistant_user';
const LEGACY_LOCAL_DATA_KEYS = ['home_job_chat_history_v1', 'home_job_chat_sessions_v1', 'home_job_active_session_v1', 'optimization_records', 'resume_optimizer_draft_v2'];
const USER_LOCAL_DATA_PREFIXES = ['home_job_chat_history_v1:', 'home_job_chat_sessions_v1:', 'home_job_active_session_v1:', 'optimization_records:', 'resume_optimizer_draft_v2:'];

export interface CurrentUser {
  id: string;
  email: string;
  phone?: string;
  displayName: string;
  plan: 'free' | 'pro' | 'ultimate';
  createdAt: string;
  mustChangePassword?: boolean;
}

export interface AuthResponse {
  success: true;
  user: CurrentUser;
  token?: string;
}

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function getStoredUser(): CurrentUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(token: string | undefined, user: CurrentUser) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event('auth-change'));
}

export function clearSession() {
  try {
    const user = getStoredUser();
    if (user?.id) {
      clearUserLocalData(user.id);
    }
    clearUserLocalData('anonymous');
    LEGACY_LOCAL_DATA_KEYS.forEach((key) => localStorage.removeItem(key));
    // Thoroughly remove any lingering local data keys
    const allKeys = Object.keys(localStorage);
    for (const k of allKeys) {
      if (
        k.startsWith('home_job_') ||
        k.startsWith('optimization_records') ||
        k.startsWith('resume_optimizer_') ||
        k === TOKEN_KEY ||
        k === USER_KEY
      ) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Continue clearing the core session keys even if scoped cleanup fails.
  }
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  window.dispatchEvent(new Event('auth-change'));
}

export function clearUserLocalData(userId: string) {
  if (!userId) return;
  USER_LOCAL_DATA_PREFIXES.forEach((prefix) => localStorage.removeItem(`${prefix}${userId}`));
}

export async function exportAccountData() {
  return apiRequest<{ success: true; exportedAt: string; user: CurrentUser; usage: unknown; resumeOptimizations: unknown[]; atsAssessments: unknown[]; orders: unknown[]; interviewReviews: unknown[] }>('/me/export');
}

export async function deleteAccountData() {
  const user = getStoredUser();
  const response = await apiRequest<{ success: true }>('/me/data', { method: 'DELETE' });
  if (user?.id) clearUserLocalData(user.id);
  return response;
}

export async function deleteAccount(confirm: string, password?: string) {
  const user = getStoredUser();
  const response = await apiRequest<{ success: true }>('/me', {
    method: 'DELETE',
    body: JSON.stringify({ confirmation: confirm, ...(password ? { password } : {}) }),
  });
  if (user?.id) clearUserLocalData(user.id);
  return response;
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');

  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    ...options,
    headers,
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || data?.success === false) {
    if (response.status === 401) {
      clearSession();
    }
    throw new Error(data?.error || `请求失败：${response.status}`);
  }

  return data as T;
}

export async function login(account: string, password: string): Promise<AuthResponse> {
  const data = await apiRequest<AuthResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ account, password }),
  });
  setSession(data.token, data.user);
  return data;
}

export async function sendSmsCode(phone: string, purpose: 'login' | 'reset' = 'login') {
  return apiRequest<{ success: true; message: string }>('/auth/sms/send', {
    method: 'POST',
    body: JSON.stringify({ phone, purpose }),
  });
}

export async function loginWithSms(phone: string, code: string): Promise<AuthResponse> {
  const data = await apiRequest<AuthResponse>('/auth/login/sms', {
    method: 'POST',
    body: JSON.stringify({ phone, code }),
  });
  setSession(data.token, data.user);
  return data;
}

export async function resetPasswordWithSms(phone: string, code: string, password: string): Promise<AuthResponse> {
  const data = await apiRequest<AuthResponse>('/auth/password/reset/sms', {
    method: 'POST',
    body: JSON.stringify({ phone, code, password }),
  });
  setSession(data.token, data.user);
  return data;
}

export async function register(
  account: string,
  password: string,
  displayName: string | undefined,
  termsAccepted: boolean,
): Promise<AuthResponse> {
  const data = await apiRequest<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      account,
      password,
      displayName,
      termsAccepted,
      agreementVersion: '2026-07-24',
    }),
  });
  setSession(data.token, data.user);
  return data;
}

export type AuthChannel = 'phone' | 'email';
export type AuthPurpose = 'login' | 'register' | 'reset' | 'bind';

export async function sendAuthChallenge(channel: AuthChannel, destination: string, purpose: AuthPurpose) {
  return apiRequest<{ success: true; message: string }>('/auth/v2/challenge', { method: 'POST', body: JSON.stringify({ channel, destination, purpose }) });
}
export async function registerVerified(payload: { channel: AuthChannel; destination: string; code: string; password: string; displayName?: string; termsAccepted: true }) {
  const data = await apiRequest<AuthResponse>('/auth/v2/register', { method: 'POST', body: JSON.stringify({ ...payload, agreementVersion: '2026-07-24' }) }); setSession(data.token, data.user); return data;
}
export async function loginWithPasswordV2(channel: AuthChannel, destination: string, password: string) {
  const data = await apiRequest<AuthResponse>('/auth/v2/login/password', { method: 'POST', body: JSON.stringify({ channel, destination, password }) }); setSession(data.token, data.user); return data;
}
export async function loginWithCode(channel: AuthChannel, destination: string, code: string) {
  const data = await apiRequest<AuthResponse>('/auth/v2/login/code', { method: 'POST', body: JSON.stringify({ channel, destination, code }) }); setSession(data.token, data.user); return data;
}
export async function resetPasswordVerified(channel: AuthChannel, destination: string, code: string, password: string) {
  const data = await apiRequest<AuthResponse>('/auth/v2/password/reset', { method: 'POST', body: JSON.stringify({ channel, destination, code, password }) }); setSession(data.token, data.user); return data;
}
export async function logoutSession() { await apiRequest<{ success: true }>('/auth/v2/logout', { method: 'POST' }); clearSession(); }

export interface SecurityContact { id: string; contact_type: AuthChannel; contact_value: string; verified_at: string | null; is_primary: boolean; created_at: string }
export interface SecuritySession { id: string; device_name: string; ip: string; user_agent: string; last_seen_at: string; created_at: string; absolute_expires_at: string }
export interface AccountSecurity { contacts: SecurityContact[]; identities: Array<{ id:string;provider:string;display_name:string;avatar_url:string;created_at:string }>; sessions: SecuritySession[]; hasPassword:boolean;mustChangePassword:boolean;currentSessionId:string|null }
export async function getAccountSecurity(){return apiRequest<{success:true}&AccountSecurity>('/me/security');}
export async function changePassword(payload: { currentPassword?: string; newPassword: string; code?: string }) {
  const data = await apiRequest<{ success: true }>('/me/password/change', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const user = getStoredUser();
  if (user) setSession(undefined, { ...user, mustChangePassword: false });
  return data;
}
export async function bindContact(channel: AuthChannel, destination: string, code: string) {
  const data = await apiRequest<{ success: true; contact: SecurityContact }>('/me/contacts/bind', {
    method: 'POST',
    body: JSON.stringify({ channel, destination, code }),
  });
  const user = getStoredUser();
  if (user) {
    if (channel === 'phone') setSession(undefined, { ...user, phone: destination });
    else if (channel === 'email') setSession(undefined, { ...user, email: destination });
  }
  return data;
}
export async function revokeSession(id:string){return apiRequest<{success:true}>('/me/sessions/'+encodeURIComponent(id),{method:'DELETE'});}
export async function revokeOtherSessions(){return apiRequest<{success:true}>('/me/sessions',{method:'DELETE'});}

export interface OAuthConnection {
  client_id: string;
  client_name: string;
  connected_at: string;
}

export async function listOAuthConnections() {
  return apiRequest<{ success: true; connections: OAuthConnection[] }>('/me/oauth-connections');
}

export async function revokeOAuthConnection(clientId: string) {
  return apiRequest<{ success: true; revoked: number }>(`/me/oauth-connections/${encodeURIComponent(clientId)}`, { method: 'DELETE' });
}

export async function authorizeWorkBuddy(payload: {
  clientId: string;
  redirectUri: string;
  scope: string;
  state: string;
  codeChallenge: string;
  approved: boolean;
}) {
  return apiRequest<{ success: true; redirectUrl: string }>('/oauth/authorize/confirm', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function linkWechatByPhone(transactionId:string,phone:string,code:string){const data=await apiRequest<AuthResponse>('/auth/v2/wechat/link',{method:'POST',body:JSON.stringify({transactionId,phone,code})});setSession(data.token,data.user);return data;}

export async function getWechatLoginConfig(redirect = '/') {
  return apiRequest<{ success: true; enabled: boolean; startUrl: string | null }>(
    `/auth/wechat/config?redirect=${encodeURIComponent(redirect)}`,
  );
}

export async function getMe() {
  return apiRequest<{
    success: true;
    user: CurrentUser;
    credits: { balance: number; lifetime_earned: number; lifetime_spent: number };
    usage: {
      resume_optimize_used: number;
      interview_review_used: number;
      period: string;
    };
    limits: {
      resumeOptimize: number;
      interviewReview: number;
      allowedModels: string[];
    };
  }>('/me');
}

export async function getCredits() {
  return apiRequest<{ success: true; account: { balance: number; lifetime_earned: number; lifetime_spent: number }; items: Array<{ id: number; amount: number; balance_after: number; transaction_type: string; reason: string; created_at: string }> }>('/credits');
}

export interface FetchedJobDescription {
  url: string;
  content: string;
  company: string;
  position: string;
  salary: string;
  location: string;
}

export async function fetchJobDescription(url: string) {
  const data = await apiRequest<{ success: true; job: FetchedJobDescription }>('/job-description/fetch', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
  return data.job;
}

export interface ManualOrderPayload {
  plan: 'pro' | 'ultimate';
  billingCycle: 'monthly' | 'yearly';
  contact?: string;
  remark?: string;
}

export async function createManualOrder(payload: ManualOrderPayload) {
  const data = await apiRequest<{
    success: true;
    order: {
      id: string;
      plan: 'pro' | 'ultimate';
      billing_cycle: 'monthly' | 'yearly';
      amount: number;
      currency: string;
      provider: string;
      status: 'pending' | 'approved' | 'rejected' | 'cancelled';
      contact: string;
      remark: string;
      created_at: string;
    };
  }>('/orders/manual', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.order;
}

export async function listOrders() {
  const data = await apiRequest<{ success: true; items: unknown[] }>('/orders');
  return data.items;
}

export async function adminRequest<T>(path: string, adminToken: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (adminToken) headers.set('x-admin-session', adminToken);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    ...options,
    headers,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.success === false) {
    throw new Error(data?.error || `请求失败：${response.status}`);
  }
  return data as T;
}
