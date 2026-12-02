import { SURVEY_UPLOAD_MAX_BYTES, SURVEY_UPLOAD_TYPES } from './surveyFiles.js';

export function hasAnswer(answer) {
  if (typeof answer === 'string') return answer.trim().length > 0;
  if (Array.isArray(answer)) return answer.length > 0;
  if (answer && typeof answer === 'object') return Object.keys(answer).length > 0;
  return typeof answer === 'number' && Number.isFinite(answer);
}

export function validateQuestionAnswer(question, answer) {
  const answered = hasAnswer(answer);
  if (!answered) return question.required ? 'This question is required.' : '';

  if (question.type === 'short-text' || question.type === 'long-text') {
    if (typeof answer !== 'string') return 'Enter a text answer.';
    if (answer.trim().length > 5000) return 'Answer must be 5000 characters or fewer.';
    return '';
  }

  if (['single-choice', 'dropdown', 'yes-no'].includes(question.type)) {
    const options = question.type === 'yes-no' ? ['Yes', 'No'] : question.options || [];
    return typeof answer === 'string' && options.includes(answer)
      ? ''
      : 'Select one of the available options.';
  }

  if (question.type === 'multiple-choice') {
    if (!Array.isArray(answer) || answer.some((value) => typeof value !== 'string')) {
      return 'Select one or more available options.';
    }
    if (new Set(answer).size !== answer.length ||
      answer.some((value) => !(question.options || []).includes(value))) {
      return 'Choose only the available options.';
    }
    return '';
  }

  if (['rating', 'star-rating', 'emoji-rating', 'linear-scale', 'slider', 'nps'].includes(question.type)) {
    const minimum = ['rating', 'star-rating', 'emoji-rating'].includes(question.type)
      ? 1
      : question.type === 'nps' ? 0 : question.scaleMin;
    const maximum = ['rating', 'star-rating', 'emoji-rating'].includes(question.type)
      ? 5
      : question.type === 'nps' ? 10 : question.scaleMax;
    return Number.isInteger(answer) && answer >= minimum && answer <= maximum
      ? ''
      : `Choose a whole number from ${minimum} to ${maximum}.`;
  }

  if (question.type === 'ranking') {
    return Array.isArray(answer) && answer.length === (question.options || []).length &&
      new Set(answer).size === answer.length &&
      answer.every((value) => question.options.includes(value))
      ? ''
      : 'Rank every available option.';
  }

  if (question.type === 'matrix') {
    if (!answer || typeof answer !== 'object' || Array.isArray(answer)) {
      return 'Select an answer for each row.';
    }
    if (Object.keys(answer).some((row) => !question.matrixRows.includes(row)) ||
      Object.entries(answer).some(([row, value]) =>
        !question.matrixRows.includes(row) || !question.matrixColumns.includes(value)
      )) {
      return 'Choose only the available matrix options.';
    }
    return question.required && question.matrixRows.some((row) => !answer[row])
      ? 'Select an answer for every row.'
      : '';
  }

  if (question.type === 'file-upload') {
    if (!answer || typeof answer !== 'object' || !answer.name || !answer.data) {
      return 'Choose a file to upload.';
    }
    if (!SURVEY_UPLOAD_TYPES.includes(answer.type) ||
      !Number.isInteger(answer.size) || answer.size <= 0 ||
      answer.size > SURVEY_UPLOAD_MAX_BYTES ||
      typeof answer.data !== 'string' ||
      !answer.data.startsWith(`data:${answer.type};base64,`)) {
      return 'Choose a valid PNG, JPEG, or PDF file smaller than 2 MB.';
    }
    return '';
  }

  if (question.type === 'date' || question.type === 'date-picker') {
    if (typeof answer !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(answer)) {
      return 'Enter a valid date.';
    }
    const date = new Date(`${answer}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === answer
      ? ''
      : 'Enter a valid date.';
  }

  return 'This question type is not supported.';
}

export function isQuestionVisible(question, answers) {
  const conditionGroup = question.conditionGroup;
  if (conditionGroup?.rules?.length) {
    const matches = conditionGroup.rules.map((rule) => matchesCondition(rule, answers));
    return conditionGroup.logic === 'or'
      ? matches.some(Boolean)
      : matches.every(Boolean);
  }
  return question.condition ? matchesCondition(question.condition, answers) : true;
}

function matchesCondition(condition, answers) {
  const sourceAnswer = answers instanceof Map
    ? answers.get(String(condition.questionId))
    : answers[String(condition.questionId)];
  const answered = hasAnswer(sourceAnswer);
  if (condition.operator === 'answered') return answered;
  if (condition.operator === 'unanswered') return !answered;
  if (!answered) return false;

  const includes = Array.isArray(sourceAnswer)
    ? sourceAnswer.includes(condition.value)
    : String(sourceAnswer).includes(condition.value);
  if (condition.operator === 'contains') return includes;
  if (condition.operator === 'not-contains') return !includes;

  const equals = Array.isArray(sourceAnswer)
    ? sourceAnswer.includes(condition.value)
    : String(sourceAnswer) === condition.value;
  return condition.operator === 'equals' ? equals : !equals;
}

export function getVisibleQuestions(questions, answers) {
  const visible = [];
  const acceptedAnswers = {};

  for (const question of questions) {
    if (!isQuestionVisible(question, acceptedAnswers)) continue;
    visible.push(question);
    if (hasAnswer(answers[question._id])) {
      acceptedAnswers[question._id] = answers[question._id];
    }
  }

  return visible;
}

export function updateVisibleAnswers(questions, answers, questionId, answer) {
  const nextAnswers = { ...answers, [questionId]: answer };
  const visibleIds = new Set(
    getVisibleQuestions(questions, nextAnswers).map((question) => question._id)
  );

  return Object.fromEntries(
    Object.entries(nextAnswers).filter(([id]) => visibleIds.has(id))
  );
}
