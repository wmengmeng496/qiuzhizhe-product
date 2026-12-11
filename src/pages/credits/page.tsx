import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getCredits } from '@/lib/api';

export default function CreditsPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof getCredits>> | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { getCredits().then(setData).catch(() => setError(true)); }, []);
  return <div className="min-h-[calc(100vh-56px)]"><main className="mx-auto max-w-4xl px-4 py-6 md:px-8">
    <div className="mb-6 flex items-end justify-between gap-4"><div><h1 className="text-2xl font-black text-slate-950">积分账单</h1><p className="mt-2 text-sm font-bold text-slate-500">查看当前积分余额、累计获得和每笔调整记录。</p></div><Link to="/workspace" className="inline-flex h-10 items-center bg-slate-950 px-4 text-sm font-black text-white">回到工作台</Link></div>
    {data && <div className="mb-5 grid gap-3 sm:grid-cols-3">{[['当前余额',data.account.balance],['累计获得',data.account.lifetime_earned],['累计消耗',data.account.lifetime_spent]].map(([label,value])=><div key={String(label)} className="border border-slate-200 bg-white p-5"><div className="text-xs font-bold text-slate-400">{label}</div><div className="mt-2 text-3xl font-black text-slate-950">{value}</div></div>)}</div>}
    <section className="border border-slate-200 bg-white"><div className="border-b border-slate-200 px-5 py-4 text-sm font-black">积分流水</div><div className="divide-y divide-slate-100">{data?.items.map((item)=><div key={item.id} className="flex items-center justify-between gap-4 px-5 py-4"><div><div className="text-sm font-bold text-slate-800">{item.reason}</div><div className="mt-1 text-xs text-slate-400">{new Date(item.created_at).toLocaleString('zh-CN')} · {item.transaction_type}</div></div><div className={`text-lg font-black ${item.amount>=0?'text-emerald-600':'text-rose-600'}`}>{item.amount>=0?'+':''}{item.amount}<div className="text-right text-[10px] font-medium text-slate-400">余额 {item.balance_after}</div></div></div>)}{!data&&!error&&<div className="py-12 text-center text-sm text-slate-400">正在读取积分账单...</div>}{error&&<div className="py-12 text-center text-sm text-rose-500">积分账单读取失败</div>}{data&&data.items.length===0&&<div className="py-12 text-center text-sm text-slate-400">暂无积分流水</div>}</div></section>
  </main></div>;
}
