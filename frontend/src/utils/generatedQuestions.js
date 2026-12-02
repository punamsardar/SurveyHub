const questionTypes = new Set(['short-text', 'single-choice']);
const generatedQuestionTypes = new Map([
  ['short_text', 'short-text'],
  ['single_choice', 'single-choice']
]);

export function validateGeneratedQuestions(questions, {
  count,
  type,
  existingQuestions = [],
  requireMixed = true
}) {
  if (!Array.isArray(questions) || questions.length !== count || count < 1) {
    throw new Error('The AI returned an unexpected number of questions. Please try again.');
  }
  if (!['short-text', 'single-choice', 'mixed'].includes(type)) {
    throw new Error('Choose a supported AI question type.');
  }

  const seen = new Set(existingQuestions.map((question) => question.trim().toLocaleLowerCase()));
  const normalizedQuestions = questions.map((question) => {
    const questionType = generatedQuestionTypes.get(question?.questionType) ||
      (questionTypes.has(question?.type) ? question.type : '');
    if (!question || typeof question !== 'object' ||
      typeof question.questionText !== 'string' ||
      question.required !== true ||
      !Array.isArray(question.options)) {
      throw new Error('The AI returned questions in an unsupported format. Please try again.');
    }

    const questionText = question.questionText.trim();
    const normalizedText = questionText.toLocaleLowerCase();
    if (!questionText || questionText.length > 500 || seen.has(normalizedText)) {
      throw new Error('The AI returned an empty, duplicate, or invalid question. Please try again.');
    }
    if (!questionType || (type !== 'mixed' && questionType !== type)) {
      throw new Error('The AI returned a question outside the selected question type. Please try again.');
    }
    seen.add(normalizedText);

    if (question.options.some((option) => typeof option !== 'string')) {
      throw new Error('The AI returned invalid answer options. Please try again.');
    }
    const options = question.options.map((option) => option.trim());
    if (questionType === 'short-text' && options.length !== 0) {
      throw new Error('Short Text questions must not contain answer options.');
    }
    if (questionType === 'single-choice' &&
      (options.length < 3 || options.length > 5 ||
        options.some((option) => !option || option.length > 200) ||
        new Set(options.map((option) => option.toLocaleLowerCase())).size !== options.length)) {
      throw new Error('Single Choice questions need 3–5 distinct answer options.');
    }

    return {
      ...(typeof question._id === 'string' ? { _id: question._id } : {}),
      questionText,
      type: questionType,
      required: true,
      options
    };
  });
  if (type === 'mixed' && requireMixed &&
    new Set(normalizedQuestions.map((question) => question.type)).size !== 2) {
    throw new Error('Mixed mode must include both supported question types.');
  }
  return normalizedQuestions;
}

export function assignUniqueQuestionIds(questions, existingIds, createId) {
  const usedIds = new Set(existingIds.map(String));
  return questions.map((question) => {
    let id = question._id == null ? '' : String(question._id);
    if (!id || usedIds.has(id)) {
      do {
        id = String(createId());
      } while (!id || usedIds.has(id));
    }
    usedIds.add(id);
    return { ...question, _id: id };
  });
}

export function getQuestionsToPreserve(existingQuestions) {
  return existingQuestions.filter((question) => {
    if ((question.questionText || '').trim()) return true;
    if (question.type !== 'short-text' || question.required) return true;
    if ((question.options || []).some((option) => (option || '').trim())) return true;
    if ((question.matrixRows || []).length || (question.matrixColumns || []).length) return true;
    return Boolean(question.condition || question.conditionGroup);
  });
}

export function appendGeneratedQuestions(existingQuestions, generatedQuestions, createId) {
  const currentQuestions = getQuestionsToPreserve(existingQuestions);
  const additions = assignUniqueQuestionIds(
    generatedQuestions,
    currentQuestions.map((question) => question._id),
    createId
  ).map((question) => ({
    _id: question._id,
    questionText: question.questionText,
    type: question.type,
    options: [...question.options],
    required: question.required
  }));
  return [...currentQuestions, ...additions];
}
