const MODEL_TOKEN_COSTS: Record<string, number> = {
  'claude-opus-4.6': 4,
  'claude-haiku-4.5': 1,
  'claude-sonnet-4.5': 2,
  'claude-sonnet-4.5-thinking': 3,
};

interface SSEEventData {
  [key: string]: unknown;
}

interface ClaudeResponse {
  content: Array<{
    type: string;
    text?: string;
  }>;
}

interface TextSearchOptions {
  caseSensitive?: boolean;
}

/**
 * Validates SSE (Server-Sent Events) event format and returns parsed data
 * @param event - Raw SSE event string
 * @param expectedType - Expected event type
 * @returns Parsed event data
 * @throws Error if event format is invalid or type doesn't match
 */
export function expectSSEEvent(event: string, expectedType: string): SSEEventData {
  // Parse SSE format: "event: type\ndata: json\n\n"
  const lines = event.split('\n');

  let eventType: string | null = null;
  let dataLine: string | null = null;

  for (const line of lines) {
    if (line.startsWith('event: ')) {
      eventType = line.substring(7).trim();
    } else if (line.startsWith('data: ')) {
      dataLine = line.substring(6).trim();
    }
  }

  if (!eventType || !dataLine) {
    throw new Error('Invalid SSE format: missing event or data field');
  }

  if (eventType !== expectedType) {
    throw new Error(`Expected event type "${expectedType}" but got "${eventType}"`);
  }

  try {
    const data = JSON.parse(dataLine);
    return data as SSEEventData;
  } catch (error) {
    throw new Error(`Invalid JSON in SSE data field: ${error}`);
  }
}

/**
 * Validates that the token charge for a model matches expected cost
 * @param model - Model name
 * @param actualCharge - Actual token charge
 * @throws Error if charge doesn't match expected cost for the model
 */
export function expectTokenCharge(model: string, actualCharge: number): void {
  const expectedCharge = MODEL_TOKEN_COSTS[model];

  if (expectedCharge === undefined) {
    throw new Error(`Unknown model: ${model}`);
  }

  if (actualCharge !== expectedCharge) {
    throw new Error(
      `Expected token charge for ${model} to be ${expectedCharge} but got ${actualCharge}`
    );
  }
}

/**
 * Validates that text exists in Claude API response content
 * @param response - Claude API response object
 * @param searchText - Text to search for
 * @param options - Search options (caseSensitive defaults to true)
 * @throws Error if text is not found in response
 */
export function expectTextInResponse(
  response: ClaudeResponse,
  searchText: string,
  options: TextSearchOptions = {}
): void {
  const { caseSensitive = true } = options;

  const allText = response.content
    .filter((block) => block.type === 'text' && block.text)
    .map((block) => block.text!)
    .join(' ');

  const textToSearch = caseSensitive ? allText : allText.toLowerCase();
  const textToFind = caseSensitive ? searchText : searchText.toLowerCase();

  if (!textToSearch.includes(textToFind)) {
    throw new Error(
      `Expected to find "${searchText}" in response content, but it was not found. Content: ${allText}`
    );
  }
}
