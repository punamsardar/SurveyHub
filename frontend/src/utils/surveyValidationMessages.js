export function surveyValidationToastMessage(issue) {
  if (/survey title is required/i.test(issue)) return 'Please enter a survey title.';
  if (/at least one question/i.test(issue)) return 'Please add at least one question to your survey.';

  const questionText = issue.match(/^Question (\d+) needs text/i);
  if (questionText) return `Please enter the text for Question ${questionText[1]}.`;

  const choiceOptions = issue.match(/^Question (\d+) needs at least two non-empty options/i);
  if (choiceOptions) return `Please add answer options to Question ${choiceOptions[1]}.`;

  if (/branching condition/i.test(issue) && /value/i.test(issue)) {
    return 'Please provide a value for the branching condition.';
  }

  return 'Please complete the required question settings.';
}
