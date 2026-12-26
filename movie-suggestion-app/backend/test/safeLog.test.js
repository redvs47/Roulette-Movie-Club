const test = require('node:test');
const assert = require('node:assert/strict');
const { describeError, redact } = require('../services/safeLog');

test('logged errors never carry keys, tokens or the request behind them', () => {
  const err = new Error('Request failed with status code 401');
  err.config = { url: 'https://api.example.com/x?api_key=SECRET123', headers: { Authorization: 'Bearer SECRET456' } };
  err.response = { status: 401, config: err.config };
  const line = describeError(err);
  assert.match(line, /status 401/);
  assert.doesNotMatch(line, /SECRET/);
  assert.equal(redact('/media/videos/a.mp4?t=abc&x=1'), '/media/videos/a.mp4?t=[hidden]&x=1');
  assert.equal(redact('Authorization: Bearer abc.def-ghi'), 'Authorization: Bearer [hidden]');
});
