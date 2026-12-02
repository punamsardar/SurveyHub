import mongoose from 'mongoose';

const questionTypes = new Set(['short-text', 'single-choice']);
const legacyQuestionTypes = new Set([
  'long-text',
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
const choiceTypes = new Set(['single-choice', 'multiple-choice', 'dropdown', 'yes-no']);
const scaleTypes = new Set(['rating', 'linear-scale', 'nps', 'star-rating', 'emoji-rating', 'slider']);
const textTypes = new Set(['short-text', 'long-text', 'date', 'date-picker']);
const fileMimeTypes = new Set(['image/jpeg', 'image/png', 'application/pdf']);
const maxFileSize = 2 * 1024 * 1024;
const maxResponseFileSize = 6 * 1024 * 1024;
const conditionOperators = new Set([
  'equals',
  'not-equals',
  'contains',
  'not-contains',
  'answered',
  'unanswered'
]);

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function isQuestionTypeAllowed(question, index, existingQuestions) {
  if (questionTypes.has(question?.type)) return true;
  if (!legacyQuestionTypes.has(question?.type)) return false;

  const questionId = question._id == null
    ? String(existingQuestions[index]?._id || '')
    : String(question._id);
  const existingQuestion = existingQuestions.find(
    (existing) => String(existing._id) === questionId
  );
  return Boolean(existingQuestion && existingQuestion.type === question.type);
}

function hasAnswer(answer) {
  if (typeof answer === 'string') return answer.trim().length > 0;
  if (Array.isArray(answer)) return answer.length > 0;
  if (answer && typeof answer === 'object') return Object.keys(answer).length > 0;
  return typeof answer === 'number' && Number.isFinite(answer);
}

function validDateAnswer(answer) {
  if (typeof answer !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(answer)) return false;
  const date = new Date(`${answer}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === answer;
}

function validFileSignature(type, bytes) {
  if (type === 'application/pdf') return bytes.subarray(0, 5).toString() === '%PDF-';
  if (type === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 255 &&
    bytes[1] === 216 && bytes[2] === 255;
  return false;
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
  const sourceAnswer = answers.get(String(condition.questionId));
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

export function validateSurvey(payload, existingQuestions = []) {
  if (!payload || typeof payload !== 'object') throw badRequest('Survey data is required');

  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  if (!title) throw badRequest('Survey title is required');
  if (title.length > 120) throw badRequest('Survey title must be 120 characters or fewer');
  if (!Array.isArray(payload.questions) || payload.questions.length === 0) {
    throw badRequest('At least one question is required');
  }
  if (payload.questions.length > 100) throw badRequest('A survey can have at most 100 questions');
  if (payload.description != null && typeof payload.description !== 'string') {
    throw badRequest('Survey description must be text');
  }
  const description = payload.description?.trim() || '';
  if (description.length > 2000) throw badRequest('Survey description must be 2000 characters or fewer');

  const seenIds = new Set();
  const questions = payload.questions.map((question, index) => {
    if (!question || typeof question !== 'object') throw badRequest('Invalid question');
    const questionText = typeof question.questionText === 'string' ? question.questionText.trim() : '';
    if (!questionText) throw badRequest('Question text is required');
    if (questionText.length > 500) throw badRequest('Question text must be 500 characters or fewer');
    if (!isQuestionTypeAllowed(question, index, existingQuestions)) {
      throw badRequest('Invalid question type. Use Short Text or Single Choice');
    }
    if (question.required != null && typeof question.required !== 'boolean') {
      throw badRequest('Question required setting must be true or false');
    }
    let id;
    if (question._id != null) {
      id = String(question._id);
      if (!mongoose.Types.ObjectId.isValid(id)) throw badRequest('Invalid question ID');
    } else if (existingQuestions[index]?._id) {
      id = String(existingQuestions[index]._id);
    }
    if (id) {
      if (seenIds.has(id)) throw badRequest('Question IDs must be unique');
      seenIds.add(id);
    }

    let options = [];
    if (question.type === 'yes-no') {
      options = ['Yes', 'No'];
    } else if (choiceTypes.has(question.type) || question.type === 'ranking') {
      if (!Array.isArray(question.options)) throw badRequest('Answer options are required');
      options = question.options.map((option) => {
        if (typeof option !== 'string') throw badRequest('Answer options must be text');
        return option.trim();
      }).filter(Boolean);
      if (options.length < 2) {
        throw badRequest('Choice questions need at least two non-empty options');
      }
      if (options.length > 25) throw badRequest('A question can have at most 25 options');
      if (new Set(options.map((option) => option.toLocaleLowerCase())).size !== options.length) {
        throw badRequest('Answer options must be unique');
      }
      if (options.some((option) => option.length > 200)) {
        throw badRequest('Answer options must be 200 characters or fewer');
      }
    }
    let scaleMin = 1;
    let scaleMax = 5;
    if (question.type === 'linear-scale' || question.type === 'slider') {
      scaleMin = question.scaleMin ?? 1;
      scaleMax = question.scaleMax ?? 5;
      if (!Number.isInteger(scaleMin) || !Number.isInteger(scaleMax) ||
          scaleMin < -10 || scaleMax > 100 || scaleMin >= scaleMax ||
          scaleMax - scaleMin > 100) {
        throw badRequest('Linear scale must use whole numbers from -10 to 100, with a larger maximum');
      }
    }
    const scaleMinLabel = question.type === 'linear-scale'
      ? question.scaleMinLabel ?? ''
      : '';
    const scaleMaxLabel = question.type === 'linear-scale'
      ? question.scaleMaxLabel ?? ''
      : '';
    if (typeof scaleMinLabel !== 'string' || scaleMinLabel.length > 100 ||
        typeof scaleMaxLabel !== 'string' || scaleMaxLabel.length > 100) {
      throw badRequest('Linear scale labels must be text of 100 characters or fewer');
    }
    const matrixRows = question.matrixRows ?? [];
    const matrixColumns = question.matrixColumns ?? [];
    if (question.type === 'matrix' &&
      (!Array.isArray(matrixRows) || !Array.isArray(matrixColumns) ||
        matrixRows.length < 1 || matrixRows.length > 20 ||
        matrixColumns.length < 2 || matrixColumns.length > 10 ||
        [...matrixRows, ...matrixColumns].some((value) =>
          typeof value !== 'string' || !value.trim() || value.trim().length > 150
        ) ||
        new Set(matrixRows.map((value) => value.trim().toLocaleLowerCase())).size !== matrixRows.length ||
        new Set(matrixColumns.map((value) => value.trim().toLocaleLowerCase())).size !== matrixColumns.length)) {
      throw badRequest('Matrix questions need 1–20 unique rows and 2–10 unique columns');
    }

    const normalized = {
      ...(id ? { _id: id } : {}),
      questionText,
      type: question.type,
      options,
      ...(question.type === 'linear-scale' || question.type === 'slider'
        ? { scaleMin, scaleMax }
        : {}),
      ...(question.type === 'linear-scale'
        ? { scaleMinLabel: scaleMinLabel.trim(), scaleMaxLabel: scaleMaxLabel.trim() }
        : {}),
      ...(question.type === 'matrix'
        ? {
            matrixRows: matrixRows.map((value) => value.trim()),
            matrixColumns: matrixColumns.map((value) => value.trim())
          }
        : {}),
      required: question.required ?? false
    };

    if (question.conditionGroup != null) {
      const conditionGroup = question.conditionGroup;
      if (!conditionGroup || typeof conditionGroup !== 'object') {
        throw badRequest('Invalid question condition group');
      }
      if (!['and', 'or'].includes(conditionGroup.logic)) {
        throw badRequest('Condition groups must use AND or OR logic');
      }
      if (!Array.isArray(conditionGroup.rules) ||
        conditionGroup.rules.length === 0 || conditionGroup.rules.length > 10) {
        throw badRequest('Condition groups must contain between 1 and 10 rules');
      }
      normalized.conditionGroup = {
        logic: conditionGroup.logic,
        rules: conditionGroup.rules.map((rule) => {
          if (!rule || typeof rule !== 'object') throw badRequest('Invalid condition rule');
          const questionId = String(rule.questionId || '');
          if (!mongoose.Types.ObjectId.isValid(questionId)) {
            throw badRequest('A condition must reference a valid question');
          }
          if (!conditionOperators.has(rule.operator)) {
            throw badRequest('Invalid condition operator');
          }
          const value = rule.value == null ? '' : rule.value;
          if (typeof value !== 'string' || value.length > 500) {
            throw badRequest('Condition values must be text of 500 characters or fewer');
          }
          if (!['answered', 'unanswered'].includes(rule.operator) && !value.trim()) {
            throw badRequest('A condition value is required');
          }
          return {
            questionId,
            operator: rule.operator,
            value: value.trim()
          };
        })
      };
    } else if (question.condition != null) {
      const condition = question.condition;
      if (!condition || typeof condition !== 'object') throw badRequest('Invalid question condition');
      const questionId = String(condition.questionId || '');
      if (!mongoose.Types.ObjectId.isValid(questionId)) {
        throw badRequest('A condition must reference a valid question');
      }
      if (!['equals', 'not-equals'].includes(condition.operator)) {
        throw badRequest('Invalid condition operator');
      }
      if (typeof condition.value !== 'string' || !condition.value.trim()) {
        throw badRequest('A condition value is required');
      }
      normalized.condition = {
        questionId,
        operator: condition.operator,
        value: condition.value.trim()
      };
    }

    return normalized;
  });

  const questionIndexes = new Map(questions.map((question, index) => [String(question._id || ''), index]));
  for (let index = 0; index < questions.length; index += 1) {
    const question = questions[index];
    const conditions = question.conditionGroup?.rules ||
      (question.condition ? [question.condition] : []);
    for (const condition of conditions) {
      const sourceIndex = questionIndexes.get(String(condition.questionId));
      if (sourceIndex === undefined || sourceIndex >= index) {
        throw badRequest('Conditions must reference an earlier question in this survey');
      }

      const source = questions[sourceIndex];
      if (['answered', 'unanswered'].includes(condition.operator)) continue;

      if (condition.operator === 'contains' || condition.operator === 'not-contains') {
        if (source.type === 'multiple-choice') {
          if (!source.options.includes(condition.value)) {
            throw badRequest('Condition value must match an option in its source question');
          }
        } else if (!textTypes.has(source.type)) {
          throw badRequest('Contains conditions require a multiple-choice or text question');
        }
        continue;
      }

      if (choiceTypes.has(source.type)) {
        if (!source.options.includes(condition.value)) {
          throw badRequest('Condition value must match an option in its source question');
        }
      } else if (scaleTypes.has(source.type)) {
        const minimum = ['rating', 'star-rating', 'emoji-rating'].includes(source.type)
          ? 1
          : source.type === 'nps' ? 0 : source.scaleMin;
        const maximum = ['rating', 'star-rating', 'emoji-rating'].includes(source.type)
          ? 5
          : source.type === 'nps' ? 10 : source.scaleMax;
        const value = Number(condition.value);
        if (!Number.isInteger(value) || value < minimum || value > maximum) {
          throw badRequest('Scale conditions must use a whole number within the source scale');
        }
      } else if (!textTypes.has(source.type)) {
        throw badRequest('Conditions can only use supported question types');
      }
    }
  }

  return { title, description, questions };
}

export function validateSurveyDraft(payload, existingQuestions = []) {
  if (!payload || typeof payload !== 'object') throw badRequest('Survey data is required');

  const title = payload.title == null ? '' : payload.title;
  const description = payload.description == null ? '' : payload.description;
  if (typeof title !== 'string' || title.trim().length > 120) {
    throw badRequest('Survey title must be text of 120 characters or fewer');
  }
  if (typeof description !== 'string' || description.trim().length > 2000) {
    throw badRequest('Survey description must be text of 2000 characters or fewer');
  }
  if (!Array.isArray(payload.questions) || payload.questions.length > 100) {
    throw badRequest('A survey can have at most 100 questions');
  }

  const seenIds = new Set();
  const questions = payload.questions.map((question, index) => {
    if (!question || typeof question !== 'object' ||
      !isQuestionTypeAllowed(question, index, existingQuestions)) {
      throw badRequest('Invalid question');
    }

    let questionId = question._id == null
      ? String(existingQuestions[index]?._id || new mongoose.Types.ObjectId())
      : String(question._id);
    if (!mongoose.Types.ObjectId.isValid(questionId)) throw badRequest('Invalid question ID');
    if (seenIds.has(questionId)) throw badRequest('Question IDs must be unique');
    seenIds.add(questionId);

    const questionText = question.questionText == null ? '' : question.questionText;
    if (typeof questionText !== 'string' || questionText.trim().length > 500) {
      throw badRequest('Question text must be text of 500 characters or fewer');
    }
    if (question.required != null && typeof question.required !== 'boolean') {
      throw badRequest('Question required setting must be true or false');
    }

    let options = [];
    if (question.type === 'yes-no') {
      options = ['Yes', 'No'];
    } else if (choiceTypes.has(question.type) || question.type === 'ranking') {
      if (question.options != null && !Array.isArray(question.options)) {
        throw badRequest('Answer options must be a list');
      }
      options = (question.options || []).map((option) => {
        if (typeof option !== 'string' || option.length > 200) {
          throw badRequest('Answer options must be text of 200 characters or fewer');
        }
        return option.trim();
      });
      if (options.length > 25) throw badRequest('A question can have at most 25 options');
    }

    const scaleMin = Number.isInteger(question.scaleMin) ? question.scaleMin : 1;
    const scaleMax = Number.isInteger(question.scaleMax) ? question.scaleMax : 5;
    if (scaleMin < -10 || scaleMin > 100 || scaleMax < -10 || scaleMax > 100) {
      throw badRequest('Scale values must be whole numbers from -10 to 100');
    }
    const scaleMinLabel = question.type === 'linear-scale'
      ? question.scaleMinLabel ?? ''
      : '';
    const scaleMaxLabel = question.type === 'linear-scale'
      ? question.scaleMaxLabel ?? ''
      : '';
    if (typeof scaleMinLabel !== 'string' || scaleMinLabel.length > 100 ||
        typeof scaleMaxLabel !== 'string' || scaleMaxLabel.length > 100) {
      throw badRequest('Linear scale labels must be text of 100 characters or fewer');
    }
    const matrixRows = question.matrixRows ?? [];
    const matrixColumns = question.matrixColumns ?? [];
    if (question.type === 'matrix' &&
      (!Array.isArray(matrixRows) || !Array.isArray(matrixColumns) ||
        matrixRows.length > 20 || matrixColumns.length > 10 ||
        [...matrixRows, ...matrixColumns].some((value) =>
          typeof value !== 'string' || value.length > 150
        ))) {
      throw badRequest('Matrix configuration is invalid');
    }

    const normalized = {
      _id: questionId,
      questionText: questionText.trim(),
      type: question.type,
      options,
      ...(question.type === 'linear-scale' || question.type === 'slider'
        ? { scaleMin, scaleMax }
        : {}),
      ...(question.type === 'linear-scale'
        ? { scaleMinLabel: scaleMinLabel.trim(), scaleMaxLabel: scaleMaxLabel.trim() }
        : {}),
      ...(question.type === 'matrix'
        ? {
            matrixRows: matrixRows.map((value) => value.trim()),
            matrixColumns: matrixColumns.map((value) => value.trim())
          }
        : {}),
      required: question.required ?? false
    };

    if (question.conditionGroup != null) {
      const conditionGroup = question.conditionGroup;
      if (!conditionGroup || !['and', 'or'].includes(conditionGroup.logic) ||
        !Array.isArray(conditionGroup.rules) || conditionGroup.rules.length > 10) {
        throw badRequest('Invalid question condition group');
      }
      normalized.conditionGroup = {
        logic: conditionGroup.logic,
        rules: conditionGroup.rules.map((rule) => {
          if (!rule || typeof rule !== 'object' ||
            !mongoose.Types.ObjectId.isValid(String(rule.questionId || '')) ||
            !conditionOperators.has(rule.operator)) {
            throw badRequest('Invalid condition rule');
          }
          const value = rule.value == null ? '' : rule.value;
          if (typeof value !== 'string' || value.length > 500) {
            throw badRequest('Condition values must be text of 500 characters or fewer');
          }
          return {
            questionId: String(rule.questionId),
            operator: rule.operator,
            value: value.trim()
          };
        })
      };
    } else if (question.condition != null) {
      const condition = question.condition;
      if (condition && mongoose.Types.ObjectId.isValid(String(condition.questionId || '')) &&
        ['equals', 'not-equals'].includes(condition.operator) &&
        typeof condition.value === 'string' && condition.value.trim()) {
        normalized.condition = {
          questionId: String(condition.questionId),
          operator: condition.operator,
          value: condition.value.trim()
        };
      }
    }
    return normalized;
  });

  return { title: title.trim(), description: description.trim(), questions };
}

export function validateResponseAnswers(survey, submitted) {
  if (!Array.isArray(submitted)) throw badRequest('Answers are required');

  const questionIds = new Set(survey.questions.map((question) => String(question._id)));
  const answerMap = new Map();
  for (const item of submitted) {
    if (!item || typeof item !== 'object' || typeof item.questionId !== 'string' || !Object.hasOwn(item, 'answer')) {
      throw badRequest('Each answer must include a question ID and answer');
    }
    if (!questionIds.has(item.questionId)) throw badRequest('An answer belongs to an unknown question');
    if (answerMap.has(item.questionId)) throw badRequest('Duplicate question answers are not allowed');
    answerMap.set(item.questionId, item.answer);
  }

  const acceptedAnswers = new Map();
  const answers = [];
  let uploadedBytes = 0;
  for (const question of survey.questions) {
    const questionId = String(question._id);
    const answer = answerMap.get(questionId);
    const submittedAnswer = answerMap.has(questionId);
    const visible = isQuestionVisible(question, acceptedAnswers);

    if (!visible) {
      if (submittedAnswer) throw badRequest('An answer was supplied for a question that is not visible');
      continue;
    }

    if (!hasAnswer(answer)) {
      if (question.required) throw badRequest(`Answer is required: ${question.questionText}`);
      continue;
    }

    let normalizedAnswer;
    if (question.type === 'short-text' || question.type === 'long-text') {
      if (typeof answer !== 'string') throw badRequest('Text answers must be strings');
      normalizedAnswer = answer.trim();
      if (normalizedAnswer.length > 5000) throw badRequest('Text answers must be 5000 characters or fewer');
      if (!normalizedAnswer) {
        if (question.required) throw badRequest(`Answer is required: ${question.questionText}`);
        continue;
      }
    } else if (
      question.type === 'single-choice' ||
      question.type === 'dropdown' ||
      question.type === 'yes-no'
    ) {
      if (typeof answer !== 'string' || !question.options.includes(answer)) {
        throw badRequest(`Invalid answer for ${question.questionText}`);
      }
      normalizedAnswer = answer;
    } else if (question.type === 'multiple-choice') {
      if (!Array.isArray(answer) || answer.some((item) => typeof item !== 'string')) {
        throw badRequest('Multiple-choice answers must be a list of options');
      }
      if (new Set(answer).size !== answer.length) throw badRequest('Multiple-choice answers cannot contain duplicates');
      if (answer.some((item) => !question.options.includes(item))) {
        throw badRequest(`Invalid answer for ${question.questionText}`);
      }
      if (answer.length === 0) {
        if (question.required) throw badRequest(`Answer is required: ${question.questionText}`);
        continue;
      }
      normalizedAnswer = answer;
    } else if (question.type === 'ranking') {
      if (!Array.isArray(answer) || answer.length !== question.options.length ||
        new Set(answer).size !== answer.length ||
        answer.some((item) => typeof item !== 'string' || !question.options.includes(item))) {
        throw badRequest(`Rank every available option for ${question.questionText}`);
      }
      normalizedAnswer = answer;
    } else if (question.type === 'matrix') {
      if (!answer || typeof answer !== 'object' || Array.isArray(answer)) {
        throw badRequest(`Invalid matrix answer for ${question.questionText}`);
      }
      const rowIds = new Set(question.matrixRows);
      if (Object.keys(answer).some((row) => !rowIds.has(row))) {
        throw badRequest(`Invalid matrix row for ${question.questionText}`);
      }
      const normalizedMatrix = {};
      for (const row of question.matrixRows) {
        const value = answer[row];
        if (value == null || value === '') {
          if (question.required) throw badRequest(`Complete every row for ${question.questionText}`);
          continue;
        }
        if (typeof value !== 'string' || !question.matrixColumns.includes(value)) {
          throw badRequest(`Invalid matrix selection for ${question.questionText}`);
        }
        normalizedMatrix[row] = value;
      }
      normalizedAnswer = normalizedMatrix;
    } else if (question.type === 'file-upload') {
      const match = typeof answer.data === 'string'
        ? answer.data.match(/^data:(image\/jpeg|image\/png|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/)
        : null;
      if (!match || !fileMimeTypes.has(answer.type) || match[1] !== answer.type ||
        typeof answer.name !== 'string' || !answer.name.trim() ||
        answer.name.length > 255 || /[\u0000-\u001f]/.test(answer.name)) {
        throw badRequest(`Upload a PNG, JPEG, or PDF file for ${question.questionText}`);
      }
      const fileBytes = Buffer.from(match[2], 'base64');
      if (fileBytes.length === 0 || fileBytes.length > maxFileSize ||
        answer.size !== fileBytes.length) {
        throw badRequest(`File for ${question.questionText} must be 2 MB or smaller`);
      }
      if (!validFileSignature(answer.type, fileBytes)) {
        throw badRequest(`File content does not match the selected type for ${question.questionText}`);
      }
      uploadedBytes += fileBytes.length;
      if (uploadedBytes > maxResponseFileSize) {
        throw badRequest('Uploaded files cannot exceed 6 MB in total for one response');
      }
      normalizedAnswer = {
        name: answer.name.trim(),
        type: answer.type,
        size: fileBytes.length,
        data: answer.data
      };
    } else if (['rating', 'star-rating', 'emoji-rating'].includes(question.type)) {
      if (!Number.isInteger(answer) || answer < 1 || answer > 5) {
        throw badRequest('Rating answers must be a whole number from 1 to 5');
      }
      normalizedAnswer = answer;
    } else if (question.type === 'nps') {
      if (!Number.isInteger(answer) || answer < 0 || answer > 10) {
        throw badRequest('NPS answers must be a whole number from 0 to 10');
      }
      normalizedAnswer = answer;
    } else if (question.type === 'linear-scale' || question.type === 'slider') {
      if (!Number.isInteger(answer) || answer < question.scaleMin || answer > question.scaleMax) {
        throw badRequest(`Answer for ${question.questionText} must be from ${question.scaleMin} to ${question.scaleMax}`);
      }
      normalizedAnswer = answer;
    } else if (question.type === 'date' || question.type === 'date-picker') {
      if (!validDateAnswer(answer)) throw badRequest(`Invalid date for ${question.questionText}`);
      normalizedAnswer = answer;
    } else {
      throw badRequest('Invalid question type');
    }

    acceptedAnswers.set(questionId, normalizedAnswer);
    answers.push({ questionId: question._id, answer: normalizedAnswer });
  }

  return answers;
}
