import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dispatchApiErrorToast,
  getFriendlyApiErrorMessage,
  subscribeToApiErrorToasts
} from './apiErrors.js';

test('API errors become friendly network, authorization, validation, and server messages', () => {
  assert.match(getFriendlyApiErrorMessage({ code: 'ERR_NETWORK' }), /Network connection error/);
  assert.equal(
    getFriendlyApiErrorMessage({ response: { status: 401, data: { message: 'Invalid credentials.' } } }),
    'Invalid credentials.'
  );
  assert.equal(
    getFriendlyApiErrorMessage({ response: { status: 400, data: { message: 'Survey title is required.' } } }),
    'Survey title is required.'
  );
  assert.equal(
    getFriendlyApiErrorMessage({ response: { status: 500, data: { message: 'MongoError: secret internals' } } }),
    'A server error occurred. Please try again later.'
  );
});

test('API error notifications are queued until the toast provider subscribes', () => {
  const expected = { message: 'Network connection error.', dedupeKey: 'api:network' };
  dispatchApiErrorToast(expected);

  const received = [];
  const unsubscribe = subscribeToApiErrorToasts((detail) => received.push(detail));
  assert.deepEqual(received, [expected]);
  unsubscribe();
});
