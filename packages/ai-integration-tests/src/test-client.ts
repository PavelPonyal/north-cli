const API_BASE_URL = process.env.NORTH_API_URL || 'http://localhost:8787';

interface User {
  id: string;
  email: string;
  nickname: string;
  plan: string;
  trialTokensTotal: number;
  trialTokensRemaining: number;
  trialGranted: boolean;
  createdAt: string;
}

interface CreateUserOptions {
  email?: string;
  nickname?: string;
  password?: string;
}

interface CreateUserResult {
  user: User;
  accessToken: string;
  password: string;
}

interface ChatRequestBody {
  model: string;
  messages: Array<{
    role: string;
    content: string;
  }>;
  max_tokens: number;
  stream?: boolean;
}

/**
 * Creates a test user with random credentials
 * @param options - Optional email, nickname, and password
 * @returns User object, access token, and password
 */
export async function createTestUser(
  options: CreateUserOptions = {}
): Promise<CreateUserResult> {
  const timestamp = Date.now();
  const email = options.email || `test-${timestamp}@example.com`;
  const nickname = options.nickname || `TestUser${timestamp}`;
  const password = options.password || `testpass${timestamp}`;

  // Register user
  const registerResponse = await fetch(`${API_BASE_URL}/auth/register`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      nickname,
      password,
    }),
  });

  if (!registerResponse.ok) {
    const error = await registerResponse.json();
    throw new Error(`Failed to register user: ${JSON.stringify(error)}`);
  }

  const registerData = await registerResponse.json();

  // Login to get access token
  const loginResponse = await fetch(`${API_BASE_URL}/auth/login/password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email,
      password,
    }),
  });

  if (!loginResponse.ok) {
    const error = await loginResponse.json();
    throw new Error(`Failed to login: ${JSON.stringify(error)}`);
  }

  const loginData = await loginResponse.json();

  return {
    user: registerData.user,
    accessToken: loginData.accessToken,
    password,
  };
}

/**
 * Gets user information using access token
 * @param accessToken - User's access token
 * @returns User billing status and information
 */
export async function getUser(accessToken: string): Promise<any> {
  const response = await fetch(`${API_BASE_URL}/billing/status`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Failed to get user: ${JSON.stringify(error)}`);
  }

  return await response.json();
}

/**
 * Makes a chat request to the gateway
 * @param accessToken - User's access token
 * @param body - Chat request body
 * @returns Response object
 */
export async function chatRequest(
  accessToken: string,
  body: ChatRequestBody
): Promise<Response> {
  const response = await fetch(`${API_BASE_URL}/gateway/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      ...body,
      stream: body.stream ?? true,
    }),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Chat request failed: ${JSON.stringify(error)}`);
  }

  return response;
}
