import { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { adminRequest } from '@/lib/api';

type BootstrapResult = { success: true; admin: { username: string }; totpSecret: string; otpauthUrl: string };

export default function AdminLogin({ onLogin }: { onLogin: () => Promise<void> }) {
  const [initialized, setInitialized] = useState<boolean | null>(null);
  const [bootstrapToken, setBootstrapToken] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState('');
  const [code, setCode] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    adminRequest<{ initialized: boolean }>('/admin/auth/bootstrap/status', '').then((data) => setInitialized(data.initialized)).catch((err) => setError(err instanceof Error ? err.message : '无法检查管理员状态'));
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setLoading(true); setError('');
    try {
      if (initialized === false) {
        const data = await adminRequest<BootstrapResult>('/admin/auth/bootstrap', '', { method: 'POST', body: JSON.stringify({ bootstrapToken, username, displayName, password }) });
        setTotpSecret(data.totpSecret); setInitialized(true); setPassword('');
        return;
      }
      if (!challenge) {
        const data = await adminRequest<{ challenge: string }>('/admin/auth/login/password', '', { method: 'POST', body: JSON.stringify({ username, password }) });
        setChallenge(data.challenge);
      } else {
        await adminRequest<{ success: true }>('/admin/auth/login/totp', '', { method: 'POST', body: JSON.stringify({ challenge, code }) });
        await onLogin();
      }
    } catch (err) { setError(err instanceof Error ? err.message : '验证失败'); }
    finally { setLoading(false); }
  };

  if (initialized == null) return <main className="grid min-h-screen place-items-center bg-slate-950 text-sm text-slate-400">正在检查管理员状态…</main>;
  return <main className="grid min-h-screen place-items-center bg-slate-950 px-4"><form className="w-full max-w-sm border border-slate-800 bg-slate-900 p-8" onSubmit={submit}>
    <div className="mb-8 flex h-11 w-11 items-center justify-center bg-emerald-500 text-slate-950"><ShieldCheck className="h-6 w-6" /></div>
    <h1 className="text-xl font-bold text-white">{initialized ? '职引管理后台' : '初始化管理后台'}</h1>
    <p className="mt-2 text-sm leading-6 text-slate-400">{initialized ? '管理员账号使用密码和动态验证码双重验证。' : '仅首次部署可用。引导令牌来自服务端 ADMIN_TOKEN。'}</p>
    {totpSecret && <div className="mt-5 border border-amber-700 bg-amber-950 p-4 text-xs leading-6 text-amber-200"><strong className="block text-amber-100">立即保存到身份验证器，仅显示一次</strong><code className="break-all">{totpSecret}</code></div>}
    {initialized === false && <><label className="mt-6 block text-xs font-bold text-slate-300">引导令牌</label><input type="password" value={bootstrapToken} onChange={(event) => setBootstrapToken(event.target.value)} className="mt-2 h-11 w-full border border-slate-700 bg-slate-950 px-3 text-sm text-white" /><label className="mt-4 block text-xs font-bold text-slate-300">显示名称</label><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} className="mt-2 h-11 w-full border border-slate-700 bg-slate-950 px-3 text-sm text-white" /></>}
    {!challenge ? <><label className="mt-4 block text-xs font-bold text-slate-300">管理员账号</label><input autoFocus value={username} onChange={(event) => setUsername(event.target.value)} className="mt-2 h-11 w-full border border-slate-700 bg-slate-950 px-3 text-sm text-white outline-none focus:border-emerald-500" /><label className="mt-4 block text-xs font-bold text-slate-300">密码</label><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 h-11 w-full border border-slate-700 bg-slate-950 px-3 text-sm text-white outline-none focus:border-emerald-500" /></> : <><label className="mt-7 block text-xs font-bold text-slate-300">TOTP 动态验证码</label><input autoFocus inputMode="numeric" maxLength={6} value={code} onChange={(event) => setCode(event.target.value)} className="mt-2 h-11 w-full border border-slate-700 bg-slate-950 px-3 text-center text-lg tracking-[.3em] text-white outline-none focus:border-emerald-500" placeholder="000000" /><button type="button" onClick={() => { setChallenge(''); setCode(''); }} className="mt-3 text-xs font-bold text-slate-400">返回账号验证</button></>}
    {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}
    <button type="submit" disabled={loading || !username || !password && !challenge || Boolean(challenge) && code.length !== 6} className="mt-6 flex h-11 w-full items-center justify-center gap-2 bg-emerald-500 text-sm font-bold text-slate-950 disabled:opacity-50"><KeyRound className="h-4 w-4" />{loading ? '正在处理' : initialized === false ? '创建超级管理员' : challenge ? '验证并进入' : '下一步'}</button>
  </form></main>;
}
