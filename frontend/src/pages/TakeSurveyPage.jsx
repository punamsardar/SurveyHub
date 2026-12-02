import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardList,
  Loader2,
  Send,
  X
} from 'lucide-react';
import api from '../services/api';
import Loading from '../components/Loading';
import { useToast } from '../context/ToastContext';
import {
  getVisibleQuestions,
  hasAnswer,
  updateVisibleAnswers,
  validateQuestionAnswer
} from '../utils/surveyLogic';
import {
  readSurveyFile,
  SURVEY_UPLOAD_ACCEPT
} from '../utils/surveyFiles';

const ratingValues = [1, 2, 3, 4, 5];
const supportedQuestionTypes = new Set([
  'short-text',
  'long-text',
  'single-choice',
  'multiple-choice',
  'dropdown',
  'rating',
  'linear-scale',
  'yes-no',
  'date',
  'date-picker',
  'nps',
  'star-rating',
  'emoji-rating',
  'ranking',
  'matrix',
  'slider',
  'file-upload'
]);

function scaleValues(question) {
  const fixedRating = ['rating', 'star-rating', 'emoji-rating'].includes(question.type);
  const minimum = fixedRating ? 1 : question.type === 'nps' ? 0 : question.scaleMin;
  const maximum = fixedRating ? 5 : question.type === 'nps' ? 10 : question.scaleMax;
  if (!Number.isInteger(minimum) || !Number.isInteger(maximum) ||
    maximum < minimum || maximum - minimum > 100) return [];
  return Array.from({ length: maximum - minimum + 1 }, (_, index) => minimum + index);
}

export default function TakeSurveyPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [survey, setSurvey] = useState(null);
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [questionErrors, setQuestionErrors] = useState({});
  const [currentQuestionId, setCurrentQuestionId] = useState('');
  const [alreadySubmitted, setAlreadySubmitted] = useState(false);
  const submissionLock = useRef(false);

  useEffect(() => {
    let active = true;
    Promise.all([api.get(`/surveys/${id}`), api.get(`/responses/check/${id}`)])
      .then(([surveyResult, checkResult]) => {
        if (checkResult.data.submitted) {
          navigate(`/surveys/${id}/success`, { replace: true });
          return;
        }
        if (active) setSurvey(surveyResult.data.survey);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Unable to load survey');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [id, navigate]);

  const visibleQuestions = survey ? getVisibleQuestions(survey.questions, answers) : [];
  const unsupportedQuestions = survey
    ? survey.questions.filter((question) => !supportedQuestionTypes.has(question.type))
    : [];
  const currentQuestion = visibleQuestions.find((question) => question._id === currentQuestionId)
    || visibleQuestions[0];
  const currentQuestionNumber = currentQuestion
    ? visibleQuestions.findIndex((question) => question._id === currentQuestion._id) + 1
    : 0;
  const answeredCount = visibleQuestions.filter((question) =>
    hasAnswer(answers[question._id]) &&
    !validateQuestionAnswer(question, answers[question._id])
  ).length;
  const progressPercent = visibleQuestions.length
    ? Math.round((answeredCount / visibleQuestions.length) * 100)
    : 0;

  function updateAnswer(questionId, answer) {
    const updatedAnswers = updateVisibleAnswers(survey.questions, answers, questionId, answer);
    setAnswers(updatedAnswers);
    setQuestionErrors((current) => {
      const visibleIds = new Set(
        getVisibleQuestions(survey.questions, updatedAnswers).map((question) => question._id)
      );
      return Object.fromEntries(
        Object.entries(current).filter(([id]) => id !== questionId && visibleIds.has(id))
      );
    });
    setError('');
  }

  async function selectUpload(questionId, file) {
    try {
      const upload = await readSurveyFile(file);
      const totalBytes = Object.entries(answers)
        .filter(([id, value]) => id !== questionId && value?.data)
        .reduce((total, [, value]) => total + value.size, upload.size);
      if (totalBytes > 6 * 1024 * 1024) {
        setQuestionErrors((current) => ({
          ...current,
          [questionId]: 'Uploaded files cannot exceed 6 MB in total.'
        }));
        return;
      }
      updateAnswer(questionId, upload);
    } catch (uploadError) {
      setQuestionErrors((current) => ({
        ...current,
        [questionId]: uploadError.message
      }));
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (submissionLock.current || alreadySubmitted || unsupportedQuestions.length) return;
    setError('');
    const errors = Object.fromEntries(
      visibleQuestions
        .map((question) => [
          question._id,
          validateQuestionAnswer(question, answers[question._id])
        ])
        .filter(([, message]) => message)
    );
    if (Object.keys(errors).length) {
      setQuestionErrors(errors);
      setError('Please review the highlighted questions before submitting.');
      const firstInvalid = document.getElementById(`question-${Object.keys(errors)[0]}`);
      firstInvalid?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      firstInvalid?.querySelector('input, textarea, select')?.focus({ preventScroll: true });
      return;
    }

    submissionLock.current = true;
    setSubmitting(true);
    try {
      await api.post(`/responses/${id}`, {
        answers: visibleQuestions
          .filter((question) => hasAnswer(answers[question._id]))
          .map((question) => ({
            questionId: question._id,
            answer: answers[question._id]
          }))
      });
      notify('success', 'Your response was submitted successfully.');
      navigate(`/surveys/${id}/success`);
    } catch (err) {
      if (err.response?.status === 409) {
        setAlreadySubmitted(true);
        setError('A response for this survey has already been recorded. Your existing submission was not changed.');
      } else {
        setError(err.response?.data?.message || 'We could not submit your response. Your answers are still here; please retry.');
      }
    } finally {
      submissionLock.current = false;
      setSubmitting(false);
    }
  }

  if (loading) return <Loading />;

  if (!survey) {
    return (
      <div className="card mx-auto max-w-lg rounded-2xl border border-red-200/80 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600 ring-1 ring-red-600/15">
          <AlertCircle size={22} />
        </div>
        <h2 className="mt-4 text-base font-semibold text-slate-900">
          Survey unavailable
        </h2>
        <p className="mt-1 text-sm text-red-600">{error || 'Survey not found'}</p>
        <button
          type="button"
          onClick={() => navigate('/surveys')}
          className="btn-secondary mt-5 inline-flex items-center gap-1.5 text-sm"
        >
          <ArrowLeft size={16} />
          <span>Back to surveys</span>
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl pb-12">
      <div className="mb-5 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => navigate('/surveys')}
          className="group inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900"
        >
          <ArrowLeft size={16} className="transition-transform group-hover:-translate-x-0.5" />
          <span>All surveys</span>
        </button>
        <div className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 shadow-sm">
          <CheckCircle2 size={14} className={progressPercent === 100 ? 'text-emerald-500' : 'text-brand-600'} />
          <span>{answeredCount} of {visibleQuestions.length} answered</span>
        </div>
      </div>

      <header className="card relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 shadow-sm sm:p-8">
        <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-brand-600 to-sky-400" />
        <div className="flex items-start gap-4">
          <div className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-600/15 sm:flex">
            <ClipboardList size={22} />
          </div>
          <div className="flex-1">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {survey.title}
            </h1>
            {survey.description && (
              <p className="mt-2 text-sm leading-6 text-slate-500">
                {survey.description}
              </p>
            )}
          </div>
        </div>
        <div className="mt-6 border-t border-slate-100 pt-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-800">
              Question {currentQuestionNumber} of {visibleQuestions.length}
            </p>
            <p className="text-sm font-semibold tabular-nums text-brand-700">
              {progressPercent}% completed
            </p>
          </div>
          <p className="mb-2 text-xs text-slate-500">
            {answeredCount} of {visibleQuestions.length} shown questions answered
            <span className="mx-1.5" aria-hidden="true">·</span>
            Questions marked <span className="font-bold text-red-500">*</span> are required
          </p>
          <div
            className="h-2.5 overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label="Survey completion progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            aria-valuetext={`Question ${currentQuestionNumber} of ${visibleQuestions.length}; ${progressPercent}% completed`}
          >
            <div
              className="h-full rounded-full bg-brand-600 transition-all duration-300 ease-out"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </header>

      {unsupportedQuestions.length > 0 && (
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="alert">
          This survey contains a question type this version cannot display. Please contact the survey owner.
        </div>
      )}

      <form noValidate onSubmit={submit} className="mt-6 space-y-4">
        {visibleQuestions.map((question) => {
          const index = visibleQuestions.findIndex((item) => item._id === question._id);
          const answer = answers[question._id];
          const isAnswered = hasAnswer(answer);
          const errorId = questionErrors[question._id] ? `question-error-${question._id}` : '';
          const describedBy = errorId || undefined;

          return (
            <section
              key={question._id}
              id={`question-${question._id}`}
              onFocusCapture={() => setCurrentQuestionId(question._id)}
              aria-labelledby={`question-title-${question._id}`}
              className={`card rounded-2xl border bg-white p-5 shadow-sm transition-all sm:p-6 ${
                questionErrors[question._id]
                  ? 'border-red-300 ring-1 ring-red-100'
                  : isAnswered
                    ? 'border-brand-600/25'
                    : 'border-slate-200/80 hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id={`question-title-${question._id}`} className="flex items-start gap-3 text-base font-semibold text-slate-900">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                      isAnswered ? 'bg-emerald-50 text-emerald-600' : 'bg-brand-50 text-brand-600'
                    }`}
                  >
                    {isAnswered ? <CheckCircle2 size={15} /> : `Q${index + 1}`}
                  </span>
                  <span>
                    {question.questionText}
                    {question.required && <span className="ml-1 text-red-500">*</span>}
                  </span>
                </h2>
                {question.required && (
                  <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-700">
                    Required
                  </span>
                )}
              </div>
              {question.type === 'short-text' && (
                <input
                  className="input mt-4 w-full"
                  required={question.required}
                  maxLength={5000}
                  value={answer || ''}
                  onChange={(event) => updateAnswer(question._id, event.target.value)}
                  placeholder="Type your answer here..."
                  aria-label={question.questionText}
                  aria-describedby={describedBy}
                  aria-invalid={Boolean(questionErrors[question._id])}
                />
              )}
              {question.type === 'long-text' && (
                <textarea
                  className="input mt-4 min-h-32 w-full resize-y"
                  required={question.required}
                  maxLength={5000}
                  value={answer || ''}
                  onChange={(event) => updateAnswer(question._id, event.target.value)}
                  placeholder="Type your answer here..."
                  aria-label={question.questionText}
                  aria-describedby={describedBy}
                  aria-invalid={Boolean(questionErrors[question._id])}
                />
              )}
              {(question.type === 'date' || question.type === 'date-picker') && (
                <input
                  type="date"
                  className="input mt-4 w-full sm:max-w-xs"
                  required={question.required}
                  value={answer || ''}
                  onChange={(event) => updateAnswer(question._id, event.target.value)}
                  aria-label={question.questionText}
                  aria-describedby={describedBy}
                  aria-invalid={Boolean(questionErrors[question._id])}
                />
              )}
              {question.type === 'dropdown' && (
                <select
                  className="input mt-4 w-full sm:max-w-md"
                  required={question.required}
                  value={answer || ''}
                  onChange={(event) => updateAnswer(question._id, event.target.value)}
                  aria-label={question.questionText}
                  aria-describedby={describedBy}
                  aria-invalid={Boolean(questionErrors[question._id])}
                >
                  <option value="">Select an option</option>
                  {question.options.map((option) => (
                    <option key={option} value={option}>{option}</option>
                  ))}
                </select>
              )}
              {(question.type === 'single-choice' || question.type === 'yes-no') && (
                <div className="mt-4 space-y-2.5" role="radiogroup" aria-labelledby={`question-title-${question._id}`} aria-describedby={describedBy}>
                  {(question.type === 'yes-no' ? ['Yes', 'No'] : question.options).map((option) => (
                    <label
                      key={option}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3.5 text-sm transition-all focus-within:ring-2 focus-within:ring-brand-600/30 ${
                        answer === option
                          ? 'border-brand-600 bg-brand-50/50 font-medium text-slate-900 ring-1 ring-brand-600/20'
                          : 'border-slate-200/80 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name={question._id}
                        value={option}
                        required={question.required}
                        checked={answer === option}
                        onChange={() => updateAnswer(question._id, option)}
                        className="h-4 w-4 accent-brand-600"
                        aria-invalid={Boolean(questionErrors[question._id])}
                      />
                      <span className="flex-1">{option}</span>
                    </label>
                  ))}
                </div>
              )}
              {question.type === 'multiple-choice' && (
                <div className="mt-4 space-y-2.5" role="group" aria-labelledby={`question-title-${question._id}`} aria-describedby={describedBy}>
                  {question.options.map((option) => {
                    const selected = Array.isArray(answer) && answer.includes(option);
                    return (
                      <label
                        key={option}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3.5 text-sm transition-all focus-within:ring-2 focus-within:ring-brand-600/30 ${
                          selected
                            ? 'border-brand-600 bg-brand-50/50 font-medium text-slate-900 ring-1 ring-brand-600/20'
                            : 'border-slate-200/80 text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => {
                            const current = Array.isArray(answer) ? answer : [];
                            updateAnswer(
                              question._id,
                              selected
                                ? current.filter((value) => value !== option)
                                : [...current, option]
                            );
                          }}
                          className="h-4 w-4 rounded accent-brand-600"
                          aria-invalid={Boolean(questionErrors[question._id])}
                        />
                        <span className="flex-1">{option}</span>
                      </label>
                    );
                  })}
                </div>
              )}
              {(question.type === 'rating' || question.type === 'linear-scale' || question.type === 'nps') && (
                <fieldset className="mt-4" aria-describedby={describedBy}>
                  <legend className="sr-only">{question.questionText}</legend>
                  <div className="flex flex-wrap gap-2">
                    {scaleValues(question).map((value) => (
                      <label
                        key={value}
                        className={`flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border text-sm font-semibold transition-colors focus-within:ring-2 focus-within:ring-brand-600/30 ${
                          Number(answer) === value
                            ? 'border-brand-600 bg-brand-50 text-brand-700'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="radio"
                          name={question._id}
                          value={value}
                          required={question.required}
                          checked={Number(answer) === value}
                          onChange={() => updateAnswer(question._id, value)}
                          className="sr-only"
                          aria-invalid={Boolean(questionErrors[question._id])}
                        />
                        {value}
                      </label>
                    ))}
                  </div>
                  <div className="mt-2 flex max-w-[260px] justify-between text-xs text-slate-400">
                    <span>{question.type === 'rating' ? 'Lowest' : question.type === 'nps' ? 'Not at all likely' : question.scaleMin}</span>
                    <span>{question.type === 'rating' ? 'Highest' : question.type === 'nps' ? 'Extremely likely' : question.scaleMax}</span>
                  </div>
                </fieldset>
              )}
              {question.type === 'star-rating' && (
                <fieldset className="mt-4" aria-describedby={describedBy}>
                  <legend className="sr-only">{question.questionText}</legend>
                  <div className="flex gap-2">
                    {ratingValues.map((value) => (
                      <label key={value} className="cursor-pointer rounded-lg p-1 text-3xl focus-within:ring-2 focus-within:ring-brand-600">
                        <input
                          type="radio"
                          name={question._id}
                          value={value}
                          checked={Number(answer) === value}
                          onChange={() => updateAnswer(question._id, value)}
                          className="sr-only"
                          aria-label={`${value} out of 5 stars`}
                        />
                        <span className={Number(answer) >= value ? 'text-amber-400' : 'text-slate-300'} aria-hidden="true">★</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              {question.type === 'emoji-rating' && (
                <fieldset className="mt-4" aria-describedby={describedBy}>
                  <legend className="sr-only">{question.questionText}</legend>
                  <div className="flex flex-wrap gap-2">
                    {['😞', '🙁', '😐', '🙂', '😍'].map((emoji, emojiIndex) => {
                      const value = emojiIndex + 1;
                      return (
                        <label key={emoji} className={`cursor-pointer rounded-xl border p-2 text-3xl focus-within:ring-2 focus-within:ring-brand-600 ${Number(answer) === value ? 'border-brand-600 bg-brand-50' : 'border-slate-200'}`}>
                          <input
                            type="radio"
                            name={question._id}
                            value={value}
                            checked={Number(answer) === value}
                            onChange={() => updateAnswer(question._id, value)}
                            className="sr-only"
                            aria-label={`Rating ${value} out of 5`}
                          />
                          {emoji}
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}
              {question.type === 'slider' && (
                <div className="mt-5">
                  <label htmlFor={`slider-${question._id}`} className="sr-only">{question.questionText}</label>
                  <input
                    id={`slider-${question._id}`}
                    type="range"
                    min={question.scaleMin}
                    max={question.scaleMax}
                    step="1"
                    value={answer ?? question.scaleMin}
                    onChange={(event) => updateAnswer(question._id, Number(event.target.value))}
                    aria-valuetext={`Selected ${answer ?? question.scaleMin}`}
                    aria-describedby={describedBy}
                    className="w-full accent-brand-600"
                  />
                  <div className="mt-1 flex justify-between text-xs text-slate-500">
                    <span>{question.type === 'linear-scale' ? question.scaleMinLabel || question.scaleMin : question.scaleMin}</span>
                    <span className="font-semibold text-brand-700">{answer ?? question.scaleMin}</span>
                    <span>{question.type === 'linear-scale' ? question.scaleMaxLabel || question.scaleMax : question.scaleMax}</span>
                  </div>
                </div>
              )}
              {question.type === 'ranking' && (
                <ol className="mt-4 space-y-2" aria-label="Rank the options from highest to lowest priority">
                  {(Array.isArray(answer) ? answer : question.options).map((option, optionIndex, ranking) => (
                    <li key={option} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">
                        {optionIndex + 1}
                      </span>
                      <span className="flex-1 text-sm font-medium text-slate-800">{option}</span>
                      <button
                        type="button"
                        disabled={optionIndex === 0}
                        onClick={() => {
                          const next = [...ranking];
                          [next[optionIndex - 1], next[optionIndex]] = [next[optionIndex], next[optionIndex - 1]];
                          updateAnswer(question._id, next);
                        }}
                        aria-label={`Move ${option} up`}
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      ><ArrowUp size={16} /></button>
                      <button
                        type="button"
                        disabled={optionIndex === ranking.length - 1}
                        onClick={() => {
                          const next = [...ranking];
                          [next[optionIndex], next[optionIndex + 1]] = [next[optionIndex + 1], next[optionIndex]];
                          updateAnswer(question._id, next);
                        }}
                        aria-label={`Move ${option} down`}
                        className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                      ><ArrowDown size={16} /></button>
                    </li>
                  ))}
                </ol>
              )}
              {question.type === 'matrix' && (
                <div className="mt-4 space-y-3">
                  {question.matrixRows.map((row) => (
                    <fieldset key={row} className="rounded-xl border border-slate-200 p-3">
                      <legend className="px-1 text-sm font-medium text-slate-800">{row}</legend>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {question.matrixColumns.map((column) => (
                          <label key={column} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${answer?.[row] === column ? 'border-brand-600 bg-brand-50' : 'border-slate-200'}`}>
                            <input
                              type="radio"
                              name={`${question._id}-${row}`}
                              checked={answer?.[row] === column}
                              onChange={() => updateAnswer(question._id, { ...answer, [row]: column })}
                              className="h-4 w-4 accent-brand-600"
                              aria-label={`${row}: ${column}`}
                            />
                            <span>{column}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                </div>
              )}
              {question.type === 'file-upload' && (
                <div className="mt-4">
                  <input
                    type="file"
                    accept={SURVEY_UPLOAD_ACCEPT}
                    aria-label={`Upload file for ${question.questionText}`}
                    aria-describedby={describedBy}
                    aria-invalid={Boolean(questionErrors[question._id])}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void selectUpload(question._id, file);
                      event.target.value = '';
                    }}
                    className="input w-full sm:max-w-md"
                  />
                  {answer?.name && (
                    <div className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                      <span className="truncate">{answer.name} · {(answer.size / 1024 / 1024).toFixed(2)} MB</span>
                      <button
                        type="button"
                        onClick={() => updateAnswer(question._id, null)}
                        className="rounded-md p-1 text-slate-500 hover:bg-red-50 hover:text-red-600"
                        aria-label="Remove uploaded file"
                      ><X size={15} /></button>
                    </div>
                  )}
                  <p className="mt-1.5 text-xs text-slate-500">PNG, JPEG, or PDF · maximum 2 MB per file and 6 MB total.</p>
                </div>
              )}
              {!supportedQuestionTypes.has(question.type) && (
                <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900" role="alert">
                  This question type is not supported. Contact the survey owner before submitting.
                </p>
              )}
              {questionErrors[question._id] && (
                <p id={errorId} className="mt-3 text-sm font-medium text-red-700" role="alert">
                  {questionErrors[question._id]}
                </p>
              )}
            </section>
          );
        })}

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
            <div className="flex-1">
              <p>{error}</p>
              {alreadySubmitted && (
                <Link to="/surveys" className="mt-1 inline-block font-semibold underline underline-offset-2">
                  Return to available surveys
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={() => setError('')}
              className="rounded-md p-0.5 text-red-400 hover:bg-red-100 hover:text-red-600"
              aria-label="Dismiss error"
            >
              <X size={16} />
            </button>
          </div>
        )}

        <div className="flex flex-col-reverse items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:flex-row">
          <p className="text-xs text-slate-500">
            Fields marked with <span className="text-red-500">*</span> are required
          </p>
          <button
            type="submit"
            disabled={submitting || alreadySubmitted || unsupportedQuestions.length > 0}
            className="btn-primary inline-flex w-full items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto"
          >
            {submitting
              ? <><Loader2 size={16} className="animate-spin" /><span>Submitting...</span></>
              : alreadySubmitted
                ? <><CheckCircle2 size={16} /><span>Already submitted</span></>
                : unsupportedQuestions.length
                  ? <><AlertCircle size={16} /><span>Survey unavailable</span></>
                  : <><Send size={16} /><span>Submit response</span></>}
          </button>
        </div>
      </form>
    </div>
  );
}
