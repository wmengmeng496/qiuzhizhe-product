import { useEffect, useState } from 'react';
import {
  bindContact,
  changePassword,
  getAccountSecurity,
  getStoredUser,
  revokeOtherSessions,
  revokeSession,
  sendAuthChallenge,
  type AccountSecurity,
  type AuthChannel,
} from '@/lib/api';

function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '未知时间' : date.toLocaleString('zh-CN');
}

function parseDeviceName(rawDevice?: string, userAgent?: string): string {
  const ua = (userAgent || rawDevice || '').toLowerCase();
  if (!ua) return '未知设备';

  let os = '桌面电脑';
  if (ua.includes('macintosh') || ua.includes('mac os')) os = 'Mac';
  else if (ua.includes('windows')) os = 'Windows 电脑';
  else if (ua.includes('iphone')) os = 'iPhone';
  else if (ua.includes('ipad')) os = 'iPad';
  else if (ua.includes('android')) os = 'Android 手机';
  else if (ua.includes('linux')) os = 'Linux';

  let browser = '浏览器';
  if (ua.includes('micromessenger')) browser = '微信内置浏览器';
  else if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('chrome/') && !ua.includes('edg/')) browser = 'Chrome';
  else if (ua.includes('safari/') && !ua.includes('chrome')) browser = 'Safari';
  else if (ua.includes('firefox/')) browser = 'Firefox';

  return `${os} · ${browser}`;
}

export default function AccountSecurityPanel() {
  const user = getStoredUser();
  const [security, setSecurity] = useState<AccountSecurity | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Top-level module switch: 'phone' | 'password'
  const [activeTab, setActiveTab] = useState<'phone' | 'password'>('phone');

  // Password state
  const [pwdMethod, setPwdMethod] = useState<'password' | 'sms'>('password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSmsCode, setPwdSmsCode] = useState('');
  const [pwdCountdown, setPwdCountdown] = useState(0);

  // Phone state (change / bind)
  const [newPhone, setNewPhone] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [phoneCountdown, setPhoneCountdown] = useState(0);

  // Other channels (e.g. email bind)
  const [channel, setChannel] = useState<AuthChannel>('email');
  const [destination, setDestination] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [emailCountdown, setEmailCountdown] = useState(0);

  const [busy, setBusy] = useState('');

  const reload = async () => {
    setLoading(true);
    try {
      const data = await getAccountSecurity();
      setSecurity(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : '安全信息读取失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  useEffect(() => {
    if (pwdCountdown <= 0) return;
    const timer = window.setTimeout(() => setPwdCountdown((v) => v - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [pwdCountdown]);

  useEffect(() => {
    if (phoneCountdown <= 0) return;
    const timer = window.setTimeout(() => setPhoneCountdown((v) => v - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [phoneCountdown]);

  useEffect(() => {
    if (emailCountdown <= 0) return;
    const timer = window.setTimeout(() => setEmailCountdown((v) => v - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [emailCountdown]);

  const run = async (key: string, action: () => Promise<void>, success: string) => {
    setBusy(key);
    setError('');
    setNotice('');
    try {
      await action();
      setNotice(success);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy('');
    }
  };

  // Change / Bind Phone Number
  const requestPhoneCode = async () => {
    if (!/^1[3-9]\d{9}$/.test(newPhone.trim())) {
      setError('请输入有效的 11 位新手机号');
      return;
    }
    setBusy('phone-code');
    setError('');
    try {
      await sendAuthChallenge('phone', newPhone.trim(), 'bind');
      setPhoneCountdown(60);
      setNotice('验证码已发送至新手机号');
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码发送失败');
    } finally {
      setBusy('');
    }
  };

  const submitChangePhone = async () => {
    if (!/^1[3-9]\d{9}$/.test(newPhone.trim())) {
      setError('请输入有效的 11 位新手机号');
      return;
    }
    if (!/^\d{6}$/.test(phoneCode.trim())) {
      setError('请输入 6 位短信验证码');
      return;
    }
    await run(
      'change-phone',
      async () => {
        await bindContact('phone', newPhone.trim(), phoneCode.trim());
        setNewPhone('');
        setPhoneCode('');
      },
      '手机号更换成功',
    );
  };

  // Request code for password reset via bound phone
  const boundPhoneContact = security?.contacts.find((c) => c.contact_type === 'phone' && c.verified_at);
  const userPhone = boundPhoneContact?.contact_value || user?.phone;

  const requestPasswordResetCode = async () => {
    if (!userPhone) {
      setError('请先绑定手机号，方可通过短信修改密码');
      return;
    }
    setBusy('pwd-code');
    setError('');
    try {
      await sendAuthChallenge('phone', userPhone, 'reset');
      setPwdCountdown(60);
      setNotice('验证码已发送至当前绑定手机号');
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码发送失败');
    } finally {
      setBusy('');
    }
  };

  const submitPassword = async () => {
    if (newPassword.length < 10 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError('新密码至少 10 位，并同时包含字母和数字');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致');
      return;
    }

    if (pwdMethod === 'sms') {
      if (!/^\d{6}$/.test(pwdSmsCode.trim())) {
        setError('请输入 6 位短信验证码');
        return;
      }
      await run(
        'password',
        async () => {
          await changePassword({ newPassword, code: pwdSmsCode.trim() });
          setCurrentPassword('');
          setNewPassword('');
          setConfirmPassword('');
          setPwdSmsCode('');
        },
        '密码已通过短信验证码修改成功，其他设备已退出登录',
      );
    } else {
      if (security?.hasPassword && !currentPassword) {
        setError('请输入当前密码，或切换为短信验证码修改');
        return;
      }
      await run(
        'password',
        async () => {
          await changePassword({ currentPassword, newPassword });
          setCurrentPassword('');
          setNewPassword('');
          setConfirmPassword('');
        },
        '密码已修改成功，其他设备已退出登录',
      );
    }
  };

  // Bind email (optional / supplementary channel)
  const requestEmailCode = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination.trim())) {
      setError('请输入有效的邮箱地址');
      return;
    }
    setBusy('email-code');
    setError('');
    try {
      await sendAuthChallenge('email', destination.trim(), 'bind');
      setEmailCountdown(60);
      setNotice('验证码已发送至邮箱');
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码发送失败');
    } finally {
      setBusy('');
    }
  };

  const submitBindEmail = async () => {
    if (!/^\d{6}$/.test(emailCode.trim())) {
      setError('请输入 6 位验证码');
      return;
    }
    await run(
      'bind-email',
      async () => {
        await bindContact('email', destination.trim(), emailCode.trim());
        setDestination('');
        setEmailCode('');
      },
      '邮箱绑定成功',
    );
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-slate-950">账号安全设置</h2>
          <p className="mt-1 text-sm text-slate-500">管理绑定手机号、登录密码及已登录设备。</p>
        </div>
        {security?.mustChangePassword && (
          <span className="rounded-md bg-amber-50 px-3 py-1.5 text-xs font-black text-amber-700">
            请立即修改临时密码
          </span>
        )}
      </div>

      {loading && <p className="mt-4 text-sm font-bold text-slate-400">正在读取安全状态…</p>}
      {notice && <p className="mt-4 rounded-lg bg-emerald-50 px-3.5 py-2.5 text-sm font-bold text-emerald-700">{notice}</p>}
      {error && <p className="mt-4 rounded-lg bg-rose-50 px-3.5 py-2.5 text-sm font-bold text-rose-700">{error}</p>}

      {/* Module Navigation Tabs */}
      <div className="mt-6 flex border-b border-slate-200">
        <button
          type="button"
          onClick={() => { setActiveTab('phone'); setError(''); setNotice(''); }}
          className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-black transition-colors ${
            activeTab === 'phone'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <i className="ri-smartphone-line text-base" />
          手机号设置
        </button>
        <button
          type="button"
          onClick={() => { setActiveTab('password'); setError(''); setNotice(''); }}
          className={`flex items-center gap-2 border-b-2 px-5 py-3 text-sm font-black transition-colors ${
            activeTab === 'password'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <i className="ri-lock-password-line text-base" />
          修改或设置密码
        </button>
      </div>

      {/* Module 1: Phone & Contact Management */}
      {activeTab === 'phone' && (
        <div className="mt-6 max-w-xl space-y-6">
          <div>
            <h3 className="text-sm font-black text-slate-900">当前绑定状态</h3>
            <div className="mt-3 space-y-2.5">
              {security?.contacts.map((contact) => (
                <div key={contact.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-sm">
                  <div className="flex items-center gap-2.5">
                    <span className="text-base">{contact.contact_type === 'phone' ? '📱' : '✉️'}</span>
                    <span className="font-bold text-slate-800">
                      {contact.contact_type === 'phone' ? '手机号' : '邮箱'} · {contact.contact_value}
                    </span>
                  </div>
                  <span className={`text-xs font-black ${contact.verified_at ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {contact.verified_at ? '已绑定' : '待验证'}
                  </span>
                </div>
              ))}
              {security?.identities.map((identity) => (
                <div key={identity.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3 text-sm">
                  <div className="flex items-center gap-2.5">
                    <span className="text-base">💬</span>
                    <span className="font-bold text-slate-800">微信 · {identity.display_name || '已绑定微信'}</span>
                  </div>
                  <span className="text-xs font-black text-emerald-600">已绑定</span>
                </div>
              ))}
              {!security?.contacts.length && !security?.identities.length && !loading && (
                <p className="text-sm text-slate-400">暂无可管理的登录方式。</p>
              )}
            </div>
          </div>

          {/* Change Phone Form */}
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/30 p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-slate-900">
                {security?.contacts.some((c) => c.contact_type === 'phone') ? '换绑新手机号' : '绑定新手机号'}
              </h3>
              <span className="text-xs text-slate-500">无需原手机号，验证新手机即可直接换绑</span>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">新手机号</label>
                <div className="flex gap-2">
                  <input
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                    placeholder="输入 11 位新手机号"
                    maxLength={11}
                    className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3.5 text-sm outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={requestPhoneCode}
                    disabled={!/^1[3-9]\d{9}$/.test(newPhone) || phoneCountdown > 0 || busy === 'phone-code'}
                    className="h-10 whitespace-nowrap rounded-lg border border-indigo-200 bg-white px-4 text-xs font-black text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"
                  >
                    {phoneCountdown ? `${phoneCountdown}s 后重发` : '获取短信验证码'}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">短信验证码</label>
                <input
                  value={phoneCode}
                  onChange={(e) => setPhoneCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                  inputMode="numeric"
                  placeholder="请输入新手机收到的 6 位验证码"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm outline-none focus:border-indigo-500"
                />
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={submitChangePhone}
                  disabled={!/^\d{6}$/.test(phoneCode) || !/^1[3-9]\d{9}$/.test(newPhone) || busy === 'change-phone'}
                  className="h-10 w-full rounded-lg bg-indigo-600 text-sm font-black text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {busy === 'change-phone' ? '正在换绑…' : '确认换绑手机号'}
                </button>
              </div>
            </div>
          </div>

          {/* Optional Email Bind Accordion */}
          <details className="rounded-lg border border-slate-200 bg-slate-50/50 p-4 text-xs text-slate-500">
            <summary className="cursor-pointer font-bold text-slate-700 hover:text-slate-900">
              需要绑定邮箱？点击展开
            </summary>
            <div className="mt-3.5 space-y-3 pt-2">
              <div className="flex gap-2">
                <input
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder="输入邮箱地址"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={requestEmailCode}
                  disabled={!destination || emailCountdown > 0 || busy === 'email-code'}
                  className="h-9 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 text-xs font-black text-slate-700 disabled:opacity-50"
                >
                  {emailCountdown ? `${emailCountdown}s` : '发送邮箱验证码'}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  value={emailCode}
                  onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  maxLength={6}
                  inputMode="numeric"
                  placeholder="邮箱 6 位验证码"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs"
                />
                <button
                  type="button"
                  onClick={submitBindEmail}
                  disabled={!/^\d{6}$/.test(emailCode) || busy === 'bind-email'}
                  className="h-9 rounded-lg bg-slate-900 px-4 text-xs font-black text-white disabled:opacity-50"
                >
                  确认绑定邮箱
                </button>
              </div>
            </div>
          </details>
        </div>
      )}

      {/* Module 2: Password Management */}
      {activeTab === 'password' && (
        <div className="mt-6 max-w-xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900">
                {security?.hasPassword ? '修改登录密码' : '设置登录密码'}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {security?.hasPassword
                  ? pwdMethod === 'sms'
                    ? `将向绑定手机（${userPhone}）发送短信验证码确认身份`
                    : '输入当前密码和新密码进行修改'
                  : '当前账号尚未设置独立密码，设置后可直接使用手机号+密码登录'}
              </p>
            </div>

            {security?.hasPassword && userPhone && (
              <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => { setPwdMethod('password'); setError(''); }}
                  className={`rounded-md px-3 py-1 transition-all ${
                    pwdMethod === 'password' ? 'bg-white font-black text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  原密码修改
                </button>
                <button
                  type="button"
                  onClick={() => { setPwdMethod('sms'); setError(''); }}
                  className={`rounded-md px-3 py-1 transition-all ${
                    pwdMethod === 'sms' ? 'bg-white font-black text-slate-950 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  短信验证码修改
                </button>
              </div>
            )}
          </div>

          <div className="space-y-3.5 rounded-xl border border-slate-200 bg-slate-50/30 p-5">
            {security?.hasPassword && pwdMethod === 'password' && (
              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">原密码</label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="请输入当前密码"
                  className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm outline-none focus:border-slate-400"
                />
              </div>
            )}

            {pwdMethod === 'sms' && (
              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">
                  短信验证码（发送至 {userPhone}）
                </label>
                <div className="flex gap-2">
                  <input
                    value={pwdSmsCode}
                    onChange={(e) => setPwdSmsCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    maxLength={6}
                    inputMode="numeric"
                    placeholder="请输入 6 位短信验证码"
                    className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3.5 text-sm outline-none focus:border-slate-400"
                  />
                  <button
                    type="button"
                    onClick={requestPasswordResetCode}
                    disabled={pwdCountdown > 0 || busy === 'pwd-code'}
                    className="h-10 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 text-xs font-black text-indigo-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {pwdCountdown ? `${pwdCountdown}s 后重发` : '获取验证码'}
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-black text-slate-600">新密码</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="至少 10 位，且包含字母和数字"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm outline-none focus:border-slate-400"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-black text-slate-600">确认新密码</label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="再次输入新密码"
                className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3.5 text-sm outline-none focus:border-slate-400"
              />
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={submitPassword}
                disabled={busy === 'password'}
                className="h-10 w-full rounded-lg bg-slate-950 text-sm font-black text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy === 'password' ? '保存中…' : security?.hasPassword ? '确认修改密码' : '确认设置密码'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Login Sessions */}
      <div className="mt-8 border-t border-slate-200 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-900">已登录设备</h3>
            <p className="mt-1 text-xs text-slate-500">发现陌生设备时请立即退出，并建议尽快修改密码。</p>
          </div>
          <button
            type="button"
            onClick={() => run('all-sessions', async () => { await revokeOtherSessions(); }, '其他设备已退出登录')}
            className="rounded-lg border border-rose-200 px-3.5 py-2 text-xs font-black text-rose-700 hover:bg-rose-50"
          >
            退出其他设备
          </button>
        </div>
        <div className="mt-4 divide-y divide-slate-100">
          {security?.sessions.map((session) => (
            <div key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <span>{parseDeviceName(session.device_name, session.user_agent)}</span>
                  {session.id === security.currentSessionId && (
                    <span className="rounded bg-emerald-50 px-2 py-0.5 text-xs font-black text-emerald-700">当前设备</span>
                  )}
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  IP: {session.ip || '未知 IP'} · 最近活跃时间：{formatTime(session.last_seen_at)}
                </div>
              </div>
              {session.id !== security.currentSessionId && (
                <button
                  type="button"
                  onClick={() => run('session-' + session.id, async () => { await revokeSession(session.id); }, '设备已退出')}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-black text-slate-600 hover:bg-slate-50"
                >
                  退出
                </button>
              )}
            </div>
          ))}
          {!security?.sessions.length && !loading && (
            <p className="py-4 text-sm text-slate-400">暂无其他设备会话记录。</p>
          )}
        </div>
      </div>
    </section>
  );
}
