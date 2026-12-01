/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import * as React from 'react';
import { useState } from 'react';
import {
  Plus, X, Pencil, Trash2, Sheet, FileText, Globe, Folder, BookOpen, Briefcase, GraduationCap, Lightbulb,
  Link as LinkIcon, Calendar, Wallet, Palette, ShoppingCart, Heart, Star, Music, ClipboardList, Mail, Video, Image
} from 'lucide-react';
import { LinkCard, UserData } from '../types';

interface DataBankProps {
  data: UserData;
  onUpdate: (data: UserData) => void;
}

const COLORS = ['#F43F5E', '#F97316', '#F59E0B', '#10B981', '#14B8A6', '#0EA5E9', '#6366F1', '#A855F7', '#EC4899', '#64748B'];
const ICONS: Record<string, typeof LinkIcon> = {
  sheet: Sheet, form: ClipboardList, doc: FileText, web: Globe, folder: Folder, book: BookOpen,
  work: Briefcase, study: GraduationCap, idea: Lightbulb, link: LinkIcon, calendar: Calendar, money: Wallet,
  art: Palette, shop: ShoppingCart, heart: Heart, star: Star, music: Music, mail: Mail, video: Video, image: Image
};

function CardIcon({ name, size }: { name?: string; size: number }) {
  const Icon = (name && ICONS[name]) || LinkIcon;
  return <Icon size={size} strokeWidth={1.8} />;
}

const empty = { title: '', url: '', color: COLORS[5], icon: 'sheet' };

function normalizeUrl(url: string) {
  const u = url.trim();
  return /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`;
}

export default function DataBank({ data, onUpdate }: DataBankProps) {
  const saved = data.links || [];
  const [dragId, setDragId] = useState<string | null>(null);
  const [preview, setPreview] = useState<LinkCard[] | null>(null);
  const links = preview || saved;

  const dragOver = (e: React.DragEvent, overId: string) => {
    e.preventDefault();
    if (!dragId || dragId === overId) return;
    const list = [...links];
    const from = list.findIndex((l) => l.id === dragId);
    const to = list.findIndex((l) => l.id === overId);
    if (from < 0 || to < 0) return;
    list.splice(to, 0, list.splice(from, 1)[0]);
    setPreview(list);
  };
  const endDrag = (commit: boolean) => {
    if (commit && preview) onUpdate({ ...data, links: preview });
    setDragId(null);
    setPreview(null);
  };
  const [editing, setEditing] = useState<string | null>(null); // card id, 'new', or null
  const [form, setForm] = useState(empty);

  const openNew = () => { setForm(empty); setEditing('new'); };
  const openEdit = (card: LinkCard) => { setForm(card); setEditing(card.id); };
  const close = () => setEditing(null);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.url.trim()) return;
    const card = { ...form, title: form.title.trim(), url: normalizeUrl(form.url) };
    const next = editing === 'new'
      ? [...links, { ...card, id: crypto.randomUUID() }]
      : links.map((l) => (l.id === editing ? { ...l, ...card } : l));
    onUpdate({ ...data, links: next });
    close();
  };

  const remove = (id: string) => {
    if (!window.confirm('Delete this card?')) return;
    onUpdate({ ...data, links: links.filter((l) => l.id !== id) });
    close();
  };

  return (
    <div className="h-full w-full overflow-y-auto">
      <div className="max-w-5xl mx-auto px-4 md:px-8 py-5 md:py-7 space-y-6 pb-28 md:pb-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-[28px] font-bold text-slate-900 tracking-tight">Data Bank</h1>
            <p className="text-xs text-slate-500 mt-1">{links.length} saved link{links.length === 1 ? '' : 's'}</p>
          </div>
          <button onClick={openNew} className="accent-fill flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-white text-sm font-semibold">
            <Plus size={16} /> Add Card
          </button>
        </header>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {links.map((card) => (
            <div
              key={card.id}
              draggable
              onDragStart={(e) => { setDragId(card.id); e.dataTransfer.effectAllowed = 'move'; }}
              onDragOver={(e) => dragOver(e, card.id)}
              onDrop={(e) => { e.preventDefault(); endDrag(true); }}
              onDragEnd={() => endDrag(false)}
              className={`group relative aspect-square cursor-grab active:cursor-grabbing transition-opacity ${dragId === card.id ? 'opacity-40' : ''}`}
            >
              <a
                href={card.url}
                target="_blank"
                rel="noopener noreferrer"
                className="glass h-full w-full rounded-3xl p-4 flex flex-col items-center justify-center gap-3 text-center text-slate-800 hover:-translate-y-0.5 hover:shadow-lg transition-all"
                style={{ background: `linear-gradient(145deg, ${card.color}38, rgba(255,255,255,0.62) 60%)` }}
                title={card.url}
                draggable={false}
              >
                <span
                  className="w-14 h-14 md:w-16 md:h-16 rounded-2xl flex items-center justify-center text-white"
                  style={{ background: card.color, boxShadow: `0 10px 24px -8px ${card.color}aa, inset 0 1px 0 rgba(255,255,255,0.45)` }}
                >
                  <CardIcon name={card.icon} size={28} />
                </span>
                <span className="font-semibold text-sm leading-tight line-clamp-2 break-words">{card.title}</span>
              </a>
              <button
                onClick={() => openEdit(card)}
                className="absolute top-2 right-2 p-1.5 rounded-lg bg-white/70 text-slate-600 opacity-100 md:opacity-0 group-hover:opacity-100 hover:bg-white transition-opacity"
                aria-label={`Edit ${card.title}`}
              >
                <Pencil size={13} />
              </button>
            </div>
          ))}
          <button
            onClick={openNew}
            className="glass aspect-square rounded-3xl border-2 !border-dashed !border-slate-300 text-slate-400 hover:text-slate-600 hover:border-slate-400 flex flex-col items-center justify-center gap-2 transition-colors"
          >
            <Plus size={28} />
            <span className="text-sm font-semibold">Add Card</span>
          </button>
        </div>
      </div>

      {editing && (
        <div className="fixed inset-0 z-[60] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={close}>
          <form onSubmit={save} onClick={(e) => e.stopPropagation()} className="bg-white rounded-3xl p-6 w-full max-w-sm space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">{editing === 'new' ? 'New card' : 'Edit card'}</h2>
              <button type="button" onClick={close} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
            </div>

            <div className="glass mx-auto w-28 h-28 rounded-3xl flex flex-col items-center justify-center gap-2 text-slate-800" style={{ background: `linear-gradient(145deg, ${form.color}38, rgba(255,255,255,0.62) 60%)` }}>
              <span className="w-11 h-11 rounded-xl flex items-center justify-center text-white" style={{ background: form.color, boxShadow: `0 8px 18px -6px ${form.color}aa` }}>
                <CardIcon name={form.icon} size={22} />
              </span>
              <span className="text-[10px] font-semibold truncate max-w-[88px]">{form.title || 'Title'}</span>
            </div>

            <input autoFocus required placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-slate-400" />
            <input required placeholder="Link (e.g. docs.google.com/...)" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm outline-none focus:border-slate-400" />

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">Colour</p>
              <div className="flex flex-wrap gap-2 items-center">
                {COLORS.map((c) => (
                  <button key={c} type="button" onClick={() => setForm({ ...form, color: c })} aria-label={c}
                    className={`w-7 h-7 rounded-full transition-transform ${form.color === c ? 'ring-2 ring-offset-2 ring-slate-700 scale-110' : ''}`}
                    style={{ background: c }} />
                ))}
                <input type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })}
                  className="w-7 h-7 rounded-full cursor-pointer border-0 p-0" title="Custom colour" />
              </div>
            </div>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">Icon</p>
              <div className="grid grid-cols-10 gap-1">
                {Object.keys(ICONS).map((key) => (
                  <button key={key} type="button" onClick={() => setForm({ ...form, icon: key })} title={key} aria-label={key}
                    className={`h-8 rounded-lg flex items-center justify-center ${form.icon === key ? 'text-white' : 'text-slate-600 hover:bg-slate-100'}`}
                    style={form.icon === key ? { background: form.color } : undefined}>
                    <CardIcon name={key} size={16} />
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              {editing !== 'new' && (
                <button type="button" onClick={() => remove(editing)} className="px-3 py-2.5 rounded-xl text-rose-600 hover:bg-rose-50"><Trash2 size={16} /></button>
              )}
              <button type="submit" className="accent-fill flex-1 py-2.5 rounded-xl text-white text-sm font-semibold">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
