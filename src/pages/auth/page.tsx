import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { getStoredUser, getWechatLoginConfig, linkWechatByPhone, loginWithCode, loginWithPasswordV2, registerVerified, resetPasswordVerified, sendAuthChallenge } from '@/lib/api';

export default function AuthPage() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [channel, setChannel] = useState<'phone' | 'email'>('phone');
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [loginMethod, setLoginMethod] = useState<'password' | 'sms'>('password');
  const [resetMode, setResetMode] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const [wechatUrl, setWechatUrl] = useState('');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const redirect = params.get('redirect') || '/workspace';
  const wechatLink = params.get('wechatLink') || '';

  useEffect(() => {
    if (countdown <= 0) return undefined;
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    getWechatLoginConfig(redirect).then((data) => setWechatUrl(data.enabled && data.startUrl ? data.startUrl : '')).catch(() => setWechatUrl(''));
  }, [redirect]);

  useEffect(() => {
    const storedUser = getStoredUser();
    if (storedUser) {
      navigate(storedUser.mustChangePassword ? '/account' : redirect, { replace: true });
      return;
    }
    const reason = params.get('error');
    if (reason) setError(reason);
  }, [navigate, params, redirect]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const normalizedAccount = account.trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedAccount);
    const isPhone = /^1[3-9]\d{9}$/.test(normalizedAccount);
    if (!normalizedAccount) {
      setError(channel === 'phone' ? '请输入手机号' : '请输入邮箱');
      return;
    }
    if (channel === 'phone' && !isPhone) {
      setError('请输入有效的 11 位手机号');
      return;
    }
    if (channel === 'email' && !isEmail) {
      setError('请输入有效的邮箱地址');
      return;
    }
    if (resetMode || mode === 'register' || (mode === 'login' && loginMethod === 'sms')) {
      if (!/^\d{6}$/.test(smsCode.trim())) { setError('请输入 6 位验证码'); return; }
    }
    if (!(mode === 'login' && loginMethod === 'sms') && password.length < (mode === 'login' && !resetMode ? 6 : 10)) {
      setError(mode === 'login' && !resetMode ? '请输入正确密码' : '新密码至少 10 位');
      return;
    }
    if ((mode === 'register' || resetMode) && password !== confirmPassword) {
      setError('两次输入的密码不一致');
      return;
    }
    if (mode === 'register' && !termsAccepted) {
      setError('请先阅读并同意用户协议和隐私政策');
      return;
    }
    setLoading(true);
    try {
      let authenticated;
      if (wechatLink) {
        authenticated = await linkWechatByPhone(wechatLink, normalizedAccount, smsCode.trim());
      } else if (resetMode) {
        authenticated = await resetPasswordVerified(channel, normalizedAccount, smsCode.trim(), password);
      } else if (mode === 'login' && loginMethod === 'sms') {
        authenticated = await loginWithCode(channel, normalizedAccount, smsCode.trim());
      } else if (mode === 'login') {
        authenticated = await loginWithPasswordV2(channel, normalizedAccount, password);
      } else {
        authenticated = await registerVerified({ channel, destination: normalizedAccount, code: smsCode.trim(), password, displayName: displayName.trim() || undefined, termsAccepted: true });
      }
      navigate(authenticated?.user.mustChangePassword ? '/account' : redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  const requestSmsCode = async () => {
    const destination = account.trim();
    if (channel === 'phone' && !/^1[3-9]\d{9}$/.test(destination)) { setError('请输入有效的 11 位手机号'); return; }
    if (channel === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destination)) { setError('请输入有效的邮箱地址'); return; }
    setSendingCode(true);
    setError('');
    setNotice('');
    try {
      await sendAuthChallenge(channel, destination, wechatLink ? 'bind' : resetMode ? 'reset' : mode === 'register' ? 'register' : 'login');
      setCountdown(60);
      const maskedDestination = channel === 'phone'
        ? `${destination.slice(0, 3)}****${destination.slice(-4)}`
        : `${destination.slice(0, 2)}***${destination.slice(destination.indexOf('@'))}`;
      setNotice(`验证码已发送至 ${maskedDestination}，5 分钟内有效`);
      window.setTimeout(() => codeInputRef.current?.focus(), 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : '验证码发送失败，请稍后重试');
    } finally {
      setSendingCode(false);
    }
  };

  const updateAccount = (value: string) => {
    const nextValue = channel === 'phone' ? value.replace(/\D/g, '').slice(0, 11) : value;
    if (nextValue !== account) {
      setCountdown(0);
      setSmsCode('');
      setNotice('');
    }
    setAccount(nextValue);
    if (error) setError('');
  };

  const updateSmsCode = (value: string) => {
    setSmsCode(value.replace(/\D/g, '').slice(0, 6));
    if (error) setError('');
  };

  const canRequestCode = channel === 'phone'
    ? /^1[3-9]\d{9}$/.test(account.trim())
    : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account.trim());

  const verificationCodeField = (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <label htmlFor="auth-verification-code" className="block text-xs font-black text-slate-500">验证码</label>
        <span className="text-[11px] font-medium text-slate-400">6 位数字，5 分钟内有效</span>
      </div>
      <div className="flex gap-2">
        <input ref={codeInputRef} id="auth-verification-code" value={smsCode} onChange={(event) => updateSmsCode(event.target.value)} inputMode="numeric" pattern="[0-9]*" maxLength={6} autoComplete="one-time-code" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-4 py-3 text-center text-base font-black tracking-[0.28em] outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" placeholder="000000" />
        <button type="button" disabled={!canRequestCode || sendingCode || countdown > 0} onClick={requestSmsCode} className="min-w-[108px] shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-black text-indigo-700 transition-colors hover:bg-indigo-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400">{sendingCode ? '发送中...' : countdown > 0 ? `${countdown}s 后重发` : '获取验证码'}</button>
      </div>
      {notice && <div role="status" className="mt-2 flex items-start gap-1.5 text-xs font-bold leading-5 text-emerald-700"><i className="ri-checkbox-circle-line mt-0.5" />{notice}</div>}
      {!notice && !canRequestCode && account && <p className="mt-2 text-xs font-medium text-slate-400">请先输入有效的{channel === 'phone' ? '手机号' : '邮箱地址'}</p>}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900" style={{ fontFamily: "'Inter', 'PingFang SC', sans-serif" }}>
      <div className="mx-auto grid min-h-screen max-w-6xl items-center gap-10 px-4 py-10 md:px-8 lg:grid-cols-[0.95fr_1.05fr]">
        <section className="hidden lg:block">
          <Link to="/" className="flex items-center gap-3">
            <img src="/logo.svg" alt="职引简历" className="h-11 w-11 rounded-xl object-contain" />
            <div>
              <div className="text-lg font-black text-slate-950">职引简历</div>
              <div className="text-xs font-bold text-slate-400">AI求职工作台</div>
            </div>
          </Link>
          <h1 className="mt-12 max-w-xl text-5xl font-black leading-tight text-slate-950">
            登录后继续保存你的求职材料版本
          </h1>
          <p className="mt-5 max-w-xl text-base leading-8 text-slate-600">
            支持手机号或邮箱注册登录，保存简历优化记录、面试准备内容、职业形象材料和会员额度。
          </p>
          <div className="mt-8 grid max-w-xl gap-3">
            {[
              ['ri-history-line', '云端保存优化历史'],
              ['ri-file-user-line', '跨设备继续编辑投递版本'],
              ['ri-vip-crown-line', '同步会员额度和订单状态'],
            ].map(([icon, text]) => (
              <div key={text} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm font-bold text-slate-600">
                <span className="grid h-9 w-9 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                  <i className={`${icon} text-lg`} />
                </span>
                {text}
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-[0_20px_60px_rgba(15,23,42,.08)] md:p-8">
          <Link to="/" className="mb-8 inline-flex items-center gap-2 text-sm font-bold text-slate-500 hover:text-slate-800">
            <i className="ri-arrow-left-line" />
            返回首页
          </Link>
          <div>
            <h2 className="text-2xl font-black text-slate-950">{wechatLink ? '绑定手机号并登录' : resetMode ? '重置密码' : mode === 'login' ? '登录账号' : '创建账号'}</h2>
            <p className="mt-2 text-sm font-medium text-slate-500">
              {wechatLink ? '微信授权成功。验证手机号后将自动绑定已有账号或创建新账号。' : resetMode ? '通过已绑定手机号或邮箱验证后设置新密码。' : mode === 'login' ? '使用手机号或邮箱进入你的工作台。' : '注册后可保存历史记录和会员额度。'}
            </p>
          </div>

          {!resetMode && !wechatLink && <div className="mt-6 grid grid-cols-2 rounded-lg bg-slate-100 p-1">
            {[
              ['login', '登录'],
              ['register', '注册'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setMode(value as 'login' | 'register');
                  setLoginMethod('password');
                  setSmsCode('');
                  setCountdown(0);
                  setNotice('');
                  setConfirmPassword('');
                  setTermsAccepted(false);
                  setError('');
                }}
                className={`h-10 rounded-md text-sm font-black transition-colors ${
                  mode === value ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>}

          {!wechatLink && <div className="mt-4 grid grid-cols-2 gap-2">
            {[
              ['phone', '手机号', 'ri-smartphone-line'],
              ['email', '邮箱', 'ri-mail-line'],
            ].map(([value, label, icon]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setChannel(value as 'phone' | 'email');
                  setLoginMethod('password');
                  setSmsCode('');
                  setCountdown(0);
                  setNotice('');
                  setAccount('');
                  setError('');
                }}
                className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg border text-sm font-black ${
                  channel === value
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-600'
                    : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
                }`}
              >
                <i className={icon} />
                {label}
              </button>
            ))}
          </div>}

        {!resetMode && !wechatLink && <form onSubmit={submit} className="mt-6 space-y-4">
          {mode === 'register' && (
            <div>
              <label className="mb-1.5 block text-xs font-black text-slate-500">昵称</label>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                placeholder="怎么称呼你，可不填"
              />
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-black text-slate-500">{channel === 'phone' ? '手机号' : '邮箱'}</label>
            <input
              type={channel === 'phone' ? 'tel' : 'email'}
              required
              value={account}
              onChange={(e) => updateAccount(e.target.value)}
              autoComplete={channel === 'phone' ? 'tel' : 'email'}
              className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
              placeholder={channel === 'phone' ? '请输入 11 位手机号' : 'you@example.com'}
            />
          </div>
          {(mode !== 'login' || loginMethod === 'password') && <div>
            <label className="mb-1.5 block text-xs font-black text-slate-500">密码</label>
            <input
              type="password"
              required
              minLength={mode === 'login' && !resetMode ? 6 : 10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
              placeholder={mode === 'login' ? '请输入密码' : '至少 10 位，包含字母和数字'}
            />
          </div>}
          {(mode === 'register' || (mode === 'login' && loginMethod === 'sms')) && (
            <div>
              <label className="mb-1.5 block text-xs font-black text-slate-500">验证码</label>
              <div className="flex gap-2">
                {verificationCodeField}
              </div>
            </div>
          )}
          {(mode === 'register' || resetMode) && (
            <div>
              <label className="mb-1.5 block text-xs font-black text-slate-500">确认密码</label>
              <input
                type="password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                placeholder="再输入一次密码"
              />
            </div>
          )}

          {mode === 'register' && !resetMode ? (
            <label className="flex cursor-pointer items-start gap-3 text-xs font-medium leading-5 text-slate-500">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => {
                  setTermsAccepted(e.target.checked);
                  if (e.target.checked) setError('');
                }}
                className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
              />
              <span>
                我已阅读并同意
                <Link to="/terms" target="_blank" className="mx-1 font-bold text-indigo-600 hover:text-indigo-700">《职引简历用户协议》</Link>
                和
                <Link to="/privacy" target="_blank" className="ml-1 font-bold text-indigo-600 hover:text-indigo-700">《职引简历隐私政策》</Link>
              </span>
            </label>
          ) : (
            <p className="text-center text-xs font-medium leading-5 text-slate-400">
              登录即表示你已阅读并同意
              <Link to="/terms" target="_blank" className="mx-1 text-slate-600 hover:text-indigo-600">用户协议</Link>
              和
              <Link to="/privacy" target="_blank" className="ml-1 text-slate-600 hover:text-indigo-600">隐私政策</Link>
            </p>
          )}

          {error && (
            <div className="rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-600">
              {error}
            </div>
          )}

          {mode === 'login' && !resetMode && <div className="flex items-center justify-between text-xs font-bold">
            <button type="button" onClick={() => { setLoginMethod(loginMethod === 'password' ? 'sms' : 'password'); setSmsCode(''); setCountdown(0); setNotice(''); setError(''); }} className="text-indigo-600">{loginMethod === 'password' ? '验证码登录' : '密码登录'}</button>
            <button type="button" onClick={() => { setResetMode(true); setLoginMethod('sms'); setSmsCode(''); setCountdown(0); setNotice(''); setConfirmPassword(''); setError(''); }} className="text-slate-500 hover:text-indigo-600">忘记密码？</button>
          </div>}
          <button
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-950 py-3.5 text-sm font-black text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <i className={loading ? 'ri-loader-4-line animate-spin' : 'ri-login-circle-line'} />
            {loading ? '处理中...' : resetMode ? '验证并重置密码' : mode === 'login' ? '登录' : '注册并登录'}
          </button>
        </form>}

        {(resetMode || wechatLink) && <form onSubmit={submit} className="mt-6 space-y-4">
          <div><label className="mb-1.5 block text-xs font-black text-slate-500">{wechatLink ? '手机号' : channel === 'phone' ? '手机号' : '邮箱'}</label><input type={wechatLink ? 'tel' : channel === 'phone' ? 'tel' : 'email'} required value={account} onChange={(e) => updateAccount(e.target.value)} autoComplete="tel" className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" placeholder={wechatLink ? '请输入用于绑定的手机号' : channel === 'phone' ? '请输入注册手机号' : '请输入注册邮箱'} /></div>
          {verificationCodeField}
          {!wechatLink && <><div><label className="mb-1.5 block text-xs font-black text-slate-500">新密码</label><input type="password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" placeholder="至少 10 位，包含字母和数字" /></div>
          <div><label className="mb-1.5 block text-xs font-black text-slate-500">确认新密码</label><input type="password" required minLength={10} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" className="w-full rounded-lg border border-slate-200 px-4 py-3 text-sm font-medium outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50" placeholder="再输入一次新密码" /></div></>}
          {error && <div className="rounded-lg border border-red-100 bg-red-50 px-4 py-3 text-sm font-bold text-red-600">{error}</div>}
          <button disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-950 py-3.5 text-sm font-black text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50">{loading ? '处理中...' : wechatLink ? '验证并完成微信登录' : '验证并重置密码'}</button>
          {!wechatLink && <button type="button" onClick={() => { setResetMode(false); setError(''); }} className="w-full text-sm font-bold text-slate-500">返回登录</button>}
        </form>}

        {!resetMode && !wechatLink && wechatUrl && <a href={wechatUrl} className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 text-sm font-black text-emerald-700 hover:bg-emerald-100"><i className="ri-wechat-line text-lg" />微信扫码登录</a>}

        {!resetMode && !wechatLink && <button
          onClick={() => {
            setMode(mode === 'login' ? 'register' : 'login');
            setLoginMethod('password');
            setSmsCode('');
            setCountdown(0);
            setNotice('');
            setConfirmPassword('');
            setTermsAccepted(false);
            setError('');
          }}
          className="mt-5 w-full text-sm font-bold text-slate-500 hover:text-indigo-600"
        >
          {mode === 'login' ? '还没有账号？立即注册' : '已有账号？返回登录'}
        </button>}
        </section>
      </div>
    </div>
  );
}
