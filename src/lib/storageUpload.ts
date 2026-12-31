import { auth } from './firebase';

export interface LaptopVideoUploadProgress {
  percent: number;
  loaded: number;
  total: number;
  stage: 'uploading';
}

export interface LaptopVideoUploadResult {
  url: string;
  sizeBytes: number;
  storagePath: string;
}

export type FirebaseVideoUploadProgress = LaptopVideoUploadProgress;
export type FirebaseVideoUploadResult = LaptopVideoUploadResult;

export class FirebaseStorageSetupError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'FirebaseStorageSetupError';
    this.code = code;
  }
}

export function isFirebaseStorageConfigError(_err: unknown): boolean {
  return false;
}

function sendXhrChunk(params: {
  url: string;
  headers: Record<string, string>;
  body: Blob;
  signal?: AbortSignal;
  onProgress?: (loaded: number) => void;
}): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    if (params.signal?.aborted) {
      reject(new Error('Upload cancelled.'));
      return;
    }
    const xhr = new XMLHttpRequest();
    xhr.open('POST', params.url, true);
    xhr.withCredentials = true;
    for (const [k, v] of Object.entries(params.headers)) {
      xhr.setRequestHeader(k, v);
    }
    xhr.timeout = 5 * 60 * 1000;
    const onAbort = () => xhr.abort();
    params.signal?.addEventListener('abort', onAbort, { once: true });
    const cleanup = () => params.signal?.removeEventListener('abort', onAbort);

    xhr.upload.onprogress = (ev) => {
      if (params.onProgress) params.onProgress(ev.loaded);
    };
    xhr.onload = () => {
      cleanup();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
      } catch {
        // Empty
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(parsed);
      else reject(new Error(typeof parsed.error === 'string' ? parsed.error : `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => {
      cleanup();
      reject(new Error('Network error during video upload.'));
    };
    xhr.ontimeout = () => {
      cleanup();
      reject(new Error('Video upload timed out.'));
    };
    xhr.onabort = () => {
      cleanup();
      reject(new Error('Upload cancelled.'));
    };
    xhr.send(params.body);
  });
}

/**
 * Uploads a video file directly to the Laptop Database Server's local disk media folder
 * using chunked streaming with live progress and cancellation support.
 */
export async function uploadVideoToFirebaseStorage(
  file: Blob,
  mime: string,
  options?: {
    folder?: 'videos' | 'showcase';
    onProgress?: (progress: LaptopVideoUploadProgress) => void;
    signal?: AbortSignal;
  }
): Promise<LaptopVideoUploadResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google to upload videos.');
  }
  const normalizedMime = (mime || 'video/mp4').toLowerCase().trim();
  if (!normalizedMime.startsWith('video/')) {
    throw new Error('Only video files can be uploaded.');
  }

  const token = await user.getIdToken();
  const authHeader: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

  const initResp = await fetch('/api/social/upload/init', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...authHeader },
    body: JSON.stringify({ mimeType: normalizedMime, totalSize: file.size }),
    signal: options?.signal,
  });
  const initData = (await initResp.json().catch(() => ({}))) as {
    uploadId?: string;
    chunkSize?: number;
    error?: string;
  };
  if (!initResp.ok || !initData.uploadId) {
    throw new Error(initData.error || 'Could not initialize video upload.');
  }

  const chunkSize = Math.min(Math.max(initData.chunkSize || 4 * 1024 * 1024, 512 * 1024), 4 * 1024 * 1024);
  let offset = 0;

  while (offset < file.size) {
    if (options?.signal?.aborted) throw new Error('Upload cancelled.');
    const end = Math.min(offset + chunkSize, file.size);
    const slice = file.slice(offset, end);
    const chunkToken = await user.getIdToken().catch(() => token);
    await sendXhrChunk({
      url: '/api/social/upload/chunk',
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-upload-id': initData.uploadId,
        'x-chunk-offset': String(offset),
        ...(chunkToken ? { Authorization: `Bearer ${chunkToken}` } : {}),
      },
      body: slice,
      signal: options?.signal,
      onProgress: (loadedInChunk) => {
        if (!options?.onProgress) return;
        const overall = Math.min(file.size, offset + loadedInChunk);
        options.onProgress({
          percent: Math.min(98, Math.round((overall / Math.max(1, file.size)) * 100)),
          loaded: overall,
          total: file.size,
          stage: 'uploading',
        });
      },
    });
    offset = end;
  }

  const finalToken = await user.getIdToken().catch(() => token);
  const compResp = await fetch('/api/social/upload/complete', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(finalToken ? { Authorization: `Bearer ${finalToken}` } : {}),
    },
    body: JSON.stringify({ uploadId: initData.uploadId }),
    signal: options?.signal,
  });
  const compData = (await compResp.json().catch(() => ({}))) as {
    status?: 'processing' | 'ready';
    jobId?: string;
    url?: string;
    sizeBytes?: number;
    error?: string;
  };
  if (!compResp.ok) {
    throw new Error(compData.error || 'Could not finalize video upload.');
  }

  if (compData.url) {
    options?.onProgress?.({ percent: 100, loaded: file.size, total: file.size, stage: 'uploading' });
    return {
      url: compData.url,
      sizeBytes: compData.sizeBytes ?? file.size,
      storagePath: compData.url,
    };
  }

  if (compData.status === 'processing' && compData.jobId) {
    const deadline = Date.now() + 15 * 60 * 1000;
    while (Date.now() < deadline) {
      if (options?.signal?.aborted) throw new Error('Upload cancelled.');
      await new Promise((r) => setTimeout(r, 1200));
      const statusToken = await user.getIdToken().catch(() => token);
      const statusResp = await fetch(
        `/api/social/upload/status/${encodeURIComponent(compData.jobId)}`,
        {
          credentials: 'include',
          headers: statusToken ? { Authorization: `Bearer ${statusToken}` } : undefined,
          signal: options?.signal,
        }
      );
      const statusData = (await statusResp.json().catch(() => ({}))) as {
        status?: 'processing' | 'ready' | 'failed';
        url?: string;
        sizeBytes?: number;
        error?: string;
      };
      if (statusData.status === 'ready' && statusData.url) {
        options?.onProgress?.({ percent: 100, loaded: file.size, total: file.size, stage: 'uploading' });
        return {
          url: statusData.url,
          sizeBytes: statusData.sizeBytes ?? file.size,
          storagePath: statusData.url,
        };
      }
      if (statusData.status === 'failed') {
        throw new Error(statusData.error || 'Video processing failed.');
      }
    }
    throw new Error('Video optimization timed out.');
  }

  throw new Error('Could not complete video upload.');
}

export const RECOMMENDED_STORAGE_RULES = 'Managed locally by Laptop Database Server (<LAPTOP_DB_DIR>/media).';

export type LiveStorageRulesStatus = 'verified' | 'unpublished' | 'error';

export async function verifyFirebaseStorageRulesLive(): Promise<LiveStorageRulesStatus> {
  try {
    const resp = await fetch('/api/social/storage-status', { credentials: 'include', cache: 'no-store' });
    if (!resp.ok) return 'error';
    const data = (await resp.json()) as { persistent?: boolean };
    return data.persistent ? 'verified' : 'unpublished';
  } catch {
    return 'error';
  }
}
