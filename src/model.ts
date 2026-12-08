export type MediaItem = {
  url: string;
  type: string;
  cover?: string;
  name?: string;
};
export type Work = {
  id: string;
  title: string;
  category: string;
  role: string;
  description: string;
  cover: string;
  media: string;
  type: string;
  items?: MediaItem[];
  coverStyle?: 'auto' | 'single' | 'collage';
  published?: string;
  projectId?: string;
};

export function getWorkItems(w: Work | any): MediaItem[] {
  if (Array.isArray(w?.items) && w.items.length > 0) return w.items;
  if (w?.media) {
    return [{ url: w.media, type: w.type || 'image/jpeg', cover: w.cover || '' }];
  }
  return [];
}
export type Shot = {
  id: string;
  title: string;
  image: string;
  size: string;
  motion: string;
  seconds: number;
  note: string;
};
export type Project = {
  id: string;
  title: string;
  synopsis: string;
  stage: string;
  cover: string;
  shots: Shot[];
};
export type Resource = {
  id: string;
  title: string;
  kind: string;
  url: string;
  note: string;
  projectId: string;
  media?: string;
  type?: string;
};
export type Data = { works: Work[]; projects: Project[]; resources: Resource[] };

export const newId = () =>
  globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36);

export const empty: Data = { works: [], projects: [], resources: [] };

export const demo: Data = {
  works: [
    {
      id: 'coast',
      title: '海岸线以南',
      category: '短片',
      role: '导演',
      description: '沿着海岸线，记录风、潮汐与生活。',
      cover: '/media/coast.jpg',
      media: '/media/coast.jpg',
      type: 'image/jpeg',
    },
    {
      id: 'city',
      title: '夜行者',
      category: '短片',
      role: '摄影',
      description: '雨夜中，一段与城市的对话。',
      cover: '/media/city.jpg',
      media: '/media/city.jpg',
      type: 'image/jpeg',
    },
    {
      id: 'forest',
      title: '山间来信',
      category: '摄影',
      role: '摄影系列 · 12张',
      description: '在山间等待一封来自雾的信。',
      cover: '/media/forest.jpg',
      media: '/media/forest.jpg',
      type: 'image/jpeg',
    },
    {
      id: 'interior',
      title: '日常切片',
      category: '系列',
      role: '视觉随笔 · 02:18',
      description: '留住日常生活里的光。',
      cover: '/media/interior.jpg',
      media: '/media/interior.jpg',
      type: 'image/jpeg',
    },
  ],
  projects: [
    {
      id: 'rain',
      title: '雨停之前',
      synopsis: '末班车离开后，她在熟悉的街口，遇见了多年未见的人。',
      stage: '分镜',
      cover: '/media/city.jpg',
      shots: [
        {
          id: 's1',
          title: '雨夜街口',
          image: '/media/city.jpg',
          size: '远景',
          motion: '固定镜头',
          seconds: 4,
          note: '她走入雨幕，停在街口。',
        },
        {
          id: 's2',
          title: '光落在房间',
          image: '/media/interior.jpg',
          size: '中景',
          motion: '缓慢推进',
          seconds: 6,
          note: '光线渐渐穿过窗帘。',
        },
      ],
    },
  ],
  resources: [],
};

export function safeGetSession(key: string): string | null {
  try {
    return globalThis.sessionStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function safeSetSession(key: string, value: string): void {
  try {
    globalThis.sessionStorage?.setItem(key, value);
  } catch {}
}

export function safeGetLocal(key: string): string | null {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function safeSetLocal(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {}
}

export function safeRemoveLocal(key: string): void {
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {}
}

let memoryToken = safeGetLocal('bezalel-token') || '';
let memoryMediaToken = safeGetLocal('bezalel-mt') || '';

export function setAuthTokens(token?: string | null, mediaToken?: string | null): void {
  if (typeof token === 'string' && token) {
    memoryToken = token;
    safeSetLocal('bezalel-token', token);
  }
  if (typeof mediaToken === 'string') {
    memoryMediaToken = mediaToken;
    if (mediaToken) safeSetLocal('bezalel-mt', mediaToken);
    else safeRemoveLocal('bezalel-mt');
  }
}

export function clearAuthTokens(): void {
  memoryToken = '';
  memoryMediaToken = '';
  safeRemoveLocal('bezalel-token');
  safeRemoveLocal('bezalel-mt');
}

export class ApiError extends Error {
  status: number;
  payload: any;
  constructor(message: string, status: number, payload?: any) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

const extMimeMap: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  '3gp': 'video/3gpp',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
};

export function inferFileMime(file: File): string {
  let t = (file.type || '').split(';')[0].trim().toLowerCase();
  if (t === 'image/jpg') return 'image/jpeg';
  if (t === 'audio/x-m4a' || t === 'audio/m4a') return 'audio/mp4';
  if (t === 'audio/mp3') return 'audio/mpeg';
  if (t === 'audio/x-wav') return 'audio/wav';
  if (t === 'video/x-m4v') return 'video/mp4';
  if (t && t !== 'application/octet-stream') return t;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return extMimeMap[ext] || 'application/octet-stream';
}

let resolvedApiBase = '';

function getCandidateApiBases(): string[] {
  if (resolvedApiBase) return [resolvedApiBase];
  if (typeof window === 'undefined') return [''];
  if (window.location.protocol === 'file:') {
    return ['http://127.0.0.1:4177', 'http://localhost:4177'];
  }
  const host = window.location.hostname;
  const port = window.location.port;
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  if (isLoopback && port && port !== '4177') {
    return ['', `http://${host}:4177`, 'http://127.0.0.1:4177'];
  }
  return [''];
}

export function resolveBackendUrl(path: string): string {
  if (!path || /^https?:\/\//i.test(path)) return path;
  let out = path;
  if (out.startsWith('/api/file/') && memoryMediaToken && !out.includes('mt=')) {
    const hashIdx = out.indexOf('#');
    const basePart = hashIdx >= 0 ? out.slice(0, hashIdx) : out;
    const hashPart = hashIdx >= 0 ? out.slice(hashIdx) : '';
    out = basePart + (basePart.includes('?') ? '&' : '?') + 'mt=' + encodeURIComponent(memoryMediaToken) + hashPart;
  }
  if (resolvedApiBase && out.startsWith('/api/')) return resolvedApiBase + out;
  return out;
}

export async function api(path: string, options: RequestInit = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  if (options.body && typeof options.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', 'Bearer ' + memoryToken);
  }
  const bases = getCandidateApiBases();
  let lastError: any = null;

  for (let i = 0; i < bases.length; i++) {
    const base = bases[i];
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(base + '/api/' + path, {
        ...options,
        method,
        headers,
        credentials: base ? 'include' : 'same-origin',
        signal: options.signal || controller.signal,
      });
      const text = await res.text();
      let data: any = null;
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        lastError = new ApiError(res.ok ? '服务返回格式异常' : '服务暂时不可用，请确认后端已启动', res.status);
        continue;
      }
      resolvedApiBase = base;
      if (!res.ok) {
        throw new ApiError(data?.error || '请求失败，请稍后重试', res.status, data);
      }
      return data;
    } catch (err: any) {
      if (err instanceof ApiError) throw err;
      lastError =
        err?.name === 'AbortError'
          ? new Error('连接服务器超时，请检查网络或刷新重试')
          : new Error('无法连接工作室服务，请检查网络后重试');
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError || new Error('无法连接工作室服务，请检查网络后重试');
}

export function upload(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<{ url: string; type: string }> {
  if (file.size > 1024 * 1024 * 1024) {
    return Promise.reject(new Error('文件不能超过1GB'));
  }
  if (file.size === 0) {
    return Promise.reject(new Error('所选文件为空，请重新选择'));
  }
  const mime = inferFileMime(file);
  const endpoint = (resolvedApiBase || '') + '/api/upload';
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', mime);
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'media'));
    if (memoryToken) {
      xhr.setRequestHeader('Authorization', 'Bearer ' + memoryToken);
    }
    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
        }
      };
    }
    xhr.onload = () => {
      let payload: any = null;
      try {
        payload = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch {
        reject(new Error('上传响应异常，请重试'));
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve(payload);
      } else {
        reject(new ApiError(payload?.error || '上传失败，请检查文件格式后重试', xhr.status, payload));
      }
    };
    xhr.onerror = () => reject(new Error('上传中断，请检查网络连接后重试'));
    xhr.ontimeout = () => reject(new Error('上传超时，请重试'));
    xhr.send(file);
  });
}

export function extractVideoCoverFile(videoFile: File): Promise<File | null> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') return resolve(null);
    const objectUrl = URL.createObjectURL(videoFile);
    const video = document.createElement('video');
    let settled = false;
    const finish = (result: File | null) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objectUrl);
      video.removeAttribute('src');
      video.load();
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), 4000);
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadeddata = () => {
      try {
        video.currentTime = Math.min(0.2, (video.duration || 0) * 0.1);
      } catch {
        clearTimeout(timer);
        finish(null);
      }
    };
    video.onseeked = () => {
      clearTimeout(timer);
      try {
        const w = video.videoWidth || 640;
        const h = video.videoHeight || 360;
        const scale = Math.min(1, 960 / Math.max(w, h));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return finish(null);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) return finish(null);
            finish(new File([blob], 'video-cover.jpg', { type: 'image/jpeg' }));
          },
          'image/jpeg',
          0.85,
        );
      } catch {
        finish(null);
      }
    };
    video.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    video.src = objectUrl;
  });
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
