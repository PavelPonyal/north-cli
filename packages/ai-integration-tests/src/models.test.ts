import { describe, test, expect } from 'vitest';

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
const API_BASE_URL = process.env.NORTH_API_URL || 'http://localhost:8787';

const EXPECTED_MODELS = [
  'claude-opus-4.6',
  'claude-haiku-4.5',
  'claude-sonnet-4.5',
  'claude-sonnet-4.5-thinking',
];

describe('Models API', () => {
  test('GET /models returns all expected models', async () => {
    const response = await fetch(`${API_BASE_URL}/models`);
    expect(response.ok).toBe(true);

    const data = await response.json();
    expect(data).toHaveProperty('models');
    expect(Array.isArray(data.models)).toBe(true);

    // Verify all expected models are present
    for (const model of EXPECTED_MODELS) {
      expect(data.models).toContain(model);
    }

    // Verify we have exactly 4 models
    expect(data.models).toHaveLength(4);
  });
});

describe.skipIf(!ANTHROPIC_API_KEY)('Claude API Integration', () => {
  const makeClaudeRequest = async (model: string) => {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY!,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 10,
        messages: [
          {
            role: 'user',
            content: 'Say "test"',
          },
        ],
      }),
    });

    return response;
  };

  test('claude-opus-4.6 responds successfully', async () => {
    const response = await makeClaudeRequest('claude-opus-4.6');

    if (!response.ok) {
      const errorData = await response.json();
      console.error('API Error:', response.status, errorData);
    }

    expect(response.ok).toBe(true);

    const data = await response.json();
    expect(data).toHaveProperty('content');
    expect(data).toHaveProperty('model');
    expect(data.model).toBe('claude-opus-4.6');
  });

  test('claude-haiku-4.5 responds successfully', async () => {
    const response = await makeClaudeRequest('claude-haiku-4.5');
    expect(response.ok).toBe(true);

    const data = await response.json();
    expect(data).toHaveProperty('content');
    expect(data).toHaveProperty('model');
    expect(data.model).toBe('claude-haiku-4.5');
  });

  test('claude-sonnet-4.5 responds successfully', async () => {
    const response = await makeClaudeRequest('claude-sonnet-4.5');
    expect(response.ok).toBe(true);

    const data = await response.json();
    expect(data).toHaveProperty('content');
    expect(data).toHaveProperty('model');
    expect(data.model).toBe('claude-sonnet-4.5');
  });

  test('claude-sonnet-4.5-thinking responds successfully', async () => {
    const response = await makeClaudeRequest('claude-sonnet-4.5-thinking');
    expect(response.ok).toBe(true);

    const data = await response.json();
    expect(data).toHaveProperty('content');
    expect(data).toHaveProperty('model');
    expect(data.model).toBe('claude-sonnet-4.5-thinking');
  });
});
