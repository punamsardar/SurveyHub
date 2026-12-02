import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageSquare,
  Paperclip,
  TrendingUp
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import api from '../services/api';
import Loading from '../components/Loading';
import { useToast } from '../context/ToastContext';
import { downloadSurveyExport } from '../utils/surveyExports';

function formatDay(value) {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric'
  });
}

function QuestionResults({ question, index, totalResponses }) {
  const maxCount = Math.max(...(question.options || []).map((option) => option.count), 0);
  const hasOptions = Array.isArray(question.options) && question.options.length > 0;
  const hasDistribution = hasOptions && question.options.some((option) => Number.isFinite(option.count));

  return (
    <article className="card rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-xs font-bold text-brand-700">
            Q{index + 1}
          </span>
          <div>
            <h2 className="text-sm font-semibold leading-6 text-slate-900">{question.questionText}</h2>
            <p className="mt-1 text-xs capitalize text-slate-500">{question.type.replaceAll('-', ' ')}</p>
          </div>
        </div>
        <div className="rounded-lg bg-slate-50 px-3 py-2 text-right">
          <p className="text-sm font-bold tabular-nums text-slate-900">{question.answeredCount}</p>
          <p className="text-[11px] text-slate-500">of {totalResponses} answered</p>
        </div>
      </div>

      {hasDistribution ? (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(260px,1fr)]">
          <div className="h-64 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={question.options} layout="vertical" margin={{ top: 4, right: 12, left: 8, bottom: 4 }}>
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: '#64748b', fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="label" width={110} tick={{ fill: '#475569', fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: '#f8fafc' }} contentStyle={{ borderRadius: 12, borderColor: '#e2e8f0', fontSize: 12 }} />
                <Bar dataKey="count" name="Responses" fill="#7c3aed" radius={[0, 6, 6, 0]} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-2.5">
            {question.options.map((option) => (
              <div key={option.label} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <div className="mb-2 flex items-center justify-between gap-3 text-xs">
                  <span className="truncate font-medium text-slate-800">{option.label}</span>
                  <span className="shrink-0 text-slate-500">{option.count} · {option.percentage}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full rounded-full ${maxCount > 0 && option.count === maxCount ? 'bg-brand-600' : 'bg-brand-400'}`}
                    style={{ width: `${option.percentage}%` }}
                  />
                </div>
              </div>
            ))}
            {Number.isFinite(question.average) && (
              <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-3">
                <p className="text-xs text-brand-800">Average rating</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-brand-700">{question.average}</p>
              </div>
            )}
            {Number.isFinite(question.npsScore) && (
              <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-3">
                <p className="text-xs text-brand-800">Net Promoter Score</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-brand-700">{question.npsScore}</p>
              </div>
            )}
          </div>
        </div>
      ) : question.type === 'ranking' ? (
        <div className="mt-5 space-y-2">
          {(question.options || []).map((option) => (
            <div key={option.label} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm">
              <span>{option.label}</span>
              <span className="font-semibold tabular-nums text-brand-700">
                {Number.isFinite(option.averageRank) ? `${option.averageRank} average rank` : 'No rankings'}
              </span>
            </div>
          ))}
          <p className="text-xs text-slate-500">A lower average rank indicates a higher preference.</p>
        </div>
      ) : question.type === 'matrix' ? (
        <div className="mt-5 space-y-3">
          {(question.rows || []).map((row) => (
            <div key={row.label} className="rounded-xl border border-slate-100 p-3">
              <h3 className="text-sm font-semibold text-slate-800">{row.label}</h3>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {row.options.map((option) => (
                  <div key={option.label} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                    <span>{option.label}</span>
                    <span className="font-semibold tabular-nums">{option.count}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : question.type === 'file-upload' ? (
        <div className="mt-5 rounded-xl bg-slate-50 px-4 py-4 text-sm text-slate-600">
          {question.fileCount || 0} files submitted. File contents are kept out of summary analytics and exports.
        </div>
      ) : (
        <div className="mt-5 rounded-xl bg-slate-50 px-4 py-4 text-sm text-slate-600">
          {question.answeredCount
            ? `${question.answeredCount} respondents provided an answer. Individual text responses are not included in this summary.`
            : 'No answers have been submitted for this question yet.'}
        </div>
      )}
    </article>
  );
}

export default function ResultsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');
  const [downloadingFile, setDownloadingFile] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    let active = true;
    api.get(`/surveys/${id}/results`)
      .then(({ data }) => {
        if (active) setResults(data);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Unable to load results');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [id]);

  const questionAnalytics = useMemo(() => {
    if (results?.questionAnalytics) return results.questionAnalytics;
    return (results?.choiceQuestions || []).map((question) => ({
      ...question,
      type: 'single-choice',
      answeredCount: question.options.reduce((total, option) => total + option.count, 0)
    }));
  }, [results]);

  async function exportResponses(format) {
    setExporting(format);
    setError('');
    try {
      const { data } = await api.get(`/surveys/${id}/export-data`, {
        params: {
          ...(startDate ? { startDate } : {}),
          ...(endDate ? { endDate } : {})
        }
      });
      await downloadSurveyExport(format, data);
      notify('success', `${format.toUpperCase()} responses exported successfully.`);
    } catch (err) {
      setError(err.response?.data?.message || `Unable to export ${format.toUpperCase()} responses`);
    } finally {
      setExporting('');
    }
  }

  async function downloadUploadedFile(file) {
    const fileKey = `${file.responseId}-${file.questionId}`;
    setDownloadingFile(fileKey);
    setError('');
    try {
      const { data } = await api.get(
        `/responses/${file.responseId}/files/${file.questionId}`,
        { responseType: 'blob' }
      );
      const url = URL.createObjectURL(data);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name || 'survey-upload';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('success', 'Uploaded file download started.');
    } catch (downloadError) {
      setError(downloadError.response?.data?.message || 'Unable to download this uploaded file.');
    } finally {
      setDownloadingFile('');
    }
  }

  if (loading) return <Loading />;

  if (error && !results) {
    return (
      <div className="card mx-auto max-w-lg rounded-2xl border border-red-200/80 bg-white p-8 text-center shadow-sm">
        <AlertCircle size={24} className="mx-auto text-red-600" />
        <h2 className="mt-4 text-base font-semibold text-slate-900">Could not load results</h2>
        <p className="mt-1 text-sm text-red-600">{error}</p>
        <Link to="/admin/surveys" className="btn-secondary mt-5 inline-flex">Back to surveys</Link>
      </div>
    );
  }

  const totalResponses = results.totalResponses || 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="group inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900"
      >
        <ArrowLeft size={16} className="transition-transform group-hover:-translate-x-0.5" />
        Back
      </button>

      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
            <BarChart3 size={13} />
            Survey analytics
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">{results.survey.title}</h1>
          <p className="mt-1 text-sm text-slate-500">Actual response data for this survey.</p>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-medium text-slate-600">
              From
              <input
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(event) => setStartDate(event.target.value)}
                className="input mt-1 block min-w-36 py-2"
                aria-label="Export responses from date"
              />
            </label>
            <label className="text-xs font-medium text-slate-600">
              Through
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(event) => setEndDate(event.target.value)}
                className="input mt-1 block min-w-36 py-2"
                aria-label="Export responses through date"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { format: 'csv', label: 'CSV', icon: Download },
              { format: 'excel', label: 'Excel', icon: FileSpreadsheet },
              { format: 'pdf', label: 'PDF', icon: FileText }
            ].map(({ format, label, icon: Icon }) => (
              <button
                key={format}
                type="button"
                onClick={() => exportResponses(format)}
                disabled={Boolean(exporting)}
                className="btn-secondary inline-flex items-center gap-2 text-xs disabled:cursor-wait disabled:opacity-60"
              >
                {exporting === format ? <Loader2 size={15} className="animate-spin" /> : <Icon size={15} />}
                Export {label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}

      <section className="grid gap-4 sm:grid-cols-2">
        <div className="card flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Total responses</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">{totalResponses}</p>
          </div>
          <span className="rounded-xl bg-brand-50 p-3 text-brand-700"><ClipboardList size={21} /></span>
        </div>
        <div className="card flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Questions analyzed</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">{questionAnalytics.length}</p>
          </div>
          <span className="rounded-xl bg-sky-50 p-3 text-sky-700"><MessageSquare size={21} /></span>
        </div>
      </section>

      <section className="card rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
        <div className="mb-5 flex items-center gap-2">
          <TrendingUp size={18} className="text-brand-600" />
          <div>
            <h2 className="text-base font-semibold text-slate-900">Response trend</h2>
            <p className="mt-0.5 text-xs text-slate-500">Daily submissions over the past 30 days</p>
          </div>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={results.responseTrend || []} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="surveyResponseFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7c3aed" stopOpacity={0.2} />
                  <stop offset="95%" stopColor="#7c3aed" stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="date" tickFormatter={formatDay} tick={{ fill: '#64748b', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis allowDecimals={false} tick={{ fill: '#64748b', fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip labelFormatter={(value) => new Date(`${value}T00:00:00`).toLocaleDateString()} contentStyle={{ borderRadius: 12, borderColor: '#e2e8f0', fontSize: 12 }} />
              <Area type="monotone" dataKey="responses" name="Responses" stroke="#7c3aed" strokeWidth={2} fill="url(#surveyResponseFill)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {results.uploadedFiles?.length > 0 && (
        <section className="card rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2">
            <Paperclip size={17} className="text-brand-600" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">Submitted files</h2>
              <p className="text-xs text-slate-500">Files are available only to the survey owner.</p>
            </div>
          </div>
          <div className="space-y-2">
            {results.uploadedFiles.map((file) => {
              const fileKey = `${file.responseId}-${file.questionId}`;
              return (
                <div key={fileKey} className="flex flex-col gap-3 rounded-xl border border-slate-100 p-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800">{file.name}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {file.questionText} · {(file.size / 1024 / 1024).toFixed(2)} MB · {new Date(file.submittedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void downloadUploadedFile(file)}
                    disabled={Boolean(downloadingFile)}
                    className="btn-secondary inline-flex items-center justify-center gap-2 text-xs disabled:opacity-60"
                  >
                    {downloadingFile === fileKey
                      ? <Loader2 size={14} className="animate-spin" />
                      : <Download size={14} />}
                    Download
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Question-level results</h2>
          <p className="mt-1 text-sm text-slate-500">Choice and scale distributions use submitted answers only.</p>
        </div>
      </div>
      {questionAnalytics.length ? (
        <div className="space-y-4">
          {questionAnalytics.map((question, index) => (
            <QuestionResults
              key={question.questionId || index}
              question={question}
              index={index}
              totalResponses={totalResponses}
            />
          ))}
        </div>
      ) : (
        <div className="card rounded-2xl border border-slate-200/80 bg-white p-10 text-center text-sm text-slate-500">
          This survey has no questions to analyze.
        </div>
      )}
    </div>
  );
}
