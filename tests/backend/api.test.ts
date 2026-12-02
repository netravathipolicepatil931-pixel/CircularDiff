import assert from 'node:assert/strict';
import http from 'node:http';
import test, { after, before } from 'node:test';
import { createApp } from '../../server';

let server: http.Server;
let baseUrl = '';
const originalGeminiKey = process.env.GEMINI_API_KEY;
const originalResendKey = process.env.RESEND_API_KEY;

before(async () => {
  const app = await createApp({ skipVite: true });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  process.env.GEMINI_API_KEY = originalGeminiKey;
  process.env.RESEND_API_KEY = originalResendKey;
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

test('GET /api/health returns security headers and accurate configuration flags', async () => {
  delete process.env.RESEND_API_KEY;
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  assert.equal(res.headers.get('x-powered-by'), null);

  const body = (await res.json()) as {
    ok: boolean;
    geminiConfigured: boolean;
    resendConfigured: boolean;
    timestamp: string;
  };
  assert.equal(body.ok, true);
  assert.equal(typeof body.geminiConfigured, 'boolean');
  assert.equal(body.resendConfigured, false);
  assert.ok(body.timestamp);
});

test('POST endpoints enforce X-Requested-With: CircularDiff-Client header', async () => {
  const routes = [
    '/api/circulars/analyze',
    '/api/circulars/translate',
    '/api/assistant/ask',
    '/api/conflicts/scan',
    '/api/circulars/compare',
    '/api/notifications/email',
  ];

  for (const route of routes) {
    const res = await fetch(`${baseUrl}${route}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 403, `Expected 403 without client header for ${route}`);
  }
});

test('POST /api/notifications/email honestly returns 503 when RESEND_API_KEY is unset', async () => {
  delete process.env.RESEND_API_KEY;
  const res = await fetch(`${baseUrl}/api/notifications/email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      to: 'student@pcu.edu',
      subject: 'Exam Deadline Reminder',
      message: 'Please register before Friday.',
    }),
  });
  assert.equal(res.status, 503);
  const body = (await res.json()) as { configured: boolean; error: string };
  assert.equal(body.configured, false);
  assert.match(body.error, /RESEND_API_KEY/i);
});

test('POST /api/notifications/email validates recipient email and field lengths when configured', async () => {
  process.env.RESEND_API_KEY = 're_test_placeholder';

  const badEmailRes = await fetch(`${baseUrl}/api/notifications/email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      to: 'invalid-email',
      subject: 'Valid Subject',
      message: 'Valid message body.',
    }),
  });
  assert.equal(badEmailRes.status, 400);

  const shortSubjectRes = await fetch(`${baseUrl}/api/notifications/email`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      to: 'student@pcu.edu',
      subject: 'Hi',
      message: 'Valid message body.',
    }),
  });
  assert.equal(shortSubjectRes.status, 400);
  delete process.env.RESEND_API_KEY;
});

test('API validation rejects malformed JSON, oversized texts, and invalid fields cleanly', async () => {
  process.env.GEMINI_API_KEY = 'test-key-validation-only';

  // Malformed JSON
  const malformedRes = await fetch(`${baseUrl}/api/circulars/analyze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: '{bad json',
  });
  assert.equal(malformedRes.status, 400);

  // Short extracted text (e.g. scanned PDF)
  const shortTextRes = await fetch(`${baseUrl}/api/circulars/analyze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      title: 'Valid Exam Circular',
      extractedText: '[Page 1]   ',
    }),
  });
  assert.equal(shortTextRes.status, 400);

  // Oversized extracted text (>60k chars)
  const hugeAnalyzeRes = await fetch(`${baseUrl}/api/circulars/analyze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      title: 'Valid Exam Circular',
      extractedText: 'A'.repeat(60050),
    }),
  });
  assert.equal(hugeAnalyzeRes.status, 413);

  // Translation invalid language
  const badLangRes = await fetch(`${baseUrl}/api/circulars/translate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      targetLanguage: 'French',
      summary: 'Circular summary text',
    }),
  });
  assert.equal(badLangRes.status, 400);

  // Assistant empty circulars returns grounded unableToVerify=true without calling Gemini
  const emptyAssistantRes = await fetch(`${baseUrl}/api/assistant/ask`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      question: 'When are the semester exams?',
      circulars: [],
    }),
  });
  assert.equal(emptyAssistantRes.status, 200);
  const emptyAssistantBody = (await emptyAssistantRes.json()) as {
    result: { unableToVerify: boolean; citations: unknown[] };
  };
  assert.equal(emptyAssistantBody.result.unableToVerify, true);
  assert.deepEqual(emptyAssistantBody.result.citations, []);

  // Assistant > 1000 chars rejected
  const longQuestionRes = await fetch(`${baseUrl}/api/assistant/ask`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      question: 'Q'.repeat(1005),
      circulars: [],
    }),
  });
  assert.equal(longQuestionRes.status, 400);

  // Version compare > 50k chars rejected
  const hugeCompareRes = await fetch(`${baseUrl}/api/circulars/compare`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      oldText: 'X'.repeat(50010),
      newText: 'Y'.repeat(100),
    }),
  });
  assert.equal(hugeCompareRes.status, 413);

  // Conflict scan > 25 circulars rejected
  const tooManyConflictsRes = await fetch(`${baseUrl}/api/conflicts/scan`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      circulars: Array.from({ length: 26 }, (_, i) => ({
        id: `c-${i}`,
        circularNumber: `CIR-${i}`,
        title: `Circular ${i}`,
        clauses: [],
      })),
    }),
  });
  assert.equal(tooManyConflictsRes.status, 413);

  process.env.GEMINI_API_KEY = originalGeminiKey;
});
