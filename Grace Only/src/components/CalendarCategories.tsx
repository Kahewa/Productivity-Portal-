import { useState, type FormEvent } from 'react';
import { Pencil, X } from 'lucide-react';
import type { CalendarCategory } from '../types';
import { uid } from '../utils/billing';

interface CalendarCategoriesProps {
  categories: CalendarCategory[];
  accent: string;
  onSave: (category: CalendarCategory) => void;
  onClose: () => void;
}

export default function CalendarCategories({ categories, accent, onSave, onClose }: CalendarCategoriesProps) {
  const [draft, setDraft] = useState({ id: '', label: '', color: accent });
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = draft.label.trim();
    if (!label) {
      setError('Enter a category name.');
      return;
    }
    if (categories.some((category) =>
      category.id !== draft.id && category.label.toLowerCase() === label.toLowerCase())) {
      setError('A category already uses this name.');
      return;
    }
    const category = { ...draft, id: draft.id || uid(), label };
    onSave(category);
    setDraft({ id: '', label: '', color: accent });
    setError('');
  }

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/30 p-4" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-labelledby="calendar-categories-title"
        onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}
        className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-5 shadow-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="calendar-categories-title" className="text-lg font-semibold text-slate-900">Event categories</h2>
          <button type="button" onClick={onClose} aria-label="Close categories" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        <ul className="mb-4 divide-y divide-slate-100">
          {categories.map((category) => (
            <li key={category.id} className="flex items-center gap-2.5 py-2 text-sm text-slate-700">
              <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: category.color }} />
              <span className="min-w-0 flex-1 break-words">{category.label}</span>
              <button type="button" aria-label={`Edit ${category.label}`}
                onClick={() => { setDraft(category); setError(''); }}
                className="rounded-lg p-1.5 hover:bg-slate-100">
                <Pencil size={15} />
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={submit} className="space-y-3">
          <div className="flex items-end gap-3">
            <label className="min-w-0 flex-1 text-sm text-slate-700">Name
              <input autoFocus required maxLength={40} value={draft.label}
                onChange={(event) => { setDraft({ ...draft, label: event.target.value }); setError(''); }}
                className="mt-1 block w-full rounded-lg border border-slate-200 px-3 py-2" />
            </label>
            <label className="text-sm text-slate-700">Color
              <input type="color" value={draft.color} onChange={(event) => setDraft({ ...draft, color: event.target.value })}
                className="mt-1 block h-10 w-14 cursor-pointer rounded-lg border border-slate-200 bg-white p-1" />
            </label>
          </div>
          {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" className="accent-fill rounded-lg px-4 py-2 text-sm font-semibold text-white">
              {draft.id ? 'Save changes' : 'Add category'}
            </button>
            {draft.id && (
              <button type="button" onClick={() => { setDraft({ id: '', label: '', color: accent }); setError(''); }}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
                Cancel edit
              </button>
            )}
          </div>
        </form>
      </section>
    </div>
  );
}
