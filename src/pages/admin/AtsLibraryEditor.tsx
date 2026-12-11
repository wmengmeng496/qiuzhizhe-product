import { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { adminRequest } from '@/lib/api';

type Mode = 'categories' | 'roles' | 'rules';
type Dimension = { label: string; weight: number };
export type AtsCategory = { id: string; name: string; description?: string; commonKeywords?: string[]; enabled?: boolean; sortOrder?: number };
export type AtsRole = { id: string; categoryId: string; name: string; description?: string; aliases?: string[]; keywords?: string[]; enabled?: boolean; sortOrder?: number };
export type AtsRule = { id: string; categoryId: string; dimensions: Record<string, Dimension>; impactPatterns?: string[]; enabled?: boolean };
export type AtsLibrary = { categories: AtsCategory[]; roles: AtsRole[]; ruleSets: Record<string, Omit<AtsRule, 'categoryId'>> };
type Item = AtsCategory | AtsRole | AtsRule;

const lines = (value: string) => value.split('\n').map((item) => item.trim()).filter(Boolean);

export default function AtsLibraryEditor({ library, token, reload }: { library: AtsLibrary; token: string; reload: () => Promise<void> }) {
  const [mode, setMode] = useState<Mode>('roles');
  const [selected, setSelected] = useState<Item | null>(null);
  const [error, setError] = useState('');
  const items = useMemo<Item[]>(() => {
    if (mode === 'categories') return library.categories;
    if (mode === 'roles') return library.roles;
    return Object.entries(library.ruleSets).map(([categoryId, rule]) => ({ ...rule, categoryId }));
  }, [library, mode]);

  useEffect(() => { setSelected(items[0] ? structuredClone(items[0]) : null); }, [items]);

  const save = async () => {
    if (!selected) return;
    setError('');
    try {
      const path = mode === 'categories' ? 'categories' : mode === 'roles' ? 'roles' : 'rules';
      await adminRequest(`/admin/ats-library/${path}/${selected.id}`, token, { method: 'PUT', body: JSON.stringify(selected) });
      await reload();
    } catch (err) { setError(err instanceof Error ? err.message : '保存失败'); }
  };

  return <div>
    <div className="mb-4 flex border-b border-slate-300">{([['categories', '职类库'], ['roles', '职位库'], ['rules', 'ATS 规则']] as Array<[Mode, string]>).map(([id, label]) => <button key={id} onClick={() => setMode(id)} className={`px-5 py-3 text-sm font-bold ${mode === id ? 'border-b-2 border-slate-950 text-slate-950' : 'text-slate-500'}`}>{label}</button>)}</div>
    {error && <div className="mb-4 border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
    <div className="grid gap-5 xl:grid-cols-[280px_1fr]">
      <div className="border border-slate-200 bg-white p-3">{items.map((item) => {
        const name = 'name' in item ? item.name : item.id;
        const categoryId = 'categoryId' in item ? item.categoryId : item.id;
        return <button key={item.id} onClick={() => setSelected(structuredClone(item))} className={`mb-1 w-full px-3 py-2 text-left text-sm ${selected?.id === item.id ? 'bg-slate-900 text-white' : 'hover:bg-slate-100'}`}><div className="font-bold">{name}</div><div className="text-[10px] opacity-60">{categoryId}</div></button>;
      })}</div>
      {selected && <section className="border border-slate-200 bg-white p-6">
        <div className="mb-6 flex items-center justify-between"><div><h2 className="font-bold">{'name' in selected ? selected.name : selected.id}</h2><p className="text-xs text-slate-400">{selected.id}</p></div><button onClick={save} className="flex h-9 items-center gap-2 bg-slate-900 px-4 text-xs font-bold text-white"><Save className="h-4 w-4" />保存配置</button></div>
        {mode === 'categories' && (() => { const item = selected as AtsCategory; return <div className="space-y-4"><label className="block text-xs font-bold">职类名称<input value={item.name} onChange={(event) => setSelected({ ...item, name: event.target.value })} className="mt-1 h-10 w-full border px-3" /></label><label className="block text-xs font-bold">说明<textarea value={item.description || ''} onChange={(event) => setSelected({ ...item, description: event.target.value })} className="mt-1 min-h-24 w-full border p-3" /></label><label className="block text-xs font-bold">通用 ATS 关键词（每行一个）<textarea value={(item.commonKeywords || []).join('\n')} onChange={(event) => setSelected({ ...item, commonKeywords: lines(event.target.value) })} className="mt-1 min-h-60 w-full border p-3" /></label></div>; })()}
        {mode === 'roles' && (() => { const item = selected as AtsRole; return <div className="space-y-4"><div className="grid gap-4 md:grid-cols-2"><label className="text-xs font-bold">职位名称<input value={item.name} onChange={(event) => setSelected({ ...item, name: event.target.value })} className="mt-1 h-10 w-full border px-3" /></label><label className="text-xs font-bold">所属职类<select value={item.categoryId} onChange={(event) => setSelected({ ...item, categoryId: event.target.value })} className="mt-1 h-10 w-full border px-3">{library.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div><label className="block text-xs font-bold">职位说明<textarea value={item.description || ''} onChange={(event) => setSelected({ ...item, description: event.target.value })} className="mt-1 min-h-20 w-full border p-3" /></label><div className="grid gap-4 lg:grid-cols-2"><label className="block text-xs font-bold">职位别名（每行一个）<textarea value={(item.aliases || []).join('\n')} onChange={(event) => setSelected({ ...item, aliases: lines(event.target.value) })} className="mt-1 min-h-60 w-full border p-3" /></label><label className="block text-xs font-bold">ATS 关键词（每行一个）<textarea value={(item.keywords || []).join('\n')} onChange={(event) => setSelected({ ...item, keywords: lines(event.target.value) })} className="mt-1 min-h-60 w-full border p-3" /></label></div></div>; })()}
        {mode === 'rules' && (() => { const item = selected as AtsRule; return <div className="space-y-5"><div className="text-sm font-bold">评分维度与权重</div>{Object.entries(item.dimensions || {}).map(([key, dimension]) => <div key={key} className="grid items-center gap-3 border-b border-slate-100 pb-3 md:grid-cols-[180px_1fr_120px]"><code className="text-xs text-slate-500">{key}</code><input value={dimension.label} onChange={(event) => setSelected({ ...item, dimensions: { ...item.dimensions, [key]: { ...dimension, label: event.target.value } } })} className="h-9 border px-3 text-sm" /><input type="number" min="0" max="100" value={dimension.weight} onChange={(event) => setSelected({ ...item, dimensions: { ...item.dimensions, [key]: { ...dimension, weight: Number(event.target.value) } } })} className="h-9 border px-3 text-sm" /></div>)}<div className="text-right text-sm font-bold">权重合计：{Object.values(item.dimensions || {}).reduce((sum, dimension) => sum + Number(dimension.weight || 0), 0)}%</div><label className="block text-xs font-bold">结果与影响关键词（每行一个）<textarea value={(item.impactPatterns || []).join('\n')} onChange={(event) => setSelected({ ...item, impactPatterns: lines(event.target.value) })} className="mt-1 min-h-52 w-full border p-3" /></label></div>; })()}
      </section>}
    </div>
  </div>;
}
