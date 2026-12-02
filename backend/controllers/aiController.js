const generationTypes = new Map([
  ['short-text', 'short-text'],
  ['short_text', 'short-text'],
  ['single-choice', 'single-choice'],
  ['single_choice', 'single-choice'],
  ['mixed', 'mixed']
]);
const generatedQuestionTypes = new Map([
  ['short_text', 'short-text'],
  ['single_choice', 'single-choice']
]);

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function providerError(message) {
  return Object.assign(new Error(message), { status: 502 });
}

function validateGenerationRequest(body) {
  if (!body || typeof body !== 'object') throw badRequest('Question generation details are required');

  const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
  if (!topic) throw badRequest('Survey topic is required');
  if (topic.length > 200) throw badRequest('Survey topic must be 200 characters or fewer');
  if (!Number.isInteger(body.count) || body.count < 1 || body.count > 20) {
    throw badRequest('Choose a whole number of questions from 1 to 20');
  }
  const type = generationTypes.get(body.type);
  if (!type) throw badRequest('Choose Short Text, Single Choice, or Mixed');

  const description = body.description == null ? '' : body.description;
  const instructions = body.instructions == null ? '' : body.instructions;
  if (typeof description !== 'string' || description.length > 2000) {
    throw badRequest('Survey description must be text of 2000 characters or fewer');
  }
  if (typeof instructions !== 'string' || instructions.length > 2000) {
    throw badRequest('Additional instructions must be text of 2000 characters or fewer');
  }

  const existingQuestions = body.existingQuestions == null ? [] : body.existingQuestions;
  if (!Array.isArray(existingQuestions) || existingQuestions.length > 100 ||
      existingQuestions.some((question) => typeof question !== 'string' || question.length > 500)) {
    throw badRequest('Existing questions must be a list of up to 100 question texts');
  }

  return {
    topic,
    description: description.trim(),
    instructions: instructions.trim(),
    count: body.count,
    type,
    existingQuestions: existingQuestions.map((question) => question.trim()).filter(Boolean)
  };
}

function normalizeQuestions(result, { count, type, existingQuestions }) {
  if (!Array.isArray(result?.questions) || result.questions.length < count) {
    throw providerError('The AI returned fewer questions than requested. Please try again.');
  }

  const seen = new Set(existingQuestions.map((question) => question.toLocaleLowerCase()));
  const normalized = result.questions.slice(0, count).map((question) => {
    const questionType = generatedQuestionTypes.get(question?.questionType);
    if (!question || typeof question !== 'object' ||
        typeof question.questionText !== 'string' ||
        !questionType ||
        (type !== 'mixed' && questionType !== type) ||
        question.required !== true ||
        !Array.isArray(question.options)) {
      throw providerError('The AI returned questions in an unsupported format. Please try again.');
    }

    const questionText = question.questionText.trim();
    const normalizedText = questionText.toLocaleLowerCase();
    if (!questionText || questionText.length > 500 || seen.has(normalizedText)) {
      throw providerError('The AI returned an empty, duplicate, or invalid question. Please try again.');
    }
    seen.add(normalizedText);

    if (question.options.some((option) => typeof option !== 'string')) {
      throw providerError('The AI returned questions in an unsupported format. Please try again.');
    }

    const options = question.options.map((option) => option.trim()).filter(Boolean);
    if (questionType === 'short-text' && options.length !== 0) {
      throw providerError('The AI returned answer options for a short-text question. Please try again.');
    }
    if (questionType === 'single-choice' &&
        (options.length < 3 || options.length > 5 ||
         options.some((option) => option.length > 200) ||
         new Set(options.map((option) => option.toLocaleLowerCase())).size !== options.length)) {
      throw providerError('The AI returned invalid single-choice options. Please try again.');
    }

    return {
      questionText,
      questionType: questionType === 'short-text' ? 'short_text' : 'single_choice',
      required: true,
      options
    };
  });
  if (type === 'mixed' && new Set(normalized.map((question) => question.questionType)).size !== 2) {
    throw providerError('The AI did not return both supported question types. Please try again.');
  }
  return normalized;
}

export async function generateSurveyQuestions(req, res) {
  const input = validateGenerationRequest(req.body);
  if (!process.env.GROQ_API_KEY) {
    const error = new Error('AI question generation is not configured. Set GROQ_API_KEY on the server.');
    error.status = 503;
    throw error;
  }

  const systemPrompt = [
    'You generate concise, relevant survey questions.',
    `Generate exactly ${input.count} questions. Return only a JSON object with one property named "questions", an array containing exactly ${input.count} question objects.`,
    'Every question object must contain exactly these fields: "questionText" (string), "questionType" (string), "required" (boolean), and "options" (array of strings).',
    input.type === 'mixed'
      ? 'Choose the suitable type for each question and include at least one short_text and one single_choice question.'
      : `Every question "questionType" must be exactly "${input.type === 'short-text' ? 'short_text' : 'single_choice'}".`,
    'Set "required" to true for every question.',
    'For short_text questions, options must be an empty array and the question must invite a short written response.',
    'For single_choice questions, provide 3 to 5 distinct, relevant answer options; each question must allow only one selection.',
    'Do not generate rating, multiple-choice, long-text, dropdown, or yes/no questions.',
    'Do not repeat or closely paraphrase any existing question. Follow the requested topic and instructions without changing this schema.',
    'Do not include markdown or any text outside the JSON object.'
  ].join(' ');
  const userPrompt = JSON.stringify({
    topic: input.topic,
    surveyDescription: input.description,
    numberOfQuestions: input.count,
    questionType: input.type,
    additionalInstructions: input.instructions,
    existingQuestions: input.existingQuestions
  });

  let response;
  try {
    response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      },
      signal: AbortSignal.timeout(45000),
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });
  } catch {
    throw providerError('Unable to reach Groq for question generation. Please try again.');
  }

  if (!response.ok) {
    throw providerError(`Groq could not generate questions (HTTP ${response.status}). Please try again.`);
  }

  let completion;
  try {
    completion = await response.json();
  } catch {
    throw providerError('Groq returned an invalid response. Please try again.');
  }

  const content = completion?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    throw providerError('Groq returned an invalid response. Please try again.');
  }

  let result;
  try {
    result = JSON.parse(content);
  } catch {
    throw providerError('Groq returned invalid JSON. Please try again.');
  }

  return res.json({ questions: normalizeQuestions(result, input) });
}
