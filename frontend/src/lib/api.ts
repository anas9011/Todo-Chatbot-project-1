/**
 * API client for backend communication.
 * Provides typed API calls with authentication token injection.
 */
import {
  Todo,
  TodoListResponse,
  SignupRequest,
  SigninRequest,
  AuthResponse,
  CreateTodoRequest,
  UpdateTodoRequest,
  ToggleCompleteResponse,
  ApiError,
} from '@/types/api';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';

class ApiClient {
  private token: string | null = null;

  setToken(token: string | null) {
    this.token = token;
    if (token) {
      // Store token in localStorage with a standard name
      localStorage.setItem('auth_token', token);
    } else {
      localStorage.removeItem('auth_token');
    }
  }

  // Method to get token from localStorage if not in memory
  getToken(): string | null {
    if (!this.token) {
      this.token = localStorage.getItem('auth_token');
    }
    return this.token;
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    console.log(`API call: ${options.method || 'GET'} ${API_BASE_URL}${endpoint}`);

    // Try to get token from localStorage if not in memory
    if (!this.token) {
      this.token = localStorage.getItem('auth_token');
    }

    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...options.headers,
    };

    // Don't add Authorization header to auth endpoints that don't require it
    const shouldSkipAuthHeader = ['/auth/signin', '/auth/signup', '/auth/signout'].includes(endpoint);
    if (this.token && !shouldSkipAuthHeader) {
      (headers as Record<string, string>)['Authorization'] = `Bearer ${this.token}`;
    }

    let response: Response;
    try {
      console.log(`Making API request to: ${API_BASE_URL}${endpoint}`, { options, headers });
      response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
      });
      console.log(`Received response: ${response.status} ${response.statusText}`);
    } catch (networkError) {
      console.error(`Network error connecting to server at ${API_BASE_URL}:`, networkError);
      // Handle network errors (server down, CORS, DNS, etc.)
      throw new Error(
        `Unable to connect to server at ${API_BASE_URL}. Please ensure the backend is running.`
      );
    }

    if (!response.ok) {
      console.log(`HTTP error: ${response.status} ${response.statusText}`);

      // Handle 401 Unauthorized specifically
      if (response.status === 401) {
        console.warn('Unauthorized access - attempting to refresh token from localStorage');

        // Try to refresh the token from localStorage
        const storedToken = localStorage.getItem('auth_token');
        if (storedToken && storedToken !== this.token) {
          // Token in localStorage is different, try with that
          console.log('Found updated token in localStorage, retrying request...');
          this.token = storedToken;

          // Retry the request with the new token
          const retryHeaders: HeadersInit = {
            'Content-Type': 'application/json',
            ...options.headers,
            'Authorization': `Bearer ${storedToken}`
          };

          try {
            const retryResponse = await fetch(`${API_BASE_URL}${endpoint}`, {
              ...options,
              headers: retryHeaders,
            });

            if (retryResponse.ok) {
              // Retry was successful
              console.log('Retry request succeeded');
              if (retryResponse.status === 204) {
                console.log('API response: 204 No Content');
                return undefined as T;
              }

              const result = await retryResponse.json();
              console.log('API response data:', result);
              return result;
            } else {
              // Even the retry failed, proceed with error handling
              console.log('Retry request also failed');
            }
          } catch (retryError) {
            console.error('Retry request failed:', retryError);
          }
        }

        // Clear the token to prevent repeated 401 errors
        this.token = null;
        localStorage.removeItem('auth_token');

        // Instead of throwing, return a special error that can be handled gracefully
        const errorDetail = response.statusText;
        throw new Error(`Unauthorized: ${errorDetail}`);
      }

      let errorMessage = 'An error occurred';
      try {
        const error: ApiError = await response.json();
        console.log('API error response:', error);
        errorMessage = error.detail || errorMessage;
      } catch {
        // If response is not JSON, use status text
        errorMessage = response.statusText || errorMessage;
        console.log('Non-JSON error response:', response.statusText);
      }
      throw new Error(errorMessage);
    }

    // Handle 204 No Content
    if (response.status === 204) {
      console.log('API response: 204 No Content');
      return undefined as T;
    }

    const result = await response.json();
    console.log('API response data:', result);
    return result;
  }

  // Auth endpoints
  async signup(data: SignupRequest): Promise<AuthResponse> {
    return this.request<AuthResponse>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async signin(data: SigninRequest): Promise<AuthResponse> {
    return this.request<AuthResponse>('/auth/signin', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async signout(): Promise<void> {
    return this.request('/auth/signout', {
      method: 'POST',
    });
  }

  async getMe(): Promise<{ id: string; email: string; created_at: string }> {
    return this.request('/auth/me');
  }

  // Todo endpoints
  async listTodos(userId?: string): Promise<TodoListResponse> {
    // Build URL with optional user_id query parameter for guest user consistency
    let url = '/todos';
    if (userId) {
      const separator = url.includes('?') ? '&' : '?';
      url += `${separator}user_id=${encodeURIComponent(userId)}`;
    }
    return this.request<TodoListResponse>(url);
  }

  async getTodo(id: string): Promise<Todo> {
    return this.request<Todo>(`/todos/${id}`);
  }

  async createTodo(data: CreateTodoRequest): Promise<Todo> {
    return this.request<Todo>('/todos', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateTodo(id: string, data: UpdateTodoRequest): Promise<Todo> {
    return this.request<Todo>(`/todos/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteTodo(id: string): Promise<void> {
    return this.request(`/todos/${id}`, {
      method: 'DELETE',
    });
  }

  async toggleTodo(id: string): Promise<ToggleCompleteResponse> {
    return this.request<ToggleCompleteResponse>(`/todos/${id}/toggle`, {
      method: 'PATCH',
    });
  }

  // Chat endpoints
  async chat(message: string, conversation_id?: string): Promise<ChatResponse> {
    return this.request<ChatResponse>('/api/v1/chat/', {
      method: 'POST',
      body: JSON.stringify({
        message,
        conversation_id
      }),
    });
  }
}

export const api = new ApiClient();
