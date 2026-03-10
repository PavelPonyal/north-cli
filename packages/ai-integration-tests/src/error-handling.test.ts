import { describe, test, expect, beforeEach } from 'vitest';
import { createTestUser, chatRequest } from './test-client';

const API_BASE_URL = process.env.NORTH_API_URL || 'http://localhost:8787';

describe('Error Handling', () => {
  describe('Authentication Errors', () => {
    test('returns 401 with invalid token', async () => {
      const response = await fetch(`${API_BASE_URL}/gateway/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer invalid-token-12345',
        },
        body: JSON.stringify({
          model: 'claude-haiku-4.5',
          messages: [{ role: 'user', content: 'Hello' }],
          max_tokens: 10,
        }),
      });

      expect(response.status).toBe(401);

      // Try to parse JSON if there's a body
      const text = await response.text();
      if (text) {
        const data = JSON.parse(text);
        expect(data).toHaveProperty('error');
      }
    });

    test('returns 401 with missing token', async () => {
      const response = await fetch(`${API_BASE_URL}/gateway/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'claude-haiku-4.5',
          messages: [{ role: 'user', content: 'Hello' }],
          max_tokens: 10,
        }),
      });

      expect(response.status).toBe(401);
    });
  });

  describe('Validation Errors', () => {
    let accessToken: string;

    beforeEach(async () => {
      const { accessToken: token } = await createTestUser();
      accessToken = token;
    });

    test('returns error with empty messages array', async () => {
      const response = await fetch(`${API_BASE_URL}/gateway/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          model: 'claude-haiku-4.5',
          messages: [],
          max_tokens: 10,
        }),
      });

      expect(response.ok).toBe(false);
      const data = await response.json();
      expect(data).toHaveProperty('error');
    });

    test('returns error with invalid model', async () => {
      const response = await fetch(`${API_BASE_URL}/gateway/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          model: 'invalid-model-name',
          messages: [{ role: 'user', content: 'Hello' }],
          max_tokens: 10,
        }),
      });

      expect(response.ok).toBe(false);
      const data = await response.json();
      expect(data).toHaveProperty('error');
    });

    test('returns error with missing required fields', async () => {
      const response = await fetch(`${API_BASE_URL}/gateway/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          model: 'claude-haiku-4.5',
          // missing messages field
          max_tokens: 10,
        }),
      });

      expect(response.ok).toBe(false);
    });
  });

  describe('Business Logic Errors', () => {
    test('returns error when trial tokens exhausted', async () => {
      // Create a user and exhaust their trial tokens
      const { accessToken } = await createTestUser();

      // Make multiple requests to exhaust tokens (trial has 15 tokens)
      // claude-opus-4.6 costs 4 tokens, so 3 requests = 12 tokens used, 3 remaining
      for (let i = 0; i < 3; i++) {
        await chatRequest(accessToken, {
          model: 'claude-opus-4.6',
          messages: [{ role: 'user', content: 'test' }],
          max_tokens: 10,
        });
      }

      // This request should fail due to insufficient tokens (need 4, have 3)
      const response = await fetch(`${API_BASE_URL}/gateway/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          model: 'claude-opus-4.6',
          messages: [{ role: 'user', content: 'test' }],
          max_tokens: 10,
        }),
      });

      expect(response.ok).toBe(false);
      const data = await response.json();
      expect(data).toHaveProperty('error');
      expect(data.error).toMatch(/insufficient/i);
    });
  });
});
