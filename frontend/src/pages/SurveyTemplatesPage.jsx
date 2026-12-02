import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Search, Sparkles } from 'lucide-react';
import { surveyTemplates } from '../data/surveyTemplates';

export default function SurveyTemplatesPage() {
  const navigate = useNavigate();
  const [category, setCategory] = useState('All templates');
  const [search, setSearch] = useState('');
  const categories = useMemo(
    () => ['All templates', ...new Set(surveyTemplates.map((template) => template.category))],
    []
  );
  const visibleTemplates = surveyTemplates.filter((template) => {
    const matchesCategory = category === 'All templates' || template.category === category;
    const query = search.trim().toLocaleLowerCase();
    const matchesSearch = !query ||
      `${template.name} ${template.category} ${template.description}`.toLocaleLowerCase().includes(query);
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="mx-auto max-w-7xl pb-12">
      <header className="mb-8 overflow-hidden rounded-3xl bg-gradient-to-br from-violet-700 via-brand-700 to-indigo-800 p-6 text-white shadow-lg shadow-brand-900/10 sm:p-9">
        <div className="max-w-2xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-violet-100 ring-1 ring-white/15">
            <Sparkles size={14} />
            Ready-to-use survey blueprints
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Start with a proven template</h1>
          <p className="mt-2 text-sm leading-6 text-violet-100 sm:text-base">
            Choose a professionally structured starting point, then tailor the questions and branching to your needs.
          </p>
        </div>
      </header>

      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" aria-label="Filter templates by category">
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              className={`rounded-full px-3.5 py-2 text-xs font-semibold transition-colors ${
                category === item
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-600 hover:border-brand-200 hover:text-brand-700'
              }`}
            >
              {item}
            </button>
          ))}
        </div>
        <label className="relative block w-full lg:max-w-xs">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            className="input pl-10"
            aria-label="Search survey templates"
            placeholder="Search templates"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </div>

      {visibleTemplates.length ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleTemplates.map((template, index) => (
            <article
              key={template.id}
              className="group flex min-h-64 flex-col rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lg hover:shadow-brand-900/5"
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                  ['bg-violet-50 text-violet-700', 'bg-blue-50 text-blue-700', 'bg-emerald-50 text-emerald-700'][index % 3]
                }`}>
                  <CheckCircle2 size={20} />
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                  {template.category}
                </span>
              </div>
              <h2 className="text-base font-semibold text-slate-900">{template.name}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">{template.description}</p>
              <div className="mt-4 flex flex-wrap gap-1.5">
                {Array.from(new Set(template.questions.map((question) => question.type))).map((type) => (
                  <span key={type} className="rounded-md border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-500">
                    {type.replace('-', ' ')}
                  </span>
                ))}
                <span className="rounded-md border border-slate-200 px-2 py-1 text-[10px] font-medium text-slate-500">
                  {template.questions.length} questions
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/admin/surveys/new?template=${encodeURIComponent(template.id)}`)}
                className="mt-auto inline-flex items-center justify-center gap-2 rounded-xl bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-700 transition-colors group-hover:bg-brand-600 group-hover:text-white"
              >
                Use this template
                <ArrowRight size={16} />
              </button>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-800">No templates match your search</p>
          <p className="mt-1 text-sm text-slate-500">Try a different search term or category.</p>
        </div>
      )}
    </div>
  );
}
