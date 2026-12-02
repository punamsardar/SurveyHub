const apiErrorListeners = new Set();
const pendingApiErrors = [];

export function dispatchApiErrorToast(detail) {
  if (apiErrorListeners.size === 0) {
    pendingApiErrors.push(detail);
    if (pendingApiErrors.length > 20) pendingApiErrors.shift();
    return;
  }
  apiErrorListeners.forEach((listener) => listener(detail));
}

export function subscribeToApiErrorToasts(listener) {
  apiErrorListeners.add(listener);
  while (pendingApiErrors.length) listener(pendingApiErrors.shift());
  return () => apiErrorListeners.delete(listener);
}

function isSafeMessage(message) {
  return typeof message === 'string' &&
    message.trim().length > 0 &&
    message.trim().length <= 220 &&
    !/(?:stack trace|mongo[a-z]*|mongoose|cast(?:error)?|validationerror|typeerror|referenceerror|syntaxerror|econn[a-z]+|etimedout|at\s+[\w.$]+\s*\()/i.test(message);
}

export function getFriendlyApiErrorMessage(error) {
  if (error?.code === 'ERR_CANCELED') return '';
  const status = error?.response?.status;
  const backendMessage = error?.response?.data?.message;
  const safeBackendMessage = isSafeMessage(backendMessage) ? backendMessage.trim() : '';

  if (!error?.response) {
    return 'Network connection error. Check your connection and try again.';
  }
  if (status === 401) return safeBackendMessage || 'Unauthorized access. Please sign in again.';
  if (status === 403) return safeBackendMessage || 'You do not have permission to complete this action.';
  if (status === 400 || status === 422) {
    return safeBackendMessage || 'Invalid form data. Please review the required fields.';
  }
  if (status === 404) return safeBackendMessage || 'The requested item could not be found.';
  if (status === 409) return safeBackendMessage || 'This action conflicts with the latest saved data. Please refresh and try again.';
  if (status >= 500) return 'A server error occurred. Please try again later.';
  return safeBackendMessage || 'An unexpected error occurred. Please try again.';
}
