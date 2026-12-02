// import { useEffect, useState } from 'react';
// import { Link } from 'react-router-dom';
// import { BarChart3, Edit, Lock, Plus, Trash2, Upload } from 'lucide-react';
// import api from '../services/api';
// import Loading from '../components/Loading';
// import EmptyState from '../components/EmptyState';
// import StatusBadge from '../components/StatusBadge';

// export default function SurveyListPage() {
//   const [surveys, setSurveys] = useState([]);
//   const [loading, setLoading] = useState(true);
//   const [error, setError] = useState('');

//   async function load() {
//     setLoading(true);
//     try { const { data } = await api.get('/surveys'); setSurveys(data.surveys); }
//     catch (err) { setError(err.response?.data?.message || 'Unable to load surveys'); }
//     finally { setLoading(false); }
//   }
//   useEffect(() => { load(); }, []);

//   async function action(id, method, path) {
//     if (path === 'delete') return;
//     try { await api[method](`/surveys/${id}${path === 'delete' ? '' : `/${path}`}`); await load(); }
//     catch (err) { setError(err.response?.data?.message || 'Action failed'); }
//   }

//   if (loading) return <Loading />;
//   return (
//     <div>
//       <div className="mb-6 flex items-center justify-between"><div><h1 className="text-2xl font-bold">My surveys</h1><p className="mt-1 text-sm text-slate-500">Create, manage and review surveys</p></div><Link to="/admin/surveys/new" className="btn-primary"><Plus size={18} />Create survey</Link></div>
//       {error && <div className="mb-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
//       {surveys.length === 0 ? <EmptyState title="No surveys yet" description="Create your first survey to start collecting feedback." action={<Link to="/admin/surveys/new" className="btn-primary">Create survey</Link>} /> :
//         <div className="space-y-3">{surveys.map((survey) => (
//           <div key={survey._id} className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
//             <div><div className="flex items-center gap-3"><h2 className="font-semibold">{survey.title}</h2><StatusBadge status={survey.status} /></div><p className="mt-1 text-sm text-slate-500">{survey.questions.length} questions · {survey.responseCount || 0} responses · Updated {new Date(survey.updatedAt).toLocaleDateString()}</p></div>
//             <div className="flex flex-wrap gap-2">
//               {survey.status === 'draft' && <><Link to={`/admin/surveys/${survey._id}/edit`} className="btn-secondary"><Edit size={16} />Edit</Link><button onClick={() => action(survey._id, 'patch', 'publish')} className="btn-secondary"><Upload size={16} />Publish</button><button onClick={() => action(survey._id, 'delete', 'delete')} className="rounded-lg p-2.5 text-red-600 hover:bg-red-50" title="Delete"><Trash2 size={18} /></button></>}
//               {survey.status === 'published' && <button onClick={() => action(survey._id, 'patch', 'close')} className="btn-secondary"><Lock size={16} />Close</button>}
//               <Link to={`/admin/surveys/${survey._id}/results`} className="btn-secondary"><BarChart3 size={16} />Results</Link>
//             </div>
//           </div>
//         ))}</div>}
//     </div>
//   );
// }


import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Edit,
  Lock,
  Plus,
  Trash2,
  Upload,
  Search,
  X,
  AlertCircle,
  HelpCircle,
  MessageSquare,
  Calendar,
CopyPlus,
Archive,
RotateCcw,
} from 'lucide-react';
import api from '../services/api';
import Loading from '../components/Loading';
import EmptyState from '../components/EmptyState';
import StatusBadge from '../components/StatusBadge';
import { useToast } from '../context/ToastContext';

export default function SurveyListPage() {
  const navigate = useNavigate();
  const { notify } = useToast();
  const deleteInProgressRef = useRef(false);
  const [surveys, setSurveys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleteError, setDeleteError] = useState('');
  const [deletingSurveyId, setDeletingSurveyId] = useState('');
  const [sortBy, setSortBy] = useState('newest');

  // UI-only filter states
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  async function load() {
    setLoading(true);
    try {
      const { data } = await api.get('/surveys');
      setSurveys(data.surveys);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load surveys');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function action(id, method, path) {
    try {
      await api[method](`/surveys/${id}/${path}`);
      const successMessages = {
        publish: 'Survey published successfully.',
        close: 'Survey closed successfully.',
        reopen: 'Survey reopened successfully.',
        archive: 'Survey archived successfully.'
      };
      if (successMessages[path]) notify('success', successMessages[path]);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || 'Action failed');
    }
  }

  if (loading) return <Loading />;

  const filterTabs = [
    { key: 'all', label: 'All', count: surveys.length },
    {
      key: 'published',
      label: 'Published',
      count: surveys.filter((s) => s.status === 'published').length,
    },
    {
      key: 'draft',
      label: 'Drafts',
      count: surveys.filter((s) => s.status === 'draft').length,
    },
    {
      key: 'closed',
      label: 'Closed',
      count: surveys.filter((s) => s.status === 'closed').length,
    },
    {
      key: 'archived',
      label: 'Archived',
      count: surveys.filter((s) => s.status === 'archived').length,
    },
  ];

  const filteredSurveys = surveys.filter((survey) => {
    const matchesStatus =
      statusFilter === 'all' || survey.status === statusFilter;
    const matchesSearch = survey.title
      .toLowerCase()
      .includes(searchQuery.trim().toLowerCase());
    return matchesStatus && matchesSearch;
  }).sort((a, b) => {
    if (sortBy === 'title') return a.title.localeCompare(b.title);
    if (sortBy === 'responses') return (b.responseCount || 0) - (a.responseCount || 0);
    if (sortBy === 'oldest') return new Date(a.updatedAt) - new Date(b.updatedAt);
    return new Date(b.updatedAt) - new Date(a.updatedAt);
  });

  async function duplicateSurvey(surveyId) {
    setError('');
    try {
      const { data } = await api.post(`/surveys/${surveyId}/duplicate`);
      notify('success', 'Survey duplicated successfully.');
      navigate(`/admin/surveys/${data.survey._id}/edit`);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to duplicate survey');
    }
  }

  async function confirmDeleteSurvey() {
    if (!pendingDelete || deleteInProgressRef.current) return;
    const surveyId = pendingDelete._id;
    deleteInProgressRef.current = true;
    setDeletingSurveyId(surveyId);
    setDeleteError('');
    setError('');
    try {
      await api.delete(`/surveys/${surveyId}`);
      setSurveys((items) => items.filter((survey) => survey._id !== surveyId));
      setPendingDelete(null);
      notify('success', 'Survey deleted successfully.');
    } catch (deleteRequestError) {
      const message = deleteRequestError.response?.data?.message ||
        'Unable to delete survey. Please try again.';
      setDeleteError(message);
      notify('error', message);
    } finally {
      deleteInProgressRef.current = false;
      setDeletingSurveyId('');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My surveys
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Create, manage and review surveys
          </p>
        </div>
        <Link
          to="/admin/surveys/new"
          className="btn-primary group inline-flex items-center justify-center gap-2 shadow-sm shadow-brand-600/20 transition-all duration-200 hover:shadow-md active:scale-[0.98]"
        >
          <Plus
            size={18}
            className="transition-transform duration-200 group-hover:rotate-90"
          />
          <span>Create survey</span>
        </Link>
      </div>

      {/* Dismissible Error Alert */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="rounded-md p-0.5 text-red-400 transition-colors hover:bg-red-100 hover:text-red-600"
            aria-label="Dismiss error"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Filter & Search Bar */}
      {surveys.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          {/* Status Filter Pills */}
          <div className="inline-flex flex-wrap rounded-xl border border-slate-200/80 bg-slate-100/70 p-1">
            {filterTabs.map((tab) => {
              const isActive = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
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
          <label className="text-xs font-medium text-slate-600">
            Sort
            <select
              className="input ml-2 w-auto py-2 text-xs"
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
              aria-label="Sort surveys"
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="title">Title</option>
              <option value="responses">Response count</option>
            </select>
          </label>
        </div>
      )}

      {/* Survey List / Empty States */}
      {surveys.length === 0 ? (
        <EmptyState
          title="No surveys yet"
          description="Create your first survey to start collecting feedback."
          action={
            <Link to="/admin/surveys/new" className="btn-primary">
              Create survey
            </Link>
          }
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
              setStatusFilter('all');
              setSearchQuery('');
            }}
            className="mt-3 text-sm font-semibold text-brand-600 hover:underline"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSurveys.map((survey) => (
            <div
              key={survey._id}
              className="card group flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-slate-300/90 hover:shadow-md sm:flex-row sm:items-center sm:justify-between"
            >
              {/* Survey Info */}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="truncate text-base font-semibold text-slate-900 transition-colors group-hover:text-brand-600">
                    {survey.title || 'Untitled draft'}
                  </h2>
                  <StatusBadge status={survey.status} />
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 tabular-nums">
                  <span className="inline-flex items-center gap-1.5">
                    <HelpCircle size={13} className="text-slate-400" />
                    {survey.questions.length}{' '}
                    {survey.questions.length === 1 ? 'question' : 'questions'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MessageSquare size={13} className="text-slate-400" />
                    {survey.responseCount || 0}{' '}
                    {(survey.responseCount || 0) === 1
                      ? 'response'
                      : 'responses'}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar size={13} className="text-slate-400" />
                    Updated {new Date(survey.updatedAt).toLocaleDateString()}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3 sm:border-t-0 sm:pt-0">
                {survey.status === 'draft' && (
                  <>
                    <Link
                      to={`/admin/surveys/${survey._id}/edit`}
                      className="btn-secondary inline-flex items-center gap-1.5 text-xs transition-all duration-150 active:scale-[0.98]"
                    >
                      <Edit size={15} />
                      <span>Edit</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => action(survey._id, 'patch', 'publish')}
                      className="btn-secondary inline-flex items-center gap-1.5 text-xs transition-all duration-150 hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 active:scale-[0.98]"
                    >
                      <Upload size={15} />
                      <span>Publish</span>
                    </button>
                  </>
                )}

                {survey.status === 'published' && (
                  <>
                    <button
                      type="button"
                      onClick={() => action(survey._id, 'patch', 'close')}
                      className="btn-secondary inline-flex items-center gap-1.5 text-xs transition-all duration-150 hover:border-amber-200 hover:bg-amber-50 hover:text-amber-700 active:scale-[0.98]"
                    >
                      <Lock size={15} />
                      <span>Close</span>
                    </button>
                  </>
                )}

                {survey.status === 'closed' && (
                  <>
                    <button
                      type="button"
                      onClick={() => action(survey._id, 'patch', 'reopen')}
                      className="btn-secondary inline-flex items-center gap-1.5 text-xs"
                    >
                      <RotateCcw size={15} />
                      <span>Reopen</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => action(survey._id, 'patch', 'archive')}
                      className="btn-secondary inline-flex items-center gap-1.5 text-xs"
                    >
                      <Archive size={15} />
                      <span>Archive</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setDeleteError('');
                    setPendingDelete(survey);
                  }}
                  className="btn-secondary inline-flex items-center gap-1.5 text-xs transition-all duration-150 hover:border-red-200 hover:bg-red-50 hover:text-red-700 active:scale-[0.98]"
                >
                  <Trash2 size={15} />
                  <span>Delete</span>
                </button>

                <button
                  type="button"
                  onClick={() => duplicateSurvey(survey._id)}
                  className="btn-secondary inline-flex items-center gap-1.5 text-xs"
                >
                  <CopyPlus size={15} />
                  <span>Duplicate</span>
                </button>

                <Link
                  to={`/admin/surveys/${survey._id}/results`}
                  className="btn-secondary inline-flex items-center gap-1.5 text-xs transition-all duration-150 hover:border-brand-600/30 hover:bg-brand-50 hover:text-brand-600 active:scale-[0.98]"
                >
                  <BarChart3 size={15} />
                  <span>Results</span>
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}

      {pendingDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 px-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-survey-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xl">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                <Trash2 size={20} />
              </div>
              <div>
                <h2
                  id="delete-survey-title"
                  className="text-lg font-semibold text-slate-900"
                >
                  Delete survey?
                </h2>
                <p className="mt-1.5 text-sm leading-6 text-slate-500">
                  Are you sure you want to delete this survey? This action cannot be undone.
                </p>
              </div>
            </div>
            {deleteError && (
              <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {deleteError}
              </p>
            )}
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="btn-secondary"
                disabled={Boolean(deletingSurveyId)}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteSurvey}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-700 active:scale-[0.98]"
                disabled={deletingSurveyId === pendingDelete._id}
              >
                <Trash2 size={16} />
                <span>{deletingSurveyId === pendingDelete._id ? 'Deleting...' : 'Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}