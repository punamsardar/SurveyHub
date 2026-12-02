// import { useEffect, useState } from 'react';
// import { Link } from 'react-router-dom';
// import { ArrowRight, ClipboardList, CheckCircle2 } from 'lucide-react';
// import api from '../services/api';
// import Loading from '../components/Loading';
// import EmptyState from '../components/EmptyState';

// export default function AvailableSurveysPage() {
//   const [surveys, setSurveys] = useState([]);
//   const [submitted, setSubmitted] = useState({});
//   const [loading, setLoading] = useState(true);

//   useEffect(() => {
//     api.get('/surveys/available').then(async ({ data }) => {
//       setSurveys(data.surveys);
//       const checks = await Promise.all(data.surveys.map(async (survey) => {
//         const result = await api.get(`/responses/check/${survey._id}`);
//         return [survey._id, result.data.submitted];
//       }));
//       setSubmitted(Object.fromEntries(checks));
//     }).finally(() => setLoading(false));
//   }, []);

//   if (loading) return <Loading />;
//   return (
//     <div>
//       <div className="mb-6"><h1 className="text-2xl font-bold">Available surveys</h1><p className="mt-1 text-sm text-slate-500">Share your feedback by completing an open survey</p></div>
//       {surveys.length === 0 ? <EmptyState title="No surveys available" description="Published surveys will appear here." /> :
//         <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{surveys.map((survey) => (
//           <div key={survey._id} className="card flex min-h-52 flex-col p-5">
//             <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><ClipboardList size={20} /></div>
//             <h2 className="mt-4 font-semibold text-slate-900">{survey.title}</h2>
//             <p className="mt-2 line-clamp-3 flex-1 text-sm leading-6 text-slate-500">{survey.description || 'No description provided.'}</p>
//             <div className="mt-5 border-t border-slate-100 pt-4">
//               {submitted[survey._id] ? <div className="flex items-center gap-2 text-sm font-semibold text-emerald-600"><CheckCircle2 size={17} />Already submitted</div> :
//                 <Link to={`/surveys/${survey._id}`} className="flex items-center justify-between text-sm font-semibold text-brand-600">Take survey <ArrowRight size={17} /></Link>}
//             </div>
//           </div>
//         ))}</div>}
//     </div>
//   );
// }


import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardList,
  CheckCircle2,
  Search,
  X,
  Clock,
  HelpCircle,
  CalendarDays,
  History,
} from 'lucide-react';
import api from '../services/api';
import Loading from '../components/Loading';
import EmptyState from '../components/EmptyState';

export default function AvailableSurveysPage() {
  const [surveys, setSurveys] = useState([]);
  const [history, setHistory] = useState([]);
  const [submitted, setSubmitted] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // UI-only filter states
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    Promise.all([api.get('/surveys/available'), api.get('/responses/mine')])
      .then(([availableResult, historyResult]) => {
        const responses = historyResult.data.responses || [];
        setSurveys(availableResult.data.surveys);
        setHistory(responses);
        setSubmitted(Object.fromEntries(
          responses.map((response) => [String(response.surveyId), true])
        ));
      })
      .catch((err) => setError(err.response?.data?.message || 'Unable to load surveys'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading />;

  const completedCount = surveys.filter((s) => submitted[s._id]).length;
  const pendingCount = surveys.length - completedCount;

  const filteredSurveys = surveys.filter((survey) => {
    const isDone = Boolean(submitted[survey._id]);
    const matchesFilter =
      filter === 'all' ||
      (filter === 'pending' && !isDone) ||
      (filter === 'completed' && isDone);
    const query = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !query ||
      survey.title.toLowerCase().includes(query) ||
      (survey.description || '').toLowerCase().includes(query);
    return matchesFilter && matchesSearch;
  });

  const filterTabs = [
    { key: 'all', label: 'All', count: surveys.length },
    { key: 'pending', label: 'To do', count: pendingCount },
    { key: 'completed', label: 'Completed', count: completedCount },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Available surveys
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Share your feedback by completing an open survey
          </p>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}

        {surveys.length > 0 && (
          <div className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 shadow-sm sm:self-auto">
            <CheckCircle2 size={15} className="text-emerald-500" />
            <span className="tabular-nums">
              <strong className="font-semibold text-slate-900">
                {completedCount}
              </strong>{' '}
              of {surveys.length} completed
            </span>
          </div>
        )}
      </div>

      {/* Filter & Search Bar */}
      {surveys.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Status Filter Pills */}
          <div className="inline-flex rounded-xl border border-slate-200/80 bg-slate-100/70 p-1">
            {filterTabs.map((tab) => {
              const isActive = filter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilter(tab.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all duration-150 ${
                    isActive
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                      isActive
                        ? 'bg-brand-50 text-brand-600'
                        : 'bg-slate-200/70 text-slate-500'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search Input */}
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search surveys..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-8 pl-9 text-sm text-slate-700 placeholder:text-slate-400 transition-all focus:border-brand-600 focus:ring-2 focus:ring-brand-600/15 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Survey Grid / Empty States */}
      {surveys.length === 0 ? (
        <EmptyState
          title="No surveys available"
          description="Published surveys will appear here."
        />
      ) : filteredSurveys.length === 0 ? (
        <div className="card flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white px-6 py-14 text-center">
          <p className="text-sm font-semibold text-slate-900">
            No matching surveys
          </p>
          <p className="mt-1 text-sm text-slate-500">
            Try switching filters or clearing your search.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setSearchQuery('');
            }}
            className="mt-3 text-sm font-semibold text-brand-600 hover:underline"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredSurveys.map((survey) => {
            const isSubmitted = Boolean(submitted[survey._id]);

            return (
              <div
                key={survey._id}
                className={`card group flex min-h-56 flex-col rounded-2xl border bg-white p-5 transition-all duration-200 ${
                  isSubmitted
                    ? 'border-emerald-200/80 bg-emerald-50/20'
                    : 'border-slate-200/80 hover:-translate-y-1 hover:border-brand-600/30 hover:shadow-lg hover:shadow-slate-200/60'
                }`}
              >
                {/* Card Top Row */}
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 transition-transform duration-200 group-hover:scale-105 ${
                      isSubmitted
                        ? 'bg-emerald-50 text-emerald-600 ring-emerald-600/15'
                        : 'bg-brand-50 text-brand-600 ring-brand-600/15'
                    }`}
                  >
                    {isSubmitted ? (
                      <CheckCircle2 size={20} />
                    ) : (
                      <ClipboardList size={20} />
                    )}
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                      isSubmitted
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-amber-50 text-amber-700'
                    }`}
                  >
                    {isSubmitted ? (
                      <>
                        <CheckCircle2 size={12} />
                        Completed
                      </>
                    ) : (
                      <>
                        <Clock size={12} />
                        Open
                      </>
                    )}
                  </span>
                </div>

                {/* Title & Description */}
                <h2 className="mt-4 text-base font-semibold text-slate-900 transition-colors group-hover:text-brand-600">
                  {survey.title}
                </h2>
                <p className="mt-2 line-clamp-3 flex-1 text-sm leading-6 text-slate-500">
                  {survey.description || 'No description provided.'}
                </p>

                {/* Optional Question Count Metadata */}
                {Array.isArray(survey.questions) && (
                  <div className="mt-4 flex items-center gap-1.5 text-xs text-slate-400">
                    <HelpCircle size={13} />
                    <span>
                      {survey.questions.length}{' '}
                      {survey.questions.length === 1 ? 'question' : 'questions'}
                    </span>
                  </div>
                )}

                {/* Footer Action */}
                <div className="mt-4 border-t border-slate-100 pt-4">
                  {isSubmitted ? (
                    <div className="flex items-center gap-2 text-sm font-semibold text-emerald-600">
                      <CheckCircle2 size={17} />
                      <span>Already submitted</span>
                    </div>
                  ) : (
                    <Link
                      to={`/surveys/${survey._id}`}
                      className="flex items-center justify-between rounded-xl bg-brand-50/70 px-3.5 py-2.5 text-sm font-semibold text-brand-600 transition-all duration-200 hover:bg-brand-600 hover:text-white active:scale-[0.98]"
                    >
                      <span>Take survey</span>
                      <ArrowRight
                        size={17}
                        className="transition-transform duration-200 group-hover:translate-x-1"
                      />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <section className="card overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-700">
            <History size={17} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Submission history</h2>
            <p className="mt-0.5 text-xs text-slate-500">Surveys you have completed, including surveys that have since closed.</p>
          </div>
        </div>
        {history.length ? (
          <ul className="divide-y divide-slate-100">
            {history.map((response) => (
              <li key={`${response.surveyId}-${response.submittedAt}`} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-800">{response.surveyTitle}</p>
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <CalendarDays size={13} />
                    Submitted {new Date(response.submittedAt).toLocaleString()}
                  </p>
                </div>
                <span className="w-fit rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  Completed
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="px-5 py-8 text-center text-sm text-slate-500">
            Your completed surveys will appear here.
          </div>
        )}
      </section>
    </div>
  );
}