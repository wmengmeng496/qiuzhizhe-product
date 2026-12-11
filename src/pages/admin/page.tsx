import { useEffect, useMemo, useState } from 'react';
import { Activity, BookOpen, Bot, ChevronRight, Coins, CreditCard, Database, LogOut, RefreshCw, Save, Search, Settings, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { adminRequest } from '@/lib/api';
import AtsLibraryEditor, { type AtsLibrary } from './AtsLibraryEditor';
import AdminLogin from './components/AdminLogin';
import RecoveryRequests from './components/RecoveryRequests';
import AdminAccounts from './components/AdminAccounts';

type Section = 'overview' | 'users' | 'admins' | 'recovery' | 'orders' | 'usage' | 'credits' | 'events' | 'models' | 'ats';
type Row = Record<string, unknown>;

const sections: Array<{ id: Section; label: string; icon: typeof Users }> = [
  { id: 'overview', label: '经营总览', icon: Activity },
  { id: 'users', label: '用户管理', icon: Users },
  { id: 'admins', label: '管理员账号', icon: ShieldCheck },
  { id: 'recovery', label: '账号恢复', icon: ShieldAlert },
  { id: 'orders', label: '充值订单', icon: CreditCard },
  { id: 'usage', label: '额度消耗', icon: Database },
  { id: 'credits', label: '积分流水', icon: Coins },
  { id: 'events', label: '用户日志', icon: BookOpen },
  { id: 'models', label: '模型配置', icon: Bot },
  { id: 'ats', label: '职位与 ATS 库', icon: Settings },
];

function valueText(value: unknown) {
  if (value == null || value === '') return '-';
  if (typeof value === 'object') return JSON.stringify(value);
  if (/^\d{4}-\d{2}-\d{2}T/.test(String(value))) return new Date(String(value)).toLocaleString('zh-CN');
  return String(value);
}

function DataTable({ rows, actions }: { rows: Row[]; actions?: (row: Row) => React.ReactNode }) {
  const columns = useMemo(() => rows.length ? Object.keys(rows[0]).filter((key) => !['password_hash', 'api_key_encrypted'].includes(key)) : [], [rows]);
  if (!rows.length) return <div className="border border-dashed border-slate-300 py-16 text-center text-sm text-slate-400">暂无数据</div>;
  return <div className="overflow-auto border border-slate-200 bg-white"><table className="w-full min-w-[900px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{columns.map((column) => <th key={column} className="whitespace-nowrap border-b border-slate-200 px-3 py-3 font-bold">{column}</th>)}{actions && <th className="border-b border-slate-200 px-3 py-3">操作</th>}</tr></thead><tbody>{rows.map((row, index) => <tr key={String(row.id || row.user_id || index)} className="border-b border-slate-100 align-top hover:bg-slate-50">{columns.map((column) => <td key={column} className="max-w-[280px] break-words px-3 py-3 text-slate-700">{valueText(row[column])}</td>)}{actions && <td className="whitespace-nowrap px-3 py-2">{actions(row)}</td>}</tr>)}</tbody></table></div>;
}

export default function AdminPage() {
  const token = '';
  const [authenticated, setAuthenticated] = useState(false);
  const [section, setSection] = useState<Section>('overview');
  const [rows, setRows] = useState<Row[]>([]);
  const [overview, setOverview] = useState<Row | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [library, setLibrary] = useState<AtsLibrary | null>(null);
  const [model, setModel] = useState<Row>({ provider: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-5.4', apiKey: '', enabled: true });

  const verify = async () => {
    await adminRequest('/admin/auth/me', '');
    setAuthenticated(true);
  };

  useEffect(() => { verify().catch(() => setAuthenticated(false)); }, []);

  const load = async () => {
    if (!authenticated) return;
    setLoading(true); setError('');
    try {
      if (section === 'overview') { const data = await adminRequest<{ overview: Row }>('/admin/overview', token); setOverview(data.overview); return; }
      if (section === 'recovery' || section === 'admins') return;
      if (section === 'ats') { const data = await adminRequest<{ library: AtsLibrary }>('/admin/ats-library', token); setLibrary(data.library); return; }
      if (section === 'models') { const data = await adminRequest<{ items: Row[] }>('/admin/models', token); setRows(data.items); if (data.items[0]) setModel({ ...data.items[0], baseUrl: data.items[0].base_url, defaultModel: data.items[0].default_model, apiKey: '' }); return; }
      const data = await adminRequest<{ items: Row[] }>(`/admin/${section}?search=${encodeURIComponent(search)}`, token); setRows(data.items);
    } catch (err) { setError(err instanceof Error ? err.message : '加载失败'); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [authenticated, section]);

  if (!authenticated) return <AdminLogin onLogin={verify} />;
  const sectionMeta = sections.find((item) => item.id === section)!;
  return <div className="min-h-screen bg-slate-100 text-slate-900">
    <aside className="fixed inset-y-0 left-0 z-20 w-60 bg-slate-950 text-slate-300">
      <div className="flex h-16 items-center gap-3 border-b border-slate-800 px-5"><div className="grid h-8 w-8 place-items-center bg-emerald-500 font-black text-slate-950">职</div><div><div className="text-sm font-bold text-white">职引管理后台</div><div className="text-[10px] text-slate-500">PRIVATE CONSOLE</div></div></div>
      <nav className="p-3">{sections.map((item) => { const Icon=item.icon; return <button key={item.id} onClick={() => setSection(item.id)} className={`mb-1 flex h-10 w-full items-center gap-3 px-3 text-sm font-medium ${section===item.id?'bg-slate-800 text-white':'hover:bg-slate-900'}`}><Icon className="h-4 w-4" />{item.label}<ChevronRight className="ml-auto h-4 w-4 opacity-40" /></button>; })}</nav>
      <button onClick={async () => { try { await adminRequest('/admin/auth/logout','',{method:'POST'}); } finally { location.reload(); } }} className="absolute bottom-4 left-3 right-3 flex h-10 items-center gap-3 px-3 text-sm text-slate-400 hover:bg-slate-900 hover:text-white"><LogOut className="h-4 w-4" />退出后台</button>
    </aside>
    <main className="ml-60 min-h-screen">
      <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-6"><div><h1 className="font-bold">{sectionMeta.label}</h1><p className="text-xs text-slate-400">所有写操作均记录管理员事件日志</p></div><button onClick={load} className="flex h-9 items-center gap-2 border border-slate-300 px-3 text-xs font-bold"><RefreshCw className={`h-4 w-4 ${loading?'animate-spin':''}`} />刷新</button></header>
      <div className="p-6">
        {error && <div className="mb-4 border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
        {section === 'overview' && overview && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">{Object.entries(overview).map(([group, metrics]) => <div key={group} className="border border-slate-200 bg-white p-5"><div className="text-xs font-bold uppercase text-slate-400">{group}</div>{Object.entries(metrics as Row).map(([label,value]) => <div key={label} className="mt-3"><div className="text-2xl font-black">{valueText(value)}</div><div className="text-xs text-slate-500">{label}</div></div>)}</div>)}</div>}
        {section === 'recovery' && <RecoveryRequests token={token} />}
        {section === 'admins' && <AdminAccounts token={token} />}
        {!['overview','models','ats','recovery','admins'].includes(section) && <><div className="mb-4 flex gap-2"><div className="relative max-w-md flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input value={search} onChange={(event)=>setSearch(event.target.value)} onKeyDown={(event)=>event.key==='Enter'&&load()} className="h-9 w-full border border-slate-300 bg-white pl-9 pr-3 text-sm" placeholder="搜索邮箱、状态或事件" /></div><button onClick={load} className="bg-slate-900 px-4 text-xs font-bold text-white">查询</button></div><DataTable rows={rows} actions={section==='users'?(row)=><div className="flex gap-2"><button onClick={async()=>{const amount=Number(prompt('调整积分，正数增加、负数扣减'));if(!amount)return;const reason=prompt('调整原因')||'';if(!reason)return;await adminRequest(`/admin/users/${row.id}/credits`,token,{method:'POST',body:JSON.stringify({amount,reason})});load();}} className="border px-2 py-1 font-bold">调积分</button><button onClick={async()=>{const channel=confirm('确定使用手机号恢复？取消则使用邮箱。')?'phone':'email';const reason=prompt('发起自助恢复的原因')||'';if(reason.length<3)return;const data=await adminRequest<{destinationMasked:string}>(`/admin/auth/users/${row.id}/recovery/self-service`,token,{method:'POST',body:JSON.stringify({reason,channel})});alert(`验证码已发送至 ${data.destinationMasked}`);}} className="border px-2 py-1 font-bold">自助恢复</button><button onClick={async()=>{const reason=prompt('临时密码申请原因（至少 5 字）')||'';if(reason.length<5)return;const ticketReference=prompt('工单号')||'';if(!ticketReference)return;await adminRequest(`/admin/auth/users/${row.id}/recovery/temporary`,token,{method:'POST',body:JSON.stringify({reason,ticketReference})});alert('申请已提交，需要另一名安全管理员审批');}} className="border px-2 py-1 font-bold">临时密码</button><button onClick={async()=>{const reason=prompt(row.status==='suspended'?'解冻原因':'冻结原因')||'';if(reason.length<3)return;await adminRequest(`/admin/users/${row.id}/status`,token,{method:'PATCH',body:JSON.stringify({status:row.status==='suspended'?'active':'suspended',reason})});load();}} className="border px-2 py-1 font-bold">{row.status==='suspended'?'解冻':'冻结'}</button><button onClick={async()=>{const reason=prompt('强制下线原因')||'';if(reason.length<3)return;await adminRequest(`/admin/users/${row.id}/sessions/revoke`,token,{method:'POST',body:JSON.stringify({reason})});alert('已撤销全部用户会话和 OAuth 令牌');}} className="border px-2 py-1 font-bold">下线</button><select value={String(row.plan)} onChange={async(event)=>{await adminRequest(`/admin/users/${row.id}/plan`,token,{method:'PATCH',body:JSON.stringify({plan:event.target.value})});load();}} className="border px-2 py-1"><option>free</option><option>pro</option><option>ultimate</option></select></div>:section==='orders'?(row)=><select value={String(row.status)} onChange={async(event)=>{await adminRequest(`/admin/orders/${row.id}`,token,{method:'PATCH',body:JSON.stringify({status:event.target.value,adminNote:'后台操作'})});load();}} className="border px-2 py-1"><option>pending</option><option>approved</option><option>rejected</option><option>cancelled</option></select>:undefined} /></>}
        {section === 'models' && <div className="grid gap-6 xl:grid-cols-[420px_1fr]"><form className="space-y-4 border border-slate-200 bg-white p-5" onSubmit={async(event)=>{event.preventDefault();await adminRequest('/admin/models',token,{method:'PUT',body:JSON.stringify(model)});setModel({...model,apiKey:''});load();}}><h2 className="font-bold">模型 Provider 配置</h2>{[['name','配置名称'],['baseUrl','API Base URL'],['defaultModel','默认模型'],['apiKey','API Key（留空则不修改）']].map(([key,label])=><label key={key} className="block text-xs font-bold text-slate-600">{label}<input type={key==='apiKey'?'password':'text'} value={String(model[key]||'')} onChange={(event)=>setModel({...model,[key]:event.target.value})} className="mt-1 h-10 w-full border border-slate-300 px-3 text-sm" /></label>)}<label className="block text-xs font-bold text-slate-600">Provider<select value={String(model.provider)} onChange={(event)=>setModel({...model,provider:event.target.value})} className="mt-1 h-10 w-full border border-slate-300 px-3"><option value="openai">OpenAI Responses/Chat</option><option value="toapis">ToApis</option><option value="generic-chat-completion-api">Generic Chat Completion</option></select></label><button className="flex h-10 items-center gap-2 bg-slate-900 px-4 text-sm font-bold text-white"><Save className="h-4 w-4" />保存配置</button></form><DataTable rows={rows} /></div>}
        {section === 'ats' && library && <AtsLibraryEditor library={library} token={token} reload={load} />}
      </div>
    </main>
  </div>;
}
