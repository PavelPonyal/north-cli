import { describe, test, expect } from 'vitest';
import { expectSSEEvent, expectTokenCharge, expectTextInResponse } from './assertions';

describe('expectSSEEvent', () => {
  test('validates valid SSE event format', () => {
    const validEvent = 'event: message\ndata: {"type":"content_block_delta"}\n\n';
    expect(() => expectSSEEvent(validEvent, 'message')).not.toThrow();
  });

  test('throws on invalid SSE format', () => {
    const invalidEvent = 'invalid format';
    expect(() => expectSSEEvent(invalidEvent, 'message')).toThrow();
  });

  test('validates event type matches', () => {
    const event = 'event: message\ndata: {"type":"content_block_delta"}\n\n';
    expect(() => expectSSEEvent(event, 'message')).not.toThrow();
    expect(() => expectSSEEvent(event, 'error')).toThrow();
  });

  test('validates data is valid JSON', () => {
    const validEvent = 'event: message\ndata: {"type":"test"}\n\n';
    const invalidEvent = 'event: message\ndata: invalid json\n\n';

    expect(() => expectSSEEvent(validEvent, 'message')).not.toThrow();
    expect(() => expectSSEEvent(invalidEvent, 'message')).toThrow();
  });

  test('returns parsed data', () => {
    const event = 'event: message\ndata: {"type":"content_block_delta","delta":{"text":"hello"}}\n\n';
    const result = expectSSEEvent(event, 'message');

    expect(result).toEqual({
      type: 'content_block_delta',
      delta: { text: 'hello' }
    });
  });
});

describe('expectTokenCharge', () => {
  test('validates correct token charge for claude-opus-4.6', () => {
    expect(() => expectTokenCharge('claude-opus-4.6', 4)).not.toThrow();
  });

  test('validates correct token charge for claude-haiku-4.5', () => {
    expect(() => expectTokenCharge('claude-haiku-4.5', 1)).not.toThrow();
  });

  test('validates correct token charge for claude-sonnet-4.5', () => {
    expect(() => expectTokenCharge('claude-sonnet-4.5', 2)).not.toThrow();
  });

  test('validates correct token charge for claude-sonnet-4.5-thinking', () => {
    expect(() => expectTokenCharge('claude-sonnet-4.5-thinking', 3)).not.toThrow();
  });

  test('throws on incorrect token charge', () => {
    expect(() => expectTokenCharge('claude-opus-4.6', 2)).toThrow(/Expected.*4.*but got 2/);
  });

  test('throws on unknown model', () => {
    expect(() => expectTokenCharge('unknown-model', 1)).toThrow(/Unknown model/);
  });
});

describe('expectTextInResponse', () => {
  test('validates text exists in response content', () => {
    const response = {
      content: [
        { type: 'text', text: 'Hello world' }
      ]
    };

    expect(() => expectTextInResponse(response, 'Hello')).not.toThrow();
  });

  test('throws when text not found', () => {
    const response = {
      content: [
        { type: 'text', text: 'Hello world' }
      ]
    };

    expect(() => expectTextInResponse(response, 'goodbye')).toThrow(/Expected to find.*goodbye/);
  });

  test('searches across multiple content blocks', () => {
    const response = {
      content: [
        { type: 'text', text: 'Hello' },
        { type: 'text', text: 'world' }
      ]
    };

    expect(() => expectTextInResponse(response, 'world')).not.toThrow();
  });

  test('handles case-insensitive search', () => {
    const response = {
      content: [
        { type: 'text', text: 'Hello World' }
      ]
    };

    expect(() => expectTextInResponse(response, 'hello', { caseSensitive: false })).not.toThrow();
  });

  test('handles case-sensitive search by default', () => {
    const response = {
      content: [
        { type: 'text', text: 'Hello World' }
      ]
    };

    expect(() => expectTextInResponse(response, 'hello')).toThrow();
    expect(() => expectTextInResponse(response, 'Hello')).not.toThrow();
  });
});
