import { describe, test, expect, beforeEach } from 'vitest';
import { createTestUser, chatRequest, getUser } from './test-client';

const API_BASE_URL = process.env.NORTH_API_URL || 'http://localhost:8787';

describe('Test Client Helpers', () => {
  describe('createTestUser', () => {
    test('creates a new user and returns credentials', async () => {
      const result = await createTestUser();

      expect(result).toHaveProperty('user');
      expect(result).toHaveProperty('accessToken');
      expect(result.user).toHaveProperty('id');
      expect(result.user).toHaveProperty('email');
      expect(result.user).toHaveProperty('nickname');
      expect(result.accessToken).toMatch(/^atk_/);
    });

    test('creates user with custom email and nickname', async () => {
      const email = `test-${Date.now()}@example.com`;
      const nickname = 'TestUser';

      const result = await createTestUser({ email, nickname });

      expect(result.user.email).toBe(email);
      expect(result.user.nickname).toBe(nickname);
    });

    test('creates user with default password', async () => {
      const result = await createTestUser();
      expect(result).toHaveProperty('password');
      expect(result.password.length).toBeGreaterThanOrEqual(8);
    });
  });

  describe('getUser', () => {
    let accessToken: string;

    beforeEach(async () => {
      const { accessToken: token } = await createTestUser();
      accessToken = token;
    });

    test('retrieves user billing status with valid token', async () => {
      const status = await getUser(accessToken);

      expect(status).toHaveProperty('active');
      expect(status).toHaveProperty('plan');
      expect(status).toHaveProperty('nickname');
      expect(status).toHaveProperty('usage');
      expect(status.usage).toHaveProperty('remainingTrialTokens');
      expect(status.usage).toHaveProperty('modelCosts');
    });
  });

  describe('chatRequest', () => {
    let accessToken: string;

    beforeEach(async () => {
      const { accessToken: token } = await createTestUser();
      accessToken = token;
    });

    test('makes successful chat request', async () => {
      const response = await chatRequest(accessToken, {
        model: 'claude-haiku-4.5',
        messages: [{ role: 'user', content: 'Say "test"' }],
        max_tokens: 10,
      });

      expect(response.ok).toBe(true);
    });

    test('returns response with correct headers', async () => {
      const response = await chatRequest(accessToken, {
        model: 'claude-haiku-4.5',
        messages: [{ role: 'user', content: 'Hello' }],
        max_tokens: 10,
      });

      expect(response.headers.get('content-type')).toContain('text/event-stream');
    });
  });
});
