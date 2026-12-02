import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  Check,
  Circle,
  Copy,
  Eye,
  GripVertical,
  HelpCircle,
  Loader2,
  Plus,
  Save,
  Send,
  Sparkles,
  Trash2,
  X
} from 'lucide-react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import api from '../services/api';
import Loading from '../components/Loading';
import { useToast } from '../context/ToastContext';
import { getVisibleQuestions, updateVisibleAnswers } from '../utils/surveyLogic';
import { createSurveyAutosaver } from '../utils/surveyAutosave';
import { surveyTemplates } from '../data/surveyTemplates';
import { readSurveyFile, SURVEY_UPLOAD_ACCEPT, SURVEY_UPLOAD_MAX_BYTES } from '../utils/surveyFiles';
import { surveyValidationToastMessage } from '../utils/surveyValidationMessages';
import {
  appendGeneratedQuestions,
  assignUniqueQuestionIds,
  getQuestionsToPreserve,
  validateGeneratedQuestions
} from '../utils/generatedQuestions';

const choiceTypes = new Set(['single-choice', 'multiple-choice', 'dropdown', 'yes-no']);
const optionTypes = new Set([...choiceTypes, 'ranking']);
const ratingValues = ['1', '2', '3', '4', '5'];
const scaleTypes = new Set([
  'rating',
  'linear-scale',
  'nps',
  'star-rating',
  'emoji-rating',
  'slider'
]);
const textTypes = new Set(['short-text', 'long-text', 'date', 'date-picker']);
const ratingEmojis = ['😞', '🙁', '😐', '🙂', '😍'];
const conditionOperators = new Set([
  'equals',
  'not-equals',
  'contains',
  'not-contains',
  'answered',
  'unanswered'
]);

function createQuestionId(existingIds = new Set()) {
  const usedIds = existingIds instanceof Set
    ? existingIds
    : new Set(Array.from(existingIds, String));
  let id;
  do {
    id = Array.from(window.crypto.getRandomValues(new Uint8Array(12)))
      .map((value) => value.toString(16).padStart(2, '0'))
      .join('');
  } while (usedIds.has(id));
  return id;
}

function blankQuestion(existingIds) {
  return {
    _id: createQuestionId(existingIds),
    questionText: '',
    type: 'short-text',
    options: ['', ''],
    matrixRows: [],
    matrixColumns: [],
    scaleMin: 1,
    scaleMax: 5,
    scaleMinLabel: '',
    scaleMaxLabel: '',
    required: false
  };
}

function editorPayload(survey) {
  return {
    title: survey.title || '',
    description: survey.description || '',
    questions: (survey.questions || []).map((question) => ({
      _id: String(question._id),
      questionText: question.questionText || '',
      type: question.type,
      options: question.options?.length ? [...question.options] : [],
      scaleMin: question.scaleMin ?? 1,
      scaleMax: question.scaleMax ?? 5,
      scaleMinLabel: question.scaleMinLabel || '',
      scaleMaxLabel: question.scaleMaxLabel || '',
      matrixRows: [...(question.matrixRows || [])],
      matrixColumns: [...(question.matrixColumns || [])],
      required: question.required ?? false,
      ...(question.condition
        ? {
            condition: {
              questionId: String(question.condition.questionId),
              operator: question.condition.operator,
              value: question.condition.value
            }
          }
        : {}),
      ...(question.conditionGroup
        ? {
            conditionGroup: {
              logic: question.conditionGroup.logic,
              rules: question.conditionGroup.rules.map((rule) => ({
                questionId: String(rule.questionId),
                operator: rule.operator,
                value: rule.value || ''
              }))
            }
          }
        : {})
    }))
  };
}

function localDraftKey(draftId) {
  return `surveyhub:autosave:${draftId}`;
}

function operatorsForSource(question) {
  const operators = ['answered', 'unanswered'];
  if (choiceTypes.has(question.type) || scaleTypes.has(question.type) || textTypes.has(question.type)) {
    operators.push('equals', 'not-equals');
  }
  if (question.type === 'multiple-choice' || textTypes.has(question.type)) {
    operators.push('contains', 'not-contains');
  }
  return operators;
}

function conditionsForQuestion(question) {
  return (Array.isArray(question.conditionGroup?.rules) && question.conditionGroup.rules) ||
    (question.condition ? [question.condition] : []);
}

function conditionValuesFor(question) {
  if (question.type === 'yes-no') return ['Yes', 'No'];
  if (choiceTypes.has(question.type)) return question.options.filter(Boolean);
  if (scaleTypes.has(question.type)) return valuesForScale(question);
  return [];
}

function valuesForScale(question) {
  const min = ['rating', 'star-rating', 'emoji-rating'].includes(question.type)
    ? 1
    : question.type === 'nps' ? 0 : Number(question.scaleMin);
  const max = ['rating', 'star-rating', 'emoji-rating'].includes(question.type)
    ? 5
    : question.type === 'nps' ? 10 : Number(question.scaleMax);
  return Number.isInteger(min) && Number.isInteger(max) && max >= min && max - min <= 100
    ? Array.from({ length: max - min + 1 }, (_, index) => String(min + index))
    : [];
}

function validateDraft(title, description, questions) {
  const issues = [];
  if (!title.trim()) issues.push('Survey title is required.');
  if (title.trim().length > 120) issues.push('Survey title must be 120 characters or fewer.');
  if (questions.length === 0) issues.push('Add at least one question.');
  if (questions.length > 100) issues.push('A survey can have at most 100 questions.');
  if (description.trim().length > 2000) issues.push('Survey description must be 2000 characters or fewer.');

  questions.forEach((question, index) => {
    const number = index + 1;
    if (!question.questionText.trim()) issues.push(`Question ${number} needs text.`);
    if (question.questionText.length > 500) issues.push(`Question ${number} must be 500 characters or fewer.`);
    if (['linear-scale', 'slider'].includes(question.type) &&
      (!Number.isInteger(question.scaleMin) || !Number.isInteger(question.scaleMax) ||
        question.scaleMin < -10 || question.scaleMax > 100 ||
        question.scaleMin >= question.scaleMax || question.scaleMax - question.scaleMin > 100)) {
      issues.push(`Question ${number} needs a valid linear scale with a larger maximum.`);
    }
    if (optionTypes.has(question.type)) {
      const options = question.type === 'yes-no'
        ? ['Yes', 'No']
        : question.options.map((option) => option.trim()).filter(Boolean);
      if (options.length < 2) issues.push(`Question ${number} needs at least two non-empty options.`);
      if (options.some((option) => option.length > 200)) issues.push(`Question ${number} options must be 200 characters or fewer.`);
      if (new Set(options.map((option) => option.toLocaleLowerCase())).size !== options.length) {
        issues.push(`Question ${number} has duplicate options.`);
      }
    }
    if (question.type === 'matrix') {
      if (question.matrixRows.length < 1 || question.matrixRows.length > 20 ||
        question.matrixColumns.length < 2 || question.matrixColumns.length > 10 ||
        [...question.matrixRows, ...question.matrixColumns].some((value) => !value.trim() || value.length > 150)) {
        issues.push(`Question ${number} needs 1–20 rows and 2–10 non-empty matrix columns.`);
      }
    }

    const conditions = conditionsForQuestion(question);
    if (question.conditionGroup &&
      (!['and', 'or'].includes(question.conditionGroup.logic) ||
        !Array.isArray(question.conditionGroup.rules) ||
        conditions.length === 0 || conditions.length > 10)) {
      issues.push(`Question ${number} has an invalid condition group.`);
    }
    if (conditions.length) {
      conditions.forEach((condition) => {
        const sourceIndex = questions.findIndex(
          (candidate) => candidate._id === condition.questionId
        );
        if (sourceIndex < 0 || sourceIndex >= index) {
          issues.push(`Question ${number} must branch from an earlier question.`);
          return;
        }
        const source = questions[sourceIndex];
        if (!conditionOperators.has(condition.operator) ||
          !operatorsForSource(source).includes(condition.operator)) {
          issues.push(`Question ${number} uses an unsupported branching condition.`);
          return;
        }
        if (['answered', 'unanswered'].includes(condition.operator)) return;
        if (typeof condition.value !== 'string' || !condition.value.trim()) {
          issues.push(`Question ${number} needs a value for its branching condition.`);
          return;
        }
        if (choiceTypes.has(source.type) &&
          !conditionValuesFor(source).includes(condition.value)) {
          issues.push(`Question ${number} has a condition value that is no longer an option.`);
        }
        if (scaleTypes.has(source.type) &&
          !valuesForScale(source).includes(condition.value)) {
          issues.push(`Question ${number} must use a value within the source scale.`);
        }
      });
    }
  });

  return issues;
}

function QuestionOptions({ question, updateQuestion }) {
  if (!optionTypes.has(question.type)) return null;
  if (question.type === 'yes-no') {
    return (
      <div className="mt-4 flex gap-2">
        {['Yes', 'No'].map((option) => (
          <span key={option} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            {option}
          </span>
        ))}
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
      <p className="mb-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">
        {question.type === 'ranking' ? 'Items to rank' : 'Answer options'}
      </p>
      <div className="space-y-2.5">
        {question.options.map((option, optionIndex) => (
          <div key={optionIndex} className="flex items-center gap-2.5">
            <Circle size={16} className="shrink-0 text-slate-300" />
            <input
              aria-label={`Option ${optionIndex + 1}`}
              className="input w-full bg-white"
              maxLength={200}
              value={option}
              onChange={(event) => {
                const options = [...question.options];
                options[optionIndex] = event.target.value;
                updateQuestion({ options });
              }}
              placeholder={`Option ${optionIndex + 1}`}
            />
            <button
              type="button"
              disabled={question.options.length <= 2}
              onClick={() =>
                updateQuestion({
                  options: question.options.filter((_, index) => index !== optionIndex)
                })
              }
              className="rounded-lg p-2.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
              aria-label={`Remove option ${optionIndex + 1}`}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </div>
      {question.options.length < 25 && (
        <button
          type="button"
          onClick={() => updateQuestion({ options: [...question.options, ''] })}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-600 transition-colors hover:bg-brand-50"
        >
          <Plus size={14} />
          <span>Add option</span>
        </button>
      )}
    </div>
  );
}

function StringListEditor({ label, values, onChange, maxItems, placeholder }) {
  const setValue = (index, value) => onChange(
    values.map((current, currentIndex) => currentIndex === index ? value : current)
  );
  return (
    <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4">
      <p className="mb-3 text-xs font-semibold tracking-wide text-slate-500 uppercase">{label}</p>
      <div className="space-y-2">
        {values.map((value, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              className="input bg-white"
              maxLength={150}
              value={value}
              onChange={(event) => setValue(index, event.target.value)}
              aria-label={`${label} ${index + 1}`}
              placeholder={`${placeholder} ${index + 1}`}
            />
            <button
              type="button"
              disabled={values.length <= (label === 'Rows' ? 1 : 2)}
              onClick={() => onChange(values.filter((_, currentIndex) => currentIndex !== index))}
              className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
              aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </div>
      {values.length < maxItems && (
        <button
          type="button"
          onClick={() => onChange([...values, ''])}
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-600 hover:bg-brand-50"
        >
          <Plus size={14} /> Add {label.toLowerCase().replace(/s$/, '')}
        </button>
      )}
    </div>
  );
}

function BranchingControls({ question, questions, index, updateQuestion }) {
  const sources = questions.slice(0, index);
  const group = question.conditionGroup || (question.condition
    ? { logic: 'and', rules: [question.condition] }
    : null);
  const rules = group?.rules || [];

  function commitGroup(nextGroup) {
    if (!nextGroup?.rules?.length) {
      updateQuestion({ conditionGroup: undefined, condition: undefined });
      return;
    }

    const [onlyRule] = nextGroup.rules;
    const source = sources.find((candidate) => candidate._id === onlyRule.questionId);
    const legacyCondition = nextGroup.rules.length === 1 &&
      ['equals', 'not-equals'].includes(onlyRule.operator) &&
      source && (choiceTypes.has(source.type) || scaleTypes.has(source.type))
      ? onlyRule
      : undefined;
    updateQuestion({
      conditionGroup: nextGroup,
      condition: legacyCondition
    });
  }

  function changeRule(ruleIndex, changes) {
    commitGroup({
      ...group,
      rules: rules.map((rule, currentIndex) =>
        currentIndex === ruleIndex ? { ...rule, ...changes } : rule
      )
    });
  }

  function setSource(ruleIndex, sourceId) {
    const source = sources.find((candidate) => candidate._id === sourceId);
    if (!source) return;
    const operators = operatorsForSource(source);
    const operator = operators.includes('equals') ? 'equals' : 'answered';
    const values = conditionValuesFor(source);
    changeRule(ruleIndex, {
      questionId: sourceId,
      operator,
      value: values[0] || ''
    });
  }

  function addRule() {
    const source = sources[0];
    if (!source || rules.length >= 10) return;
    const operator = operatorsForSource(source).includes('equals') ? 'equals' : 'answered';
    commitGroup({
      logic: group?.logic || 'and',
      rules: [...rules, {
        questionId: source._id,
        operator,
        value: conditionValuesFor(source)[0] || ''
      }]
    });
  }

  if (index === 0) return null;

  return (
    <div className="mt-5 rounded-xl border border-violet-100 bg-violet-50/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs font-semibold text-slate-700">Show this question when</p>
        {rules.length > 1 && (
          <label className="flex items-center gap-2 text-xs font-medium text-slate-600">
            Match
            <select
              className="input bg-white py-1.5 text-xs"
              value={group.logic}
              onChange={(event) => commitGroup({ ...group, logic: event.target.value })}
              aria-label="Condition group logic"
            >
              <option value="and">ALL conditions (AND)</option>
              <option value="or">ANY condition (OR)</option>
            </select>
          </label>
        )}
      </div>

      {rules.map((rule, ruleIndex) => {
        const source = sources.find((candidate) => candidate._id === rule.questionId);
        const operators = source ? operatorsForSource(source) : [];
        const values = source ? conditionValuesFor(source) : [];
        const hasValue = !['answered', 'unanswered'].includes(rule.operator);

        return (
          <div key={`${rule.questionId}-${ruleIndex}`} className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(130px,0.8fr)_minmax(120px,1fr)_auto]">
            <label className="text-xs font-medium text-slate-600">
              Question
              <select
                className="input mt-1 bg-white text-sm font-normal"
                value={rule.questionId}
                onChange={(event) => setSource(ruleIndex, event.target.value)}
                aria-label={`Condition ${ruleIndex + 1} question`}
              >
                {sources.map((candidate) => (
                  <option key={candidate._id} value={candidate._id}>
                    Q{questions.findIndex((item) => item._id === candidate._id) + 1}:{' '}
                    {candidate.questionText || 'Untitled question'}
                  </option>
                ))}
                {!source && (
                  <option value={rule.questionId} disabled>
                    Reorder to restore source
                  </option>
                )}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600">
              Answer
              <select
                className="input mt-1 bg-white text-sm font-normal"
                value={rule.operator}
                onChange={(event) => {
                  const operator = event.target.value;
                  changeRule(ruleIndex, {
                    operator,
                    value: ['answered', 'unanswered'].includes(operator)
                      ? ''
                      : rule.value || values[0] || ''
                  });
                }}
                aria-label={`Condition ${ruleIndex + 1} operator`}
                disabled={!source}
              >
                {operators.map((operator) => (
                  <option key={operator} value={operator}>
                    {{
                      answered: 'Has an answer',
                      unanswered: 'Is unanswered',
                      equals: 'Equals',
                      'not-equals': 'Does not equal',
                      contains: 'Contains',
                      'not-contains': 'Does not contain'
                    }[operator]}
                  </option>
                ))}
              </select>
            </label>
            {hasValue && (
              <label className="text-xs font-medium text-slate-600">
                Value
                {values.length ? (
                  <select
                    className="input mt-1 bg-white text-sm font-normal"
                    value={rule.value}
                    onChange={(event) => changeRule(ruleIndex, { value: event.target.value })}
                    aria-label={`Condition ${ruleIndex + 1} value`}
                  >
                    {!values.includes(rule.value) && (
                      <option value={rule.value} disabled>Select a valid value</option>
                    )}
                    {values.map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                ) : (
                  <input
                    className="input mt-1 bg-white text-sm font-normal"
                    maxLength={500}
                    value={rule.value || ''}
                    onChange={(event) => changeRule(ruleIndex, { value: event.target.value })}
                    aria-label={`Condition ${ruleIndex + 1} value`}
                    placeholder="Enter a value"
                  />
                )}
              </label>
            )}
            {rules.length > 1 && (
              <button
                type="button"
                className="mt-5 rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                onClick={() => commitGroup({
                  ...group,
                  rules: rules.filter((_, currentIndex) => currentIndex !== ruleIndex)
                })}
                aria-label={`Remove condition ${ruleIndex + 1}`}
              >
                <Trash2 size={16} />
              </button>
            )}
          </div>
        );
      })}

      {!sources.length && (
        <p className="mt-3 text-xs leading-5 text-slate-500">
          Add an earlier question to create a branch.
        </p>
      )}
      {sources.length > 0 && rules.length < 10 && (
        <button
          type="button"
          className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-white"
          onClick={addRule}
        >
          <Plus size={14} />
          Add condition
        </button>
      )}
    </div>
  );
}

function SortableQuestion({ question, index, questions, onUpdate, onDuplicate, onRemove }) {
  const {
    attributes,
    isDragging,
    listeners,
    setNodeRef,
    transform,
    transition
  } = useSortable({ id: question._id });
  const isLegacyType = !['short-text', 'single-choice'].includes(question.type);

  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`card rounded-2xl border bg-white p-5 shadow-sm transition-shadow sm:p-6 ${
        isDragging ? 'z-10 border-brand-600/40 opacity-80 shadow-xl' : 'border-slate-200/80'
      }`}
      aria-label={`Question ${index + 1}`}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            className="touch-none rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
            aria-label={`Reorder question ${index + 1}. Use arrow keys to move.`}
            {...attributes}
            {...listeners}
          >
            <GripVertical size={18} />
          </button>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-xs font-bold text-brand-600">
            Q{index + 1}
          </span>
          <h2 className="text-sm font-semibold text-slate-900">
            Question {index + 1}
          </h2>
          {question.required && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
              Required
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onDuplicate(question)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-brand-50 hover:text-brand-600"
            aria-label={`Duplicate question ${index + 1}`}
          >
            <Copy size={14} />
            <span>Duplicate</span>
          </button>
          {questions.length > 1 && (
            <button
              type="button"
              onClick={() => onRemove(question._id)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:bg-red-50 hover:text-red-600"
              aria-label={`Delete question ${index + 1}`}
            >
              <Trash2 size={14} />
              <span className="hidden sm:inline">Delete</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
        <label className="sr-only" htmlFor={`question-text-${question._id}`}>Question text</label>
        <input
          id={`question-text-${question._id}`}
          className="input w-full"
          maxLength={500}
          value={question.questionText}
          onChange={(event) => onUpdate({ questionText: event.target.value })}
          placeholder="Enter question text"
        />
        <label className="sr-only" htmlFor={`question-type-${question._id}`}>Question type</label>
        <select
          id={`question-type-${question._id}`}
          className="input w-full cursor-pointer"
          value={isLegacyType ? '' : question.type}
          onChange={(event) => {
            const type = event.target.value;
            onUpdate({
              type,
              options: type === 'single-choice'
                ? (optionTypes.has(question.type) && question.options.length
                  ? question.options
                  : ['', ''])
                : []
            });
          }}
        >
          {isLegacyType && <option value="" disabled>Saved legacy type (unchanged)</option>}
          <option value="short-text">Short Text</option>
          <option value="single-choice">Single Choice</option>
        </select>
      </div>

      <QuestionOptions
        question={question}
        updateQuestion={(changes) => onUpdate(changes)}
      />
      {question.type === 'rating' && (
        <p className="mt-3 text-xs text-slate-500">Respondents choose a rating from 1 to 5.</p>
      )}
      {question.type === 'linear-scale' && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold text-slate-600">
            Scale minimum
            <input
              type="number"
              min="-10"
              max="99"
              className="input mt-1.5"
              value={question.scaleMin}
              onChange={(event) => onUpdate({ scaleMin: Number(event.target.value) })}
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Scale maximum
            <input
              type="number"
              min="-9"
              max="100"
              className="input mt-1.5"
              value={question.scaleMax}
              onChange={(event) => onUpdate({ scaleMax: Number(event.target.value) })}
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Minimum label <span className="font-normal text-slate-400">(optional)</span>
            <input
              type="text"
              maxLength={100}
              className="input mt-1.5"
              value={question.scaleMinLabel || ''}
              onChange={(event) => onUpdate({ scaleMinLabel: event.target.value })}
              placeholder="e.g. Not at all likely"
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Maximum label <span className="font-normal text-slate-400">(optional)</span>
            <input
              type="text"
              maxLength={100}
              className="input mt-1.5"
              value={question.scaleMaxLabel || ''}
              onChange={(event) => onUpdate({ scaleMaxLabel: event.target.value })}
              placeholder="e.g. Extremely likely"
            />
          </label>
        </div>
      )}
      {question.type === 'slider' && (
        <div className="mt-4 grid max-w-sm grid-cols-2 gap-3">
          {['scaleMin', 'scaleMax'].map((field) => (
            <label key={field} className="text-xs font-semibold text-slate-600">
              {field === 'scaleMin' ? 'Slider minimum' : 'Slider maximum'}
              <input
                type="number"
                min="-10"
                max="100"
                className="input mt-1.5"
                value={question[field]}
                onChange={(event) => onUpdate({ [field]: Number(event.target.value) })}
              />
            </label>
          ))}
        </div>
      )}
      {question.type === 'matrix' && (
        <>
          <StringListEditor
            label="Rows"
            values={question.matrixRows}
            onChange={(matrixRows) => onUpdate({ matrixRows })}
            maxItems={20}
            placeholder="Row"
          />
          <StringListEditor
            label="Columns"
            values={question.matrixColumns}
            onChange={(matrixColumns) => onUpdate({ matrixColumns })}
            maxItems={10}
            placeholder="Column"
          />
        </>
      )}
      {question.type === 'nps' && (
        <p className="mt-3 text-xs text-slate-500">Respondents choose a score from 0 to 10.</p>
      )}
      {question.type === 'emoji-rating' && (
        <p className="mt-3 text-xs text-slate-500">Respondents choose from {ratingEmojis.join(' ')}.</p>
      )}
      {question.type === 'file-upload' && (
        <p className="mt-3 text-xs text-slate-500">
          PNG, JPEG, or PDF · maximum 2 MB per file and 6 MB total per response.
        </p>
      )}

      <BranchingControls
        question={question}
        questions={questions}
        index={index}
        updateQuestion={(changes) => onUpdate(changes)}
      />

      <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
        <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={question.required}
            onChange={(event) => onUpdate({ required: event.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-600"
          />
          Required question
        </label>
        {index > 0 && (
          <span className="hidden text-xs text-slate-400 sm:inline">
            Branching questions must follow their source
          </span>
        )}
      </div>
    </section>
  );
}

function PreviewQuestion({ question, index, answer, onChange }) {
  const [fileError, setFileError] = useState('');
  const rankingOptions = Array.isArray(answer) ? answer : question.options.filter(Boolean);
  const readFile = async (file) => {
    try {
      onChange(await readSurveyFile(file));
      setFileError('');
    } catch (error) {
      setFileError(error.message);
    }
  };
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-sm font-semibold text-slate-900">
        {index + 1}. {question.questionText || 'Untitled question'}
        {question.required && <span className="ml-1 text-red-500">*</span>}
      </h3>
      {question.type === 'short-text' && (
        <input
          className="input mt-4"
          value={answer || ''}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Type your answer here..."
        />
      )}
      {(question.type === 'date' || question.type === 'date-picker') && (
        <input
          type="date"
          className="input mt-4"
          value={answer || ''}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {question.type === 'long-text' && (
        <textarea
          className="input mt-4 min-h-28 resize-y"
          value={answer || ''}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Type your answer here..."
        />
      )}
      {choiceTypes.has(question.type) && (
        question.type === 'dropdown' ? (
          <select
            className="input mt-4"
            value={answer || ''}
            onChange={(event) => onChange(event.target.value)}
          >
            <option value="">Select an option</option>
            {question.options.filter(Boolean).map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        ) : (
          <div className="mt-4 space-y-2">
            {(question.type === 'yes-no' ? ['Yes', 'No'] : question.options.filter(Boolean)).map((option) => {
            const selected = Array.isArray(answer)
              ? answer.includes(option)
              : answer === option;
            return (
              <label key={option} className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 px-4 py-3 text-sm hover:bg-slate-50">
                <input
                  type={question.type === 'multiple-choice' ? 'checkbox' : 'radio'}
                  name={`preview-${question._id}`}
                  checked={selected}
                  onChange={() => {
                    if (question.type !== 'multiple-choice') onChange(option);
                    else {
                      const selectedValues = Array.isArray(answer) ? answer : [];
                      onChange(
                        selected
                          ? selectedValues.filter((value) => value !== option)
                          : [...selectedValues, option]
                      );
                    }
                  }}
                  className="h-4 w-4 accent-brand-600"
                />
                {option}
              </label>
            );
            })}
          </div>
        )
      )}
      {question.type === 'ranking' && (
        <div className="mt-4 space-y-2">
          {rankingOptions.map((option, optionIndex) => (
            <div key={option} className="flex items-center gap-3 rounded-xl border border-slate-200 px-3 py-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">
                {optionIndex + 1}
              </span>
              <span className="flex-1 text-sm">{option}</span>
              <button
                type="button"
                disabled={optionIndex === 0}
                onClick={() => {
                  const next = [...rankingOptions];
                  [next[optionIndex - 1], next[optionIndex]] = [next[optionIndex], next[optionIndex - 1]];
                  onChange(next);
                }}
                aria-label={`Move ${option} up`}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
              ><ArrowUp size={15} /></button>
              <button
                type="button"
                disabled={optionIndex === rankingOptions.length - 1}
                onClick={() => {
                  const next = [...rankingOptions];
                  [next[optionIndex], next[optionIndex + 1]] = [next[optionIndex + 1], next[optionIndex]];
                  onChange(next);
                }}
                aria-label={`Move ${option} down`}
                className="rounded-md p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30"
              ><ArrowDown size={15} /></button>
            </div>
          ))}
        </div>
      )}
      {question.type === 'matrix' && (
        <div className="mt-4 space-y-3">
          {question.matrixRows.map((row) => (
            <label key={row} className="block text-sm font-medium text-slate-700">
              {row}
              <select
                className="input mt-1.5 bg-white"
                value={answer?.[row] || ''}
                onChange={(event) => onChange({ ...answer, [row]: event.target.value })}
              >
                <option value="">Select an option</option>
                {question.matrixColumns.map((column) => <option key={column}>{column}</option>)}
              </select>
            </label>
          ))}
        </div>
      )}
      {question.type === 'file-upload' && (
        <div className="mt-4">
          <input
            type="file"
            accept={SURVEY_UPLOAD_ACCEPT}
            className="input"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void readFile(file);
            }}
          />
          {answer?.name && <p className="mt-2 text-xs text-slate-500">{answer.name}</p>}
          {fileError && <p className="mt-2 text-xs text-red-600" role="alert">{fileError}</p>}
          <p className="mt-1 text-xs text-slate-500">
            PNG, JPEG, or PDF · maximum {Math.round(SURVEY_UPLOAD_MAX_BYTES / (1024 * 1024))} MB.
          </p>
        </div>
      )}
      {question.type === 'slider' && (
        <label className="mt-4 block">
          <input
            type="range"
            min={question.scaleMin}
            max={question.scaleMax}
            value={answer ?? question.scaleMin}
            onChange={(event) => onChange(Number(event.target.value))}
            className="w-full accent-brand-600"
          />
          <span className="text-sm font-semibold text-brand-700">{answer ?? question.scaleMin}</span>
        </label>
      )}
      {question.type === 'nps' && (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {valuesForScale(question).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onChange(value)}
              className={`h-9 w-9 rounded-lg border text-sm font-semibold ${
                Number(answer) === value ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-slate-200'
              }`}
            >{value}</button>
          ))}
        </div>
      )}
      {question.type === 'emoji-rating' && (
        <div className="mt-4 flex gap-2">
          {ratingEmojis.map((emoji, index) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onChange(index + 1)}
              aria-label={`Rate ${index + 1} out of 5`}
              className={`rounded-xl border p-2 text-2xl ${
                Number(answer) === index + 1 ? 'border-brand-600 bg-brand-50' : 'border-slate-200'
              }`}
            >{emoji}</button>
          ))}
        </div>
      )}
      {scaleTypes.has(question.type) && (
        !['slider', 'nps', 'emoji-rating', 'star-rating'].includes(question.type) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {valuesForScale(question).map((value) => (
            <label
              key={value}
              className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border text-sm font-semibold ${
                String(answer) === value
                  ? 'border-brand-600 bg-brand-50 text-brand-700'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name={`preview-${question._id}`}
                value={value}
                checked={Number(answer) === Number(value)}
                onChange={() => onChange(Number(value))}
                className="sr-only"
              />
              {value}
            </label>
          ))}
        </div>
        )
      )}
      {question.type === 'linear-scale' && (
        <div className="mt-2 flex max-w-sm justify-between gap-4 text-xs text-slate-500">
          <span>{question.scaleMinLabel || question.scaleMin}</span>
          <span>{question.scaleMaxLabel || question.scaleMax}</span>
        </div>
      )}
      {question.type === 'star-rating' && (
        <div className="mt-4 flex gap-1">
          {ratingValues.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => onChange(Number(value))}
              aria-label={`Rate ${value} out of 5 stars`}
              className={`rounded-lg p-1 text-2xl ${Number(answer) >= Number(value) ? 'text-amber-400' : 'text-slate-300'}`}
            >★</button>
          ))}
        </div>
      )}
    </section>
  );
}

function PreviewModal({ title, description, questions, onClose }) {
  const [answers, setAnswers] = useState({});
  const visibleQuestions = getVisibleQuestions(questions, answers);
  const visibleIndexes = new Map(questions.map((question, index) => [question._id, index]));

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/50 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="survey-preview-title"
    >
      <div className="my-auto w-full max-w-3xl rounded-2xl bg-slate-50 p-4 shadow-2xl sm:p-7">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">Live preview</p>
            <h2 id="survey-preview-title" className="mt-1 text-lg font-bold text-slate-900">
              Respondent view
            </h2>
          </div>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-white hover:text-slate-900"
            aria-label="Close preview"
          >
            <X size={20} />
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          <h1 className="text-2xl font-bold text-slate-900">
            {title || 'Your survey title'}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {description || 'Your survey description will appear here.'}
          </p>
        </div>

        <div className="mt-4 space-y-3">
          {visibleQuestions.map((question) => (
            <PreviewQuestion
              key={question._id}
              question={question}
              index={visibleIndexes.get(question._id)}
              answer={answers[question._id]}
              onChange={(answer) =>
                setAnswers((current) =>
                  updateVisibleAnswers(questions, current, question._id, answer)
                )
              }
            />
          ))}
          {visibleQuestions.length === 0 && (
            <p className="rounded-xl bg-white p-5 text-sm text-slate-500">
              Add a question to see the respondent preview.
            </p>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-slate-500">
          Preview only — responses are not submitted.
        </p>
      </div>
    </div>
  );
}

function GenerateQuestionsModal({
  existingQuestions,
  existingQuestionIds,
  availableSlots,
  questionNumberOffset,
  onClose,
  onGenerationStart,
  onGenerate
}) {
  const { notify } = useToast();
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [count, setCount] = useState(Math.min(5, availableSlots));
  const [type, setType] = useState('short-text');
  const [instructions, setInstructions] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [generatedQuestions, setGeneratedQuestions] = useState(null);
  const generationInProgressRef = useRef(false);
  const additionInProgressRef = useRef(false);

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape' && !generating) onClose();
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [generating, onClose]);

  async function submit(event) {
    event.preventDefault();
    if (generationInProgressRef.current) return;
    setError('');
    if (!topic.trim()) {
      setError('Survey topic is required.');
      return;
    }
    if (!Number.isInteger(count) || count < 1 || count > 20) {
      setError('Choose a whole number of questions from 1 to 20.');
      return;
    }
    if (count > availableSlots) {
      setError(`There is room for only ${availableSlots} more questions in this survey.`);
      return;
    }

    generationInProgressRef.current = true;
    setGeneratedQuestions(null);
    setGenerating(true);
    try {
      onGenerationStart(topic.trim(), description.trim());
      const { data } = await api.post('/surveys/generate-questions', {
        topic: topic.trim(),
        description: description.trim(),
        count,
        type,
        instructions: instructions.trim(),
        existingQuestions
      });
      const validatedQuestions = validateGeneratedQuestions(data.questions, {
        count,
        type,
        existingQuestions
      });
      setGeneratedQuestions(assignUniqueQuestionIds(
        validatedQuestions,
        existingQuestionIds,
        createQuestionId
      ));
      notify('success', `${validatedQuestions.length} questions generated. Review them before adding.`);
    } catch (generateError) {
      if (!generateError.isAxiosError) {
        notify('error', generateError.message || 'An unexpected error occurred. Please try again.');
      }
      setError(
        generateError.response?.data?.message ||
        generateError.message ||
        'Unable to generate questions. Please try again.'
      );
    } finally {
      generationInProgressRef.current = false;
      setGenerating(false);
    }
  }

  function updateGeneratedQuestion(questionId, changes) {
    setGeneratedQuestions((items) => items.map((question) =>
      question._id === questionId ? { ...question, ...changes } : question
    ));
  }

  function changeGeneratedQuestionType(questionId, nextType) {
    setGeneratedQuestions((items) => items.map((question) => {
      if (question._id !== questionId) return question;
      return {
        ...question,
        type: nextType,
        options: nextType === 'single-choice'
          ? (question.type === 'single-choice' ? question.options : ['', '', ''])
          : []
      };
    }));
  }

  function updateGeneratedOption(questionId, optionIndex, value) {
    setGeneratedQuestions((items) => items.map((question) => {
      if (question._id !== questionId) return question;
      const options = [...question.options];
      options[optionIndex] = value;
      return { ...question, options };
    }));
  }

  function removeGeneratedOption(questionId, optionIndex) {
    setGeneratedQuestions((items) => items.map((question) =>
      question._id === questionId
        ? { ...question, options: question.options.filter((_, index) => index !== optionIndex) }
        : question
    ));
  }

  function removeGeneratedQuestion(questionId) {
    setGeneratedQuestions((items) => items.filter((question) => question._id !== questionId));
  }

  function addToSurvey() {
    if (additionInProgressRef.current) return;
    try {
      const validatedQuestions = validateGeneratedQuestions(generatedQuestions, {
        count: generatedQuestions.length,
        type,
        existingQuestions,
        requireMixed: false
      });
      additionInProgressRef.current = true;
      onGenerate(validatedQuestions);
      onClose();
    } catch (validationError) {
      additionInProgressRef.current = false;
      setError(validationError.message);
      notify('error', validationError.message);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="generate-questions-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !generating) onClose();
      }}
    >
      <form
        onSubmit={submit}
        className="my-auto w-full max-w-xl overflow-hidden rounded-2xl border border-white/60 bg-white shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 bg-gradient-to-br from-violet-50 via-white to-indigo-50 px-6 py-5">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
              <Sparkles size={20} />
            </div>
            <div>
              <h2 id="generate-questions-title" className="text-lg font-bold text-slate-900">
                Generate questions with AI
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Share a topic and we’ll draft questions for your survey.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={generating}
            className="rounded-lg p-2 text-slate-400 transition hover:bg-white hover:text-slate-700 disabled:opacity-50"
            aria-label="Close question generator"
          >
            <X size={18} />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-4 overflow-y-auto px-6 py-5">
          {generatedQuestions ? (
            <>
              <p className="text-sm text-slate-600">
                Review and edit the generated questions. Numbers continue from your current survey.
              </p>
              {generatedQuestions.length === 0 && (
                <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-sm text-slate-500">
                  All generated questions were removed. Generate again or close this window.
                </p>
              )}
              {generatedQuestions.map((question, index) => (
                <article key={question._id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Question {questionNumberOffset + index + 1}
                    </h3>
                    <button
                      type="button"
                      onClick={() => removeGeneratedQuestion(question._id)}
                      className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                      aria-label={`Delete generated question ${questionNumberOffset + index + 1}`}
                    >
                      <Trash2 size={14} />
                      Remove
                    </button>
                  </div>
                  <label className="mb-3 block text-xs font-semibold text-slate-600">
                    Question text
                    <input
                      className="input mt-1.5"
                      value={question.questionText}
                      maxLength={500}
                      onChange={(event) => updateGeneratedQuestion(question._id, {
                        questionText: event.target.value
                      })}
                    />
                  </label>
                  <label className="block text-xs font-semibold text-slate-600">
                    Question type
                    <select
                      className="input mt-1.5"
                      value={question.type}
                      onChange={(event) => changeGeneratedQuestionType(question._id, event.target.value)}
                    >
                      <option value="short-text">Short Text</option>
                      <option value="single-choice">Single Choice</option>
                    </select>
                  </label>
                  {question.type === 'single-choice' && (
                    <div className="mt-3 space-y-2">
                      <p className="text-xs font-semibold text-slate-600">
                        Answer options <span className="font-normal text-slate-400">(3–5 required)</span>
                      </p>
                      {question.options.map((option, optionIndex) => (
                        <div key={`${question._id}-option-${optionIndex}`} className="flex items-center gap-2">
                          <input
                            className="input"
                            value={option}
                            maxLength={200}
                            aria-label={`Question ${questionNumberOffset + index + 1} option ${optionIndex + 1}`}
                            onChange={(event) => updateGeneratedOption(
                              question._id,
                              optionIndex,
                              event.target.value
                            )}
                          />
                          <button
                            type="button"
                            onClick={() => removeGeneratedOption(question._id, optionIndex)}
                            className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Remove option ${optionIndex + 1} from question ${questionNumberOffset + index + 1}`}
                          >
                            <X size={15} />
                          </button>
                        </div>
                      ))}
                      {question.options.length < 5 && (
                        <button
                          type="button"
                          onClick={() => updateGeneratedQuestion(question._id, {
                            options: [...question.options, '']
                          })}
                          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                        >
                          <Plus size={14} />
                          Add option
                        </button>
                      )}
                    </div>
                  )}
                  {question.type === 'short-text' && (
                    <p className="mt-2 text-xs text-slate-500">Respondents will enter a short written answer.</p>
                  )}
                </article>
              ))}
            </>
          ) : (
            <>
            <div>
              <label htmlFor="ai-survey-topic" className="mb-1.5 block text-sm font-medium text-slate-700">
                Survey topic <span className="text-red-500">*</span>
              </label>
              <input
                id="ai-survey-topic"
                className="input"
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                placeholder="e.g. Customer Satisfaction"
                maxLength={200}
                required
                autoFocus
              />
            </div>
            <div>
              <label htmlFor="ai-survey-description" className="mb-1.5 block text-sm font-medium text-slate-700">
                Survey description <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <textarea
                id="ai-survey-description"
                className="input min-h-20 resize-y"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What information do you want to collect?"
                maxLength={2000}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="ai-question-count" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Number of questions
                </label>
                <input
                  id="ai-question-count"
                  className="input"
                  type="number"
                  min="1"
                  max={Math.min(20, availableSlots)}
                  step="1"
                  value={count}
                  onChange={(event) => setCount(Number(event.target.value))}
                />
              </div>
              <div>
                <label htmlFor="ai-question-type" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Question type
                </label>
                <select
                  id="ai-question-type"
                  className="input"
                  value={type}
                  onChange={(event) => setType(event.target.value)}
                >
                  <option value="short-text">Short Text</option>
                  <option value="single-choice">Single Choice</option>
                  <option value="mixed">Mixed</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="ai-additional-instructions" className="mb-1.5 block text-sm font-medium text-slate-700">
                Additional instructions <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <textarea
                id="ai-additional-instructions"
                className="input min-h-20 resize-y"
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                placeholder="e.g. Keep the questions neutral and easy to understand"
                maxLength={2000}
              />
            </div>
            {availableSlots < 1 && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800" role="status">
                There is not enough room. A survey can contain at most 100 questions.
              </p>
            )}
            </>
          )}
          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 bg-slate-50/70 px-6 py-4 sm:flex-row sm:justify-end">
          {generatedQuestions ? (
            <>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setGeneratedQuestions(null);
                  setError('');
                }}
              >
                Generate again
              </button>
              <button
                type="button"
                onClick={addToSurvey}
                disabled={generating || generatedQuestions.length === 0}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Plus size={16} />
                Add {generatedQuestions.length} to survey
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn-secondary" onClick={onClose} disabled={generating}>
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={generating || availableSlots < 1 || count < 1 || count > 20 || count > availableSlots}
              >
                {generating ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />}
                {generating ? 'Generating questions...' : 'Generate Questions'}
              </button>
            </>
          )}
        </div>
      </form>
    </div>
  );
}

export default function SurveyEditorPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useToast();
  const [searchParams] = useSearchParams();
  const templateId = searchParams.get('template');
  const sessionDraftKey = `surveyhub:new-draft:${templateId || 'blank'}`;
  const draftIdRef = useRef('');
  const hadSessionDraftRef = useRef(false);
  if (!draftIdRef.current) {
    let savedDraftId = '';
    try {
      savedDraftId = sessionStorage.getItem(sessionDraftKey) || '';
    } catch {}
    if (!savedDraftId) {
      try {
        savedDraftId = localStorage.getItem(sessionDraftKey) || '';
      } catch {}
    }
    hadSessionDraftRef.current = Boolean(savedDraftId);
    draftIdRef.current = id || savedDraftId || createQuestionId();
    if (!id && !savedDraftId) {
      try {
        sessionStorage.setItem(sessionDraftKey, draftIdRef.current);
      } catch {
        try {
          localStorage.setItem(sessionDraftKey, draftIdRef.current);
        } catch {}
      }
    }
  }
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const aiPopulatedTitleRef = useRef('');
  const aiPopulatedDescriptionRef = useRef('');
  const [questions, setQuestions] = useState([blankQuestion()]);
  const [loading, setLoading] = useState(Boolean(id));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [autosaveStatus, setAutosaveStatus] = useState('idle');
  const [autosaveError, setAutosaveError] = useState('');
  const [recoveryWarning, setRecoveryWarning] = useState('');
  const [dirty, setDirty] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [generateQuestionsOpen, setGenerateQuestionsOpen] = useState(false);
  const autosaverRef = useRef(null);
  const readyRef = useRef(false);
  const persistedDraftRef = useRef(Boolean(id));
  const serverRevisionRef = useRef(0);
  const pendingRequestIdRef = useRef('');
  const questionEditsRef = useRef(false);

  function writeLocalDraft(record) {
    try {
      localStorage.setItem(localDraftKey(draftIdRef.current), JSON.stringify(record));
      setRecoveryWarning('');
    } catch {
      setRecoveryWarning('Browser recovery storage is unavailable. Keep this page open until autosave succeeds.');
    }
  }

  function readLocalDraft(draftId) {
    try {
      const stored = localStorage.getItem(localDraftKey(draftId));
      return stored ? JSON.parse(stored) : null;
    } catch {
      setRecoveryWarning('The local recovery copy could not be read.');
      return null;
    }
  }

  function applyPayload(payload) {
    setTitle(payload.title || '');
    setDescription(payload.description || '');
    aiPopulatedTitleRef.current = '';
    aiPopulatedDescriptionRef.current = '';
    setQuestions((payload.questions || []).map((question) => {
      const currentQuestion = { ...question };
      delete currentQuestion.description;
      return currentQuestion;
    }));
  }

  useEffect(() => {
    const autosaver = createSurveyAutosaver({
      save: async (payload, { version }) => {
        const draftId = draftIdRef.current;
        const requestId = pendingRequestIdRef.current || createQuestionId();
        pendingRequestIdRef.current = requestId;
        writeLocalDraft({
          payload,
          pending: true,
          serverRevision: serverRevisionRef.current,
          requestId,
          version
        });

        const request = {
          ...payload,
          draftId,
          requestId,
          expectedRevision: serverRevisionRef.current
        };
        const result = persistedDraftRef.current
          ? await api.patch(`/surveys/${draftId}/autosave`, request)
          : await api.post('/surveys/autosave', request);
        persistedDraftRef.current = true;
        serverRevisionRef.current = result.data.survey.autosaveRevision;
        return { survey: result.data.survey, requestId };
      },
      onSaved: (result, { payload, version, isLatest }) => {
        serverRevisionRef.current = result.survey.autosaveRevision;
        pendingRequestIdRef.current = '';
        if (isLatest) {
          writeLocalDraft({
            payload,
            pending: false,
            serverRevision: serverRevisionRef.current,
            requestId: '',
            version
          });
          setDirty(false);
          setAutosaveError('');
          return;
        }

        const local = readLocalDraft(draftIdRef.current);
        if (local) {
          writeLocalDraft({
            ...local,
            pending: true,
            serverRevision: serverRevisionRef.current,
            requestId: ''
          });
        }
      },
      onFailure: (saveError, { payload, version, isLatest }) => {
        if (!isLatest) {
          pendingRequestIdRef.current = '';
          return;
        }
        writeLocalDraft({
          payload,
          pending: true,
          serverRevision: serverRevisionRef.current,
          requestId: pendingRequestIdRef.current,
          version
        });
        setAutosaveError(
          saveError.response?.data?.message ||
          'Autosave failed. Your latest changes are preserved in this browser; retry when connected.'
        );
      }
    });
    autosaverRef.current = autosaver;
    return () => {
      autosaver.dispose();
      autosaverRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!readyRef.current || !dirty) return undefined;
    const payload = { title, description, questions };
    const version = autosaverRef.current?.schedule(payload);
    writeLocalDraft({
      payload,
      pending: true,
      serverRevision: serverRevisionRef.current,
      requestId: pendingRequestIdRef.current,
      version
    });
    return undefined;
  }, [title, description, questions, dirty]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  const issues = useMemo(
    () => validateDraft(title, description, questions),
    [title, description, questions]
  );
  useEffect(() => {
    let active = true;
    readyRef.current = false;
    setLoading(true);
    setError('');

    async function loadDraft() {
      const currentDraftId = id || draftIdRef.current;
      if (id) {
        draftIdRef.current = id;
        persistedDraftRef.current = true;
      }
      const local = readLocalDraft(currentDraftId);
      let survey = null;
      const shouldFetch = Boolean(id || hadSessionDraftRef.current);

      if (shouldFetch) {
        try {
          const { data } = await api.get(`/surveys/${currentDraftId}`);
          survey = data.survey;
        } catch (loadError) {
          if (loadError.response?.status !== 404 && !local) {
            throw loadError;
          }
        }
      }
      if (!active) return;

      if (survey) {
        persistedDraftRef.current = true;
        serverRevisionRef.current = survey.autosaveRevision || 0;
        const useLocal = local?.pending === true;
        applyPayload(useLocal ? local.payload : editorPayload(survey));
        if (useLocal) {
          pendingRequestIdRef.current = local.requestId || '';
          setDirty(true);
          setAutosaveStatus('failed');
        } else {
          pendingRequestIdRef.current = '';
          setDirty(false);
          setAutosaveStatus('saved');
        }
      } else if (local?.payload) {
        persistedDraftRef.current = Boolean(local.serverRevision);
        serverRevisionRef.current = local.serverRevision || 0;
        pendingRequestIdRef.current = local.requestId || '';
        applyPayload(local.payload);
        setDirty(true);
        setAutosaveStatus('failed');
      } else if (id) {
        setError('Survey draft not found');
      } else {
        const template = surveyTemplates.find((item) => item.id === templateId);
        if (template) {
          const templateQuestionIds = new Set();
          applyPayload({
            title: template.name,
            description: template.description,
            questions: template.questions.map((question) => {
              const questionId = createQuestionId(templateQuestionIds);
              templateQuestionIds.add(questionId);
              return {
                ...blankQuestion(),
                ...question,
                _id: questionId,
                options: question.options || [],
                scaleMin: question.scaleMin ?? 1,
                scaleMax: question.scaleMax ?? 5
              };
            })
          });
          notify('success', 'Template loaded and applied successfully.');
        } else {
          if (templateId) notify('error', 'Failed to load templates. Please choose a valid template.');
          applyPayload({ title: '', description: '', questions: [blankQuestion()] });
        }
        setDirty(false);
        setAutosaveStatus('idle');
      }

      readyRef.current = true;
      setLoading(false);
    }

    loadDraft().catch((loadError) => {
      if (!active) return;
      setError(loadError.response?.data?.message || 'Unable to load survey draft');
      setLoading(false);
    });
    return () => { active = false; };
  }, [id, templateId, notify]);

  function updateQuestion(questionId, changes) {
    questionEditsRef.current = true;
    setDirty(true);
    setQuestions((items) =>
      items.map((item) => (item._id === questionId ? { ...item, ...changes } : item))
    );
  }

  function removeQuestion(questionId) {
    notify('success', 'Question deleted successfully.');
    setDirty(true);
    setQuestions((items) => items
      .filter((item) => item._id !== questionId)
      .map((item) => {
        const rules = item.conditionGroup?.rules.filter(
          (rule) => rule.questionId !== questionId
        );
        return {
          ...item,
          condition: item.condition?.questionId === questionId
            ? undefined
            : item.condition,
          conditionGroup: item.conditionGroup
            ? rules.length
              ? { ...item.conditionGroup, rules }
              : undefined
            : undefined
        };
      }));
  }

  function duplicateQuestion(question) {
    notify('success', 'Question duplicated successfully.');
    setDirty(true);
    setQuestions((items) => {
      const index = items.findIndex((item) => item._id === question._id);
      const duplicate = {
        ...question,
        _id: createQuestionId(new Set(items.map((item) => String(item._id)))),
        options: [...question.options],
        matrixRows: [...question.matrixRows],
        matrixColumns: [...question.matrixColumns],
        ...(question.condition ? { condition: { ...question.condition } } : {}),
        ...(question.conditionGroup
          ? {
              conditionGroup: {
                ...question.conditionGroup,
                rules: question.conditionGroup.rules.map((rule) => ({ ...rule }))
              }
            }
          : {})
      };
      return [...items.slice(0, index + 1), duplicate, ...items.slice(index + 1)];
    });
  }

  function handleDragEnd(event) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    notify('success', 'Questions reordered successfully.');
    setDirty(true);
    setQuestions((items) => {
      const oldIndex = items.findIndex((question) => question._id === active.id);
      const newIndex = items.findIndex((question) => question._id === over.id);
      return arrayMove(items, oldIndex, newIndex);
    });
  }

  function addGeneratedQuestions(generatedQuestions) {
    setDirty(true);
    setQuestions((items) => appendGeneratedQuestions(items, generatedQuestions, createQuestionId));
    notify('success', 'Questions generated and added successfully.');
  }

  function populateSurveyDetailsFromAi(nextTitle, nextDescription) {
    if (!title.trim() || title === aiPopulatedTitleRef.current) {
      setTitle(nextTitle);
      aiPopulatedTitleRef.current = nextTitle;
    }
    if (!description.trim() || description === aiPopulatedDescriptionRef.current) {
      setDescription(nextDescription);
      aiPopulatedDescriptionRef.current = nextDescription;
    }
    setDirty(true);
  }

  async function save(status) {
    setError('');
    if (issues.length) {
      notify('warning', surveyValidationToastMessage(issues[0]));
      return;
    }

    setSaving(true);
    try {
      const autosaveResult = await autosaverRef.current?.flush();
      if (autosaveResult && !autosaveResult.saved) {
        throw autosaveResult.error || new Error('Autosave failed. Retry before manually saving.');
      }
      const payload = { title, description, questions, status };
      const savedId = id || (persistedDraftRef.current ? draftIdRef.current : '');
      if (savedId) await api.put(`/surveys/${savedId}`, payload);
      else await api.post('/surveys', payload);
      try {
        localStorage.removeItem(localDraftKey(draftIdRef.current));
      } catch {
        setRecoveryWarning('The saved browser recovery copy could not be removed.');
      }
      if (!id) {
        try {
          sessionStorage.removeItem(sessionDraftKey);
        } catch {
          setRecoveryWarning('The saved browser recovery pointer could not be removed.');
        }
        try {
          localStorage.removeItem(sessionDraftKey);
        } catch {
          setRecoveryWarning('The saved browser recovery pointer could not be removed.');
        }
      }
      setDirty(false);
      if (status === 'published') {
        notify('success', id ? 'Survey published successfully.' : 'Survey created and published successfully.');
      } else if (!id) {
        notify('success', 'Survey created successfully. Draft saved.');
      } else if (questionEditsRef.current) {
        notify('success', 'Question updated successfully.');
      } else {
        notify('success', 'Survey updated successfully.');
      }
      questionEditsRef.current = false;
      navigate('/admin/surveys');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to save survey');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Loading />;

  return (
    <div className="mx-auto max-w-4xl pb-12">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="group mb-3 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900"
          >
            <ArrowLeft size={16} className="transition-transform group-hover:-translate-x-0.5" />
            <span>Back</span>
          </button>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {id ? 'Edit survey' : 'Create survey'}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Build your survey, add branching, and preview the respondent experience.
          </p>
          {!id && (
            <button
              type="button"
              onClick={() => navigate('/admin/templates')}
              className="mt-3 text-sm font-semibold text-brand-600 transition-colors hover:text-brand-700"
            >
              Browse survey templates
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 shadow-sm">
            <HelpCircle size={15} className="text-brand-600" />
            <span><strong className="text-slate-900">{questions.length}</strong> questions</span>
          </div>
          <div
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium ${
              autosaveStatus === 'failed'
                ? 'border-red-200 bg-red-50 text-red-700'
                : autosaveStatus === 'saved'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-600'
            }`}
            role="status"
            aria-live="polite"
          >
            {autosaveStatus === 'saving'
              ? <Loader2 size={14} className="animate-spin" />
              : autosaveStatus === 'saved'
                ? <Check size={14} />
                : autosaveStatus === 'failed'
                  ? <AlertCircle size={14} />
                  : <Save size={14} />}
            <span>
              {autosaveStatus === 'saving'
                ? 'Saving'
                : autosaveStatus === 'saved'
                  ? 'Saved'
                  : autosaveStatus === 'failed'
                    ? 'Failed'
                    : 'Autosave ready'}
            </span>
            {autosaveStatus === 'failed' && (
              <button
                type="button"
                onClick={() => void autosaverRef.current?.flush()}
                className="font-semibold underline underline-offset-2"
              >
                Retry
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPreviewOpen(true)}
            className="btn-secondary inline-flex items-center gap-2"
          >
            <Eye size={16} />
            Preview
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />
          <span className="flex-1">{error}</span>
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
      {(autosaveError || recoveryWarning) && (
        <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
          {autosaveError || recoveryWarning}
        </div>
      )}

      <section className="card overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div className="flex items-center gap-2.5 border-b border-slate-100 bg-slate-50/70 px-6 py-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
            <HelpCircle size={16} />
          </div>
          <h2 className="text-sm font-semibold text-slate-900">Survey details</h2>
        </div>
        <div className="space-y-5 p-6">
          <div>
            <label htmlFor="survey-title" className="mb-1.5 block text-sm font-medium text-slate-700">
              Survey title
            </label>
            <input
              id="survey-title"
              className="input"
              maxLength={120}
              value={title}
              onChange={(event) => {
                setDirty(true);
                setTitle(event.target.value);
              }}
              placeholder="e.g. Customer experience survey"
            />
          </div>
          <div>
            <label htmlFor="survey-description" className="mb-1.5 block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              id="survey-description"
              className="input min-h-24 resize-y"
              maxLength={2000}
              value={description}
              onChange={(event) => {
                setDirty(true);
                setDescription(event.target.value);
              }}
              placeholder="Tell respondents what this survey is for"
            />
          </div>
        </div>
      </section>

      <div className="mb-3 mt-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Questions</h2>
          <p className="mt-1 text-xs text-slate-500">
            Drag or focus a handle and use arrow keys to reorder.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs text-slate-500">Required fields are marked in the respondent view</span>
          <button
            type="button"
            onClick={() => setGenerateQuestionsOpen(true)}
            disabled={questions.length >= 100 && !(questions.length === 1 && !questions[0].questionText.trim())}
            className="inline-flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3.5 py-2 text-sm font-semibold text-violet-700 shadow-sm transition hover:border-violet-300 hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            ✨ Generate with AI
          </button>
        </div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext
          items={questions.map((question) => question._id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-4">
            {questions.map((question, index) => (
              <SortableQuestion
                key={question._id}
                question={question}
                index={index}
                questions={questions}
                onUpdate={(changes) => updateQuestion(question._id, changes)}
                onDuplicate={duplicateQuestion}
                onRemove={removeQuestion}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <button
        type="button"
        onClick={() => {
          setDirty(true);
          setQuestions((items) => [
            ...items,
            blankQuestion(new Set(items.map((item) => String(item._id))))
          ]);
          notify('success', 'Question added successfully.');
        }}
        disabled={questions.length >= 100}
        className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 bg-white/70 py-4 text-sm font-semibold text-slate-600 transition-all hover:border-brand-600/40 hover:bg-brand-50/40 hover:text-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Plus size={18} />
        <span>Add question</span>
      </button>

      <div className="mt-8 flex flex-col-reverse gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:flex-row sm:justify-end">
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => save('draft')}
            disabled={saving}
            className="btn-secondary inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <Save size={16} />
            Save draft
          </button>
          <button
            type="button"
            onClick={() => save('published')}
            disabled={saving}
            className="btn-primary inline-flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {saving ? 'Saving...' : 'Publish survey'}
          </button>
        </div>
      </div>

      {previewOpen && (
        <PreviewModal
          title={title}
          description={description}
          questions={questions}
          onClose={() => setPreviewOpen(false)}
        />
      )}
      {generateQuestionsOpen && (
        <GenerateQuestionsModal
          existingQuestions={questions.map((question) => question.questionText.trim()).filter(Boolean)}
          existingQuestionIds={questions.map((question) => question._id)}
          availableSlots={100 - getQuestionsToPreserve(questions).length}
          questionNumberOffset={getQuestionsToPreserve(questions).length}
          onClose={() => setGenerateQuestionsOpen(false)}
          onGenerationStart={populateSurveyDetailsFromAi}
          onGenerate={addGeneratedQuestions}
        />
      )}
    </div>
  );
}
