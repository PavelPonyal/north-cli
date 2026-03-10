import { describe, test, expect, beforeEach } from 'vitest';
import { createTestUser, chatRequest, getUser } from './test-client';
import { expectTokenCharge } from './assertions';

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

describe.skipIf(!ANTHROPIC_API_KEY)('Billing Integration', () => {
  let accessToken: string;
  let initialTokens: number;

  beforeEach(async () => {
    const { accessToken: token } = await createTestUser();
    accessToken = token;

    const status = await getUser(accessToken);
    initialTokens = status.usage.remainingTrialTokens;
  });

  describe('Token Charging', () => {
    test('claude-haiku-4.5 charges 1 token', async () => {
      await chatRequest(accessToken, {
        model: 'claude-haiku-4.5',
        messages: [{ role: 'user', content: 'Say "test"' }],
        max_tokens: 10,
      });

      const status = await getUser(accessToken);
      const tokensUsed = initialTokens - status.usage.remainingTrialTokens;

      expectTokenCharge('claude-haiku-4.5', tokensUsed);
      expect(tokensUsed).toBe(1);
    });

    test('claude-sonnet-4.5 charges 2 tokens', async () => {
      await chatRequest(accessToken, {
        model: 'claude-sonnet-4.5',
        messages: [{ role: 'user', content: 'Say "test"' }],
        max_tokens: 10,
      });

      const status = await getUser(accessToken);
      const tokensUsed = initialTokens - status.usage.remainingTrialTokens;

      expectTokenCharge('claude-sonnet-4.5', tokensUsed);
      expect(tokensUsed).toBe(2);
    });

    // Note: claude-sonnet-4.5-thinking is not yet available in Anthropic API
    test.skip('claude-sonnet-4.5-thinking charges 3 tokens', async () => {
      await chatRequest(accessToken, {
        model: 'claude-sonnet-4.5-thinking',
        messages: [{ role: 'user', content: 'Say "test"' }],
        max_tokens: 10,
      });

      const status = await getUser(accessToken);
      const tokensUsed = initialTokens - status.usage.remainingTrialTokens;

      expectTokenCharge('claude-sonnet-4.5-thinking', tokensUsed);
      expect(tokensUsed).toBe(3);
    });

    test('claude-opus-4.6 charges 4 tokens', async () => {
      await chatRequest(accessToken, {
        model: 'claude-opus-4.6',
        messages: [{ role: 'user', content: 'Say "test"' }],
        max_tokens: 10,
      });

      const status = await getUser(accessToken);
      const tokensUsed = initialTokens - status.usage.remainingTrialTokens;

      expectTokenCharge('claude-opus-4.6', tokensUsed);
      expect(tokensUsed).toBe(4);
    });
  });

  describe('Billing Metadata', () => {
    test('billing status includes model costs', async () => {
      const status = await getUser(accessToken);

      expect(status.usage).toHaveProperty('modelCosts');
      expect(status.usage.modelCosts).toEqual({
        'claude-opus-4.6': 4,
        'claude-haiku-4.5': 1,
        'claude-sonnet-4.5': 2,
        'claude-sonnet-4.5-thinking': 3,
      });
    });

    test('billing status includes trial token information', async () => {
      const status = await getUser(accessToken);

      expect(status.usage).toHaveProperty('remainingTrialTokens');
      expect(status.usage).toHaveProperty('totalTrialTokens');
      expect(status.usage).toHaveProperty('trialGranted');
      expect(status.usage.totalTrialTokens).toBe(15);
      expect(status.usage.trialGranted).toBe(true);
    });

    test('billing status updates after chat request', async () => {
      const beforeStatus = await getUser(accessToken);
      const tokensBefore = beforeStatus.usage.remainingTrialTokens;

      await chatRequest(accessToken, {
        model: 'claude-haiku-4.5',
        messages: [{ role: 'user', content: 'Hello' }],
        max_tokens: 10,
      });

      const afterStatus = await getUser(accessToken);
      const tokensAfter = afterStatus.usage.remainingTrialTokens;

      expect(tokensAfter).toBe(tokensBefore - 1);
    });
  });
});
