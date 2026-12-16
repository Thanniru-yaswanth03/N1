import { HealthCheckData } from '@n1/shared';
import { resolvePublicApiUrl } from './env';
import { ApiJsonEnvelope, executeApiFetch, safeReadJson } from './network-error';

function getApiBaseUrl(): string {
  return resolvePublicApiUrl();
}

export class ApiError extends Error {
  code: string;
  statusCode?: number;
  details?: Array<{ field?: string; issue: string }>;

  constructor(
    message: string,
    code = 'API_ERROR',
    details?: Array<{ field?: string; issue: string }>,
    statusCode?: number
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export interface CreateDropApiResponse {
  success: boolean;
  code: string;
  redirectUrl: string;
  shareUrl: string;
  expiresAt: string;
  deletionToken: string;
  ownerDeletionToken: string;
  dropType?: string;
  fileCount?: number;
  totalSizeBytes?: number;
  burnAfterReading?: boolean;
  isPasswordProtected?: boolean;
  viewLimit?: number | null;
  data?: unknown;
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${getApiBaseUrl()}${endpoint}`;
  const headers = new Headers(options.headers || {});

  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }

  const response = await executeApiFetch(
    url,
    {
      ...options,
      headers,
    },
    'N1 API',
    (msg, code) => new ApiError(msg, code, undefined, 0)
  );

  const json = await safeReadJson<ApiJsonEnvelope<T>>(response);

  if (!response.ok || !json?.success) {
    const error = json?.error;
    throw new ApiError(
      error?.message || `HTTP ${response.status} - Request failed`,
      error?.code || `HTTP_${response.status}`,
      error?.details,
      response.status
    );
  }

  return (json.data ?? json) as T;
}

export const apiClient = {
  /**
   * Returns base URL for the API.
   */
  getApiBaseUrl(): string {
    return getApiBaseUrl();
  },

  /**
   * Fetches backend health diagnostics.
   */
  async getHealth(): Promise<HealthCheckData> {
    return request<HealthCheckData>('/health');
  },

  /**
   * Submits a new file or text Drop to POST /api/drop with real-time upload progress tracking.
   */
  async createDrop(
    payload: FormData | Record<string, unknown>,
    onProgress?: (percent: number) => void
  ): Promise<CreateDropApiResponse> {
    const isFormData = typeof FormData !== 'undefined' && payload instanceof FormData;

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${getApiBaseUrl()}/api/drop`);

      if (onProgress && xhr.upload) {
        xhr.upload.onprogress = event => {
          if (event.lengthComputable && event.total > 0) {
            const percent = Math.min(100, Math.round((event.loaded / event.total) * 100));
            onProgress(percent);
          }
        };
      }

      xhr.onload = () => {
        let json: {
          success?: boolean;
          error?: {
            message?: string;
            code?: string;
            details?: Array<{ field?: string; issue: string }>;
          };
          [key: string]: unknown;
        } | null = null;

        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          // ignore non-json response
        }

        if (xhr.status >= 200 && xhr.status < 300 && json?.['success']) {
          resolve(json as unknown as CreateDropApiResponse);
        } else {
          const errObj = json?.error;
          const msg = errObj?.message || `HTTP ${xhr.status} - Drop creation failed.`;
          const code = errObj?.code || `HTTP_${xhr.status}`;
          reject(new ApiError(msg, code, errObj?.details));
        }
      };

      xhr.onerror = () => {
        reject(
          new ApiError(
            'Network connection failed. Could not reach N1 API server.',
            'NETWORK_ERROR'
          )
        );
      };

      xhr.ontimeout = () => {
        reject(new ApiError('Upload timed out. Please try again.', 'TIMEOUT_ERROR'));
      };

      if (isFormData) {
        xhr.send(payload as FormData);
      } else {
        xhr.setRequestHeader('Content-Type', 'application/json');
        xhr.send(JSON.stringify(payload));
      }
    });
  },

  /**
   * Deletes a Drop using the owner deletion token.
   */
  async deleteDrop(code: string, deletionToken: string): Promise<boolean> {
    const res = await executeApiFetch(
      `${getApiBaseUrl()}/api/drop/${code}`,
      {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-deletion-token': deletionToken,
        },
        body: JSON.stringify({ deletionToken }),
      },
      'N1 Drop API',
      (msg, errCode) => new ApiError(msg, errCode, undefined, 0)
    );

    const json = await safeReadJson<ApiJsonEnvelope<Record<string, unknown>>>(res);
    if (!res.ok || !json?.success || !json.data) {
      throw new ApiError(
        json?.error?.message || 'Failed to delete drop',
        json?.error?.code || 'DELETE_FAILED',
        undefined,
        res.status
      );
    }
    return true;
  },

  /**
   * Retrieves safe public metadata for a Drop without consuming views.
   */
  async getDropMetadata(code: string): Promise<Record<string, unknown>> {
    const res = await executeApiFetch(
      `${getApiBaseUrl()}/api/drop/${code}/meta`,
      {
        headers: { Accept: 'application/json' },
      },
      'N1 Drop API',
      (msg, errCode) => new ApiError(msg, errCode, undefined, 0)
    );
    const json = await safeReadJson<ApiJsonEnvelope<Record<string, unknown>>>(res);
    if (!res.ok || !json?.success || !json.data) {
      throw new ApiError(
        json?.error?.message || 'Failed to fetch drop metadata',
        json?.error?.code || 'FETCH_ERROR',
        undefined,
        res.status
      );
    }
    return json.data;
  },
};

