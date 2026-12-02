import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../../src/App';
import { ErrorBoundary } from '../../src/components/common/ErrorBoundary';
import { AppProvider } from '../../src/context/AppContext';
import { AdminAnalyticsPage } from '../../src/pages/admin/AdminAnalyticsPage';
import { ManageCircularsPage } from '../../src/pages/admin/ManageCircularsPage';
import { LoginPage } from '../../src/pages/LoginPage';
import { StudentDashboardPage } from '../../src/pages/student/StudentDashboardPage';
import { logger, sanitizeLogContext } from '../../src/utils/logger';

test('Client logger redacts sensitive keys and caps ring buffer size', () => {
  logger.clear();
  const sanitized = sanitizeLogContext({
    accessToken: 'jwt-secret-123',
    password: 'my-password',
    apiKey: 'AIzaSecret',
    nested: {
      authorization: 'Bearer xyz',
      circularRef: 'PCU/2026/001',
    },
    page: 2,
  });

  assert.equal(sanitized?.accessToken, '[REDACTED]');
  assert.equal(sanitized?.password, '[REDACTED]');
  assert.equal(sanitized?.apiKey, '[REDACTED]');
  assert.equal((sanitized?.nested as Record<string, unknown>)?.authorization, '[REDACTED]');
  assert.equal((sanitized?.nested as Record<string, unknown>)?.circularRef, 'PCU/2026/001');
  assert.equal(sanitized?.page, 2);

  for (let i = 0; i < 120; i++) {
    logger.info('TestScope', `Event ${i}`);
  }
  assert.equal(logger.getEntries().length, 100);
  logger.clear();
});

test('App renders root workspace shell cleanly with ErrorBoundary protection', () => {
  const html = renderToStaticMarkup(React.createElement(App));
  assert.match(html, /CircularDiff/);
  assert.match(html, /Sign in/i);
});

test('ErrorBoundary derives error state, logs redacted error, and renders recovery fallback', () => {
  logger.clear();
  const nextState = ErrorBoundary.getDerivedStateFromError(
    new Error('Simulated UI render failure')
  );
  assert.equal(nextState.hasError, true);
  assert.equal(nextState.errorMessage, 'Simulated UI render failure');

  const boundary = new ErrorBoundary({ children: React.createElement('div', null, 'Safe child') });
  boundary.state = nextState;
  boundary.componentDidCatch(new Error('Simulated UI render failure'), {
    componentStack: '\n    at BrokenComponent',
  });

  const fallbackHtml = renderToStaticMarkup(boundary.render() as React.ReactElement);
  assert.match(fallbackHtml, /Something went wrong/);
  assert.match(fallbackHtml, /Simulated UI render failure/);
  assert.match(fallbackHtml, /Try Again/);
  assert.equal(logger.getEntries().length, 1);
  logger.clear();
});

test('Core pages render responsive grid, table overflow wrappers, and mobile-safe classes', () => {
  const loginHtml = renderToStaticMarkup(
    React.createElement(AppProvider, null, React.createElement(LoginPage))
  );
  assert.match(loginHtml, /CircularDiff/);
  assert.match(loginHtml, /max-w-md/);
  assert.match(loginHtml, /px-4/);

  const adminAnalyticsHtml = renderToStaticMarkup(
    React.createElement(AppProvider, null, React.createElement(AdminAnalyticsPage))
  );
  assert.match(adminAnalyticsHtml, /Admin Analytics/);
  assert.match(adminAnalyticsHtml, /grid-cols-1 sm:grid-cols-2 lg:grid-cols-4/);
  assert.match(adminAnalyticsHtml, /overflow-x-auto/);
  assert.match(adminAnalyticsHtml, /Run Deadline Reminder Check/);

  const manageHtml = renderToStaticMarkup(
    React.createElement(AppProvider, null, React.createElement(ManageCircularsPage))
  );
  assert.match(manageHtml, /Manage Circulars/);
  assert.match(manageHtml, /overflow-x-auto/);
  assert.match(manageHtml, /flex-wrap/);

  const studentDashHtml = renderToStaticMarkup(
    React.createElement(AppProvider, null, React.createElement(StudentDashboardPage))
  );
  assert.match(studentDashHtml, /Welcome back/);
  assert.match(studentDashHtml, /grid-cols-1 sm:grid-cols-2 lg:grid-cols-4/);
  assert.match(studentDashHtml, /grid-cols-1 lg:grid-cols-3/);
});
