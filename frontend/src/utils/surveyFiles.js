export const SURVEY_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
export const SURVEY_UPLOAD_MAX_BYTES = 2 * 1024 * 1024;
export const SURVEY_UPLOAD_ACCEPT = SURVEY_UPLOAD_TYPES.join(',');

export function validateSurveyFile(file) {
  if (!file || !SURVEY_UPLOAD_TYPES.includes(file.type)) {
    return 'Choose a PNG, JPEG, or PDF file.';
  }
  if (file.size <= 0 || file.size > SURVEY_UPLOAD_MAX_BYTES) {
    return 'The selected file must be 2 MB or smaller.';
  }
  return '';
}

export function readSurveyFile(file) {
  const validationError = validateSurveyFile(file);
  if (validationError) return Promise.reject(new Error(validationError));

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({
      name: file.name,
      type: file.type,
      size: file.size,
      data: reader.result
    });
    reader.onerror = () => reject(new Error('The selected file could not be read.'));
    reader.readAsDataURL(file);
  });
}
