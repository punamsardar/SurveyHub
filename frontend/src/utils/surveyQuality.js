const choiceTypes = new Set([
  'single-choice',
  'multiple-choice',
  'dropdown',
  'yes-no'
]);
const optionTypes = new Set([...choiceTypes, 'ranking']);
const branchableTypes = new Set([
  ...choiceTypes,
  'nps',
  'star-rating',
  'emoji-rating',
  'slider',
  'rating',
  'linear-scale',
  'short-text',
  'long-text',
  'date',
  'date-picker'
]);

function conditionsFor(question) {
  return (Array.isArray(question.conditionGroup?.rules) && question.conditionGroup.rules) ||
    (question.condition ? [question.condition] : []);
}

function normalizedText(value) {
  return value.trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function estimateClarity(questionText) {
  const text = normalizedText(questionText);
  const words = text.split(/\s+/).filter(Boolean);
  const vagueTerms = /\b(good|bad|better|worse|stuff|things|it|often)\b/u;
  const leadingPhrases = /\b(don't you agree|wouldn't you|obviously|everyone knows)\b/u;
  if (words.length < 4 || vagueTerms.test(text)) {
    return 'Consider adding context and replacing broad terms with specific, measurable wording.';
  }
  if (leadingPhrases.test(text)) {
    return 'Use neutral wording so the question does not suggest a preferred answer.';
  }
  return null;
}

export function assessSurveyQuality({ title = '', description = '', questions = [] }) {
  const errors = [];
  const warnings = [];
  const suggestions = [];
  let deductions = 0;
  const addError = (message, points) => {
    errors.push(message);
    deductions += points;
  };
  const addWarning = (message, points) => {
    warnings.push(message);
    deductions += points;
  };

  if (!title.trim()) addError('Add a survey title.', 30);
  if (!questions.length) addError('Add at least one question.', 35);
  if (title.trim() && !description.trim()) {
    addWarning('Add a short description so respondents understand the survey context.', 8);
  }

  const seenQuestionText = new Set();
  questions.forEach((question, index) => {
    const number = index + 1;
    if (!question.questionText?.trim()) {
      addError(`Question ${number} is missing question text.`, 15);
      return;
    }

    const normalized = normalizedText(question.questionText);
    if (seenQuestionText.has(normalized)) {
      addWarning(`Question ${number} duplicates another question.`, 10);
    }
    seenQuestionText.add(normalized);

    if (optionTypes.has(question.type)) {
      const options = question.type === 'yes-no'
        ? ['Yes', 'No']
        : (question.options || []).map((option) => option.trim()).filter(Boolean);
      if (options.length < 2) {
        addError(`Question ${number} needs at least two answer options.`, 15);
      }
    }
    if (question.type === 'linear-scale' || question.type === 'slider') {
      const minimum = Number(question.scaleMin ?? 1);
      const maximum = Number(question.scaleMax ?? 5);
      if (!Number.isInteger(minimum) || !Number.isInteger(maximum) ||
        minimum < -10 || maximum > 100 || minimum >= maximum || maximum - minimum > 100) {
        addError(`Question ${number} has an invalid linear scale range.`, 15);
      }
      if (question.type === 'matrix' &&
        (!question.matrixRows?.length || question.matrixRows.length > 20 ||
          !question.matrixColumns || question.matrixColumns.length < 2 ||
          question.matrixColumns.length > 10 ||
          [...(question.matrixRows || []), ...(question.matrixColumns || [])].some((value) => !value?.trim()))) {
        addError(`Question ${number} has an incomplete matrix configuration.`, 15);
      }
    }

    const clarity = estimateClarity(question.questionText);
    if (clarity) {
      addWarning(`Question ${number} may be unclear. ${clarity}`, 5);
    }

    const conditions = conditionsFor(question);
    if (question.conditionGroup &&
      (!['and', 'or'].includes(question.conditionGroup.logic) ||
        !Array.isArray(question.conditionGroup.rules) ||
        conditions.length === 0 || conditions.length > 10)) {
      addError(`Question ${number} has an invalid condition group.`, 20);
    }
    if (conditions.length) {
      for (const condition of conditions) {
        const sourceIndex = questions.findIndex(
          (candidate) => candidate._id === condition.questionId
        );
        if (sourceIndex < 0 || sourceIndex >= index) {
          addError(`Question ${number} must branch from an earlier question.`, 20);
          continue;
        }

        const source = questions[sourceIndex];
        if (!branchableTypes.has(source.type)) {
          addError(`Question ${number} branches from an unsupported question type.`, 20);
          continue;
        }
        if (['answered', 'unanswered'].includes(condition.operator)) continue;
        if (!['equals', 'not-equals', 'contains', 'not-contains'].includes(condition.operator) ||
          typeof condition.value !== 'string' || !condition.value.trim()) {
          addError(`Question ${number} has an incomplete branching condition.`, 20);
          continue;
        }
        if (['contains', 'not-contains'].includes(condition.operator) &&
          source.type !== 'multiple-choice' &&
          !['short-text', 'long-text', 'date', 'date-picker'].includes(source.type)) {
          addError(`Question ${number} uses an unsupported contains condition.`, 20);
          continue;
        }
        if (choiceTypes.has(source.type)) {
          const options = source.type === 'yes-no'
            ? ['Yes', 'No']
            : (source.options || []);
          if (!options.includes(condition.value)) {
            addError(`Question ${number} uses a condition value not present in its source options.`, 20);
          }
        } else if ([
          'rating',
          'linear-scale',
          'nps',
          'star-rating',
          'emoji-rating',
          'slider'
        ].includes(source.type)) {
          const fixedRating = ['rating', 'star-rating', 'emoji-rating'].includes(source.type);
          const minimum = fixedRating ? 1 : source.type === 'nps' ? 0 : Number(source.scaleMin ?? 1);
          const maximum = fixedRating ? 5 : source.type === 'nps' ? 10 : Number(source.scaleMax ?? 5);
          const value = Number(condition.value);
          if (!Number.isInteger(value) || value < minimum || value > maximum) {
            addError(`Question ${number} uses a condition value outside its source scale.`, 20);
          }
        }
      }
    }
  });

  if (questions.length > 20) {
    addWarning('Long surveys may benefit from being split into shorter sections.', 5);
  }
  if (!questions.some((question) => question.required)) {
    suggestions.push('Consider marking essential questions as required.');
  }
  if (!questions.some((question) => question.type === 'long-text')) {
    suggestions.push('An optional open-ended question can capture feedback not covered by fixed choices.');
  }

  return {
    score: Math.max(0, 100 - deductions),
    errors,
    warnings,
    suggestions,
    scoring: 'Starts at 100; deductions: missing title -30, no questions -35, missing question text -15 each, missing choice options -15, invalid branching -20, invalid linear scale -15, missing description -8, unclear wording -5, duplicate questions -10, and surveys over 20 questions -5. Deductions accumulate; minimum score is 0.'
  };
}
