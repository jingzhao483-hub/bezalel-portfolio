import { useState, useEffect, useRef } from 'react';
import { MobileScroll, KeyboardInput, KeyboardTextarea, useKeyboard, useKeyboardInsets } from './mobile';
import {
  ArchiveIcon,
  VideoIcon,
  PersonIcon,
  PlusIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  UploadIcon,
  Share1Icon,
  Pencil1Icon,
  TrashIcon,
  Cross2Icon,
  CheckIcon,
  ImageIcon,
  SpeakerLoudIcon,
  BookmarkIcon,
  ExitIcon,
  CopyIcon,
  ExternalLinkIcon,
  MobileIcon,
  MagnifyingGlassIcon,
  GearIcon,
  ChevronRightIcon,
} from '@radix-ui/react-icons';
import {
  demo,
  empty,
  newId,
  upload,
  resolveBackendUrl,
  clearAuthTokens,
  extractVideoCoverFile,
  copyTextToClipboard,
  safeGetSession,
  safeSetSession,
  safeGetLocal,
  safeSetLocal,
  safeRemoveLocal,
  getWorkItems,
  type Data,
  type Work,
  type MediaItem,
  type Project,
} from './model';
import { encodeQrMatrix, buildQrSvgPath } from './qr';
import './prototype.css';

type User = {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  tagline?: string;
  bio?: string;
  contact?: string;
};

const ADMIN_EMAIL = (import.meta.env.VITE_ADMIN_EMAIL || '1101382130@qq.com').trim().toLowerCase();
const ADMIN_PASSWORD = import.meta.env.VITE_ADMIN_PASSWORD || 'bezalel2026';
const ADMIN_SYNC_CODE = (import.meta.env.VITE_ADMIN_SYNC_CODE || '888888').trim();
const ADMIN_SESSION_KEY = 'bezalel-admin-session';
const ADMIN_PROFILE_KEY = 'bezalel-owner-profile';
const ADMIN_DATA_KEY = 'bezalel-studio-data';

const DEFAULT_OWNER_USER: User = {
  id: 'owner',
  name: '石头影像',
  email: ADMIN_EMAIL,
  avatar: '/media/avatar.jpg',
  tagline: '独立影像创作者 · 导演 / 摄影 / 剪辑',
  bio: '用影像记录现场，也记录正在发生的故事。',
  contact: '',
};

function loadLocalOwnerProfile(): User {
  const raw = safeGetLocal(ADMIN_PROFILE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && typeof parsed.name === 'string') {
        return { ...DEFAULT_OWNER_USER, ...parsed, email: ADMIN_EMAIL };
      }
    } catch {}
  }
  return { ...DEFAULT_OWNER_USER };
}

function loadLocalStudioState(): { data: Data; version: number } {
  const raw = safeGetLocal(ADMIN_DATA_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.data && Array.isArray(parsed.data.works)) {
        return {
          data: {
            works: parsed.data.works,
            projects: Array.isArray(parsed.data.projects) ? parsed.data.projects : [],
            resources: Array.isArray(parsed.data.resources) ? parsed.data.resources : [],
          },
          version: typeof parsed.version === 'number' ? parsed.version : 1,
        };
      }
    } catch {}
  }
  return { data: demo, version: 1 };
}

const stages = ['梗概', '分镜', '剪辑', '发布'];
const exhibitionViews = ['推荐', '精选', '短片', '摄影', '系列', '项目'] as const;
type ExhibitionView = (typeof exhibitionViews)[number];
const themes = [
  { id: 'mist-blue', name: '晴空雾蓝', swatch: 'linear-gradient(135deg, #dfeaf4, #b5cbe0)' },
  { id: 'warm-ivory', name: '素宣暖白', swatch: 'linear-gradient(135deg, #f8f6f1, #e4ded3)' },
  { id: 'deep-slate', name: '深海暗夜', swatch: 'linear-gradient(135deg, #2b4257, #14202d)' },
] as const;
type ThemeId = (typeof themes)[number]['id'];

function QrCodeView({ value }: { value: string }) {
  if (!value) return null;
  const matrix = encodeQrMatrix(value);
  if (!matrix) return null;
  const { size, d } = buildQrSvgPath(matrix);
  return (
    <div className="qr-card">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="手机扫码打开">
        <rect width={size} height={size} fill="#ffffff" rx="2" />
        <path d={d} fill="#101416" />
      </svg>
    </div>
  );
}

function MediaGalleryViewer({ work }: { work: Work | any }) {
  const items = getWorkItems(work);
  const [index, setIndex] = useState(0);
  const swipeRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setIndex(0);
  }, [work?.id, items.length]);

  if (!items.length) return null;
  const safeIndex = Math.min(index, items.length - 1);
  const current = items[safeIndex];
  const hasMany = items.length > 1;

  const prev = () => setIndex((i) => (i > 0 ? i - 1 : items.length - 1));
  const next = () => setIndex((i) => (i < items.length - 1 ? i + 1 : 0));

  const renderItem = (item: MediaItem) => {
    const src = resolveBackendUrl(item.url);
    const poster = item.cover ? resolveBackendUrl(item.cover) : work.cover ? resolveBackendUrl(work.cover) : undefined;
    if (item.type?.startsWith('video/')) {
      return <video key={src} controls playsInline preload="metadata" src={src} poster={poster} />;
    }
    if (item.type?.startsWith('audio/')) {
      return <audio key={src} controls preload="metadata" src={src} />;
    }
    return <img key={src} src={src} alt={work.title || '作品'} />;
  };

  return (
    <div className="gallery-viewer">
      <div
        className="gallery-stage"
        onTouchStart={(e) => {
          if (!hasMany || e.touches.length !== 1) return;
          swipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }}
        onTouchEnd={(e) => {
          if (!hasMany || !swipeRef.current || !e.changedTouches.length) return;
          const dx = e.changedTouches[0].clientX - swipeRef.current.x;
          const dy = e.changedTouches[0].clientY - swipeRef.current.y;
          swipeRef.current = null;
          if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            if (dx < 0) next();
            else prev();
          }
        }}
      >
        {renderItem(current)}
        {hasMany && (
          <>
            <button type="button" className="gallery-nav prev" aria-label="上一张" onClick={prev}>
              <ArrowLeftIcon />
            </button>
            <button type="button" className="gallery-nav next" aria-label="下一张" onClick={next}>
              <ArrowRightIcon />
            </button>
            <span className="gallery-counter">
              {safeIndex + 1} / {items.length}
            </span>
          </>
        )}
      </div>
      {hasMany && (
        <div className="gallery-thumbs" role="tablist" aria-label="作品画廊缩略图">
          {items.map((it, idx) => {
            const thumbUrl = it.type?.startsWith('image/')
              ? resolveBackendUrl(it.url)
              : it.cover
                ? resolveBackendUrl(it.cover)
                : '';
            return (
              <button
                key={it.url + idx}
                type="button"
                role="tab"
                aria-selected={idx === safeIndex}
                className={'gallery-thumb' + (idx === safeIndex ? ' active' : '')}
                onClick={() => setIndex(idx)}
              >
                {thumbUrl ? (
                  <img src={thumbUrl} alt={`第 ${idx + 1} 项`} loading="lazy" />
                ) : (
                  <span className="thumb-video-icon">
                    <VideoIcon />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Prototype() {
  const keyboard = useKeyboard();
  const insets = useKeyboardInsets();
  return (
    <Studio
      mobile
      keyboardInset={insets.isKeyboardVisible ? insets.bottomInset : 0}
      keyboardVisible={insets.isKeyboardVisible}
      onNavigate={() => keyboard.hide()}
    />
  );
}

export function Studio({
  mobile = false,
  keyboardInset = 0,
  keyboardVisible = false,
  onNavigate = () => {},
}: {
  mobile?: boolean;
  keyboardInset?: number;
  keyboardVisible?: boolean;
  onNavigate?: () => void;
}) {
  const initialPublicId =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('public') : null;
  const initialWorkParam =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('work') : null;

  const [viewFilter, setViewFilter] = useState<ExhibitionView>('推荐');
  const [sideDrawer, setSideDrawer] = useState<'none' | 'settings' | 'mine'>('none');
  const [searchOpen, setSearchOpen] = useState(false);
  const [data, setData] = useState<Data>(empty);
  const [user, setUser] = useState<User | null>(null);
  const [ownerProfile, setOwnerProfile] = useState<Omit<User, 'email'> | null>(null);
  const [publicOrigin, setPublicOrigin] = useState<string | null>(null);
  const [lanOrigin, setLanOrigin] = useState<string | null>(null);
  const [mpSchemeConfigured, setMpSchemeConfigured] = useState(false);
  const [quickInfo, setQuickInfo] = useState<{ code: string; magicUrl: string } | null>(null);
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadState, setUploadState] = useState<{ key: string; percent: number; fileName: string } | null>(null);
  const [toast, setToast] = useState('');
  const [worksLayout, setWorksLayout] = useState<'grid' | 'cinema'>('grid');
  const [search, setSearch] = useState('');
  const [theme, setTheme] = useState<ThemeId>(() => {
    const saved = safeGetLocal('bezalel-theme');
    return saved === 'warm-ivory' || saved === 'deep-slate' ? saved : 'mist-blue';
  });
  const [workId, setWorkId] = useState<string | null>(initialWorkParam);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [stage, setStage] = useState('梗概');
  const [modal, setModal] = useState<string | null>(null);
  const [draft, setDraft] = useState<any>({});
  const [authMode, setAuthMode] = useState<'login' | 'code'>('login');
  const [authError, setAuthError] = useState('');
  const [library, setLibrary] = useState('灵感');
  const [publicWork, setPublicWork] = useState<any>(null);
  const [publicError, setPublicError] = useState('');

  const isOwner = Boolean(user);
  const isPublicMode = Boolean(initialPublicId || publicWork || publicError);
  const work = workId ? data.works.find((w) => w.id === workId) || null : null;
  const project = projectId ? data.projects.find((p) => p.id === projectId) || null : null;

  const [intro, setIntro] = useState(() => !safeGetSession('bezalel-visited') && !initialPublicId && !initialWorkParam);
  const [motion, setMotion] = useState(() => safeGetLocal('bezalel-motion') !== 'off');

  const toastTimerRef = useRef<number | null>(null);
  const pendingIntentRef = useRef<'upload-work' | null>(null);
  const formOpen = useRef(false);
  formOpen.current = !!modal;

  const notify = (text: string) => {
    setToast(text);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(''), 4200);
  };

  useEffect(() => {
    document.title = 'Bezalel';
    if (!intro) return;
    safeSetSession('bezalel-visited', '1');
    const t = window.setTimeout(() => setIntro(false), 1650);
    return () => window.clearTimeout(t);
  }, [intro]);

  const refresh = async () => {
    const savedProfile = loadLocalOwnerProfile();
    const savedState = loadLocalStudioState();
    setOwnerProfile(savedProfile);
    setData(savedState.data);
    setVersion(savedState.version);
    if (safeGetLocal(ADMIN_SESSION_KEY) === '1') {
      setUser(savedProfile);
    }
  };

  useEffect(() => {
    setPublicOrigin(null);
    setLanOrigin(null);
    setMpSchemeConfigured(false);

    const savedProfile = loadLocalOwnerProfile();
    const savedState = loadLocalStudioState();
    setOwnerProfile(savedProfile);
    setData(savedState.data);
    setVersion(savedState.version);

    const url = new URL(location.href);
    if (url.searchParams.get('login') === 'retry') {
      setModal('auth');
      notify('验证未完成，请使用主理人邮箱密码或同步码登录');
      url.searchParams.delete('login');
      history.replaceState(null, '', url);
    }

    const quickCode = url.searchParams.get('quick');
    if (quickCode) {
      url.searchParams.delete('quick');
      history.replaceState(null, '', url);
      if (quickCode.trim() === ADMIN_SYNC_CODE) {
        safeSetLocal(ADMIN_SESSION_KEY, '1');
        setUser(savedProfile);
        notify(`已进入「${savedProfile.name}」主理人管理模式`);
      } else {
        notify('同步码无效或已过期，已进入访客浏览模式');
      }
      setLoaded(true);
      return;
    }

    if (safeGetLocal(ADMIN_SESSION_KEY) === '1') {
      setUser(savedProfile);
    }

    if (initialPublicId) {
      const matched = savedState.data.works.find(
        (w) =>
          w.id === initialPublicId ||
          `${savedProfile.id}-${w.id}` === initialPublicId ||
          initialPublicId.endsWith('-' + w.id),
      );
      if (matched) {
        setPublicWork({ ...matched, author: savedProfile.name });
      } else {
        setPublicError('作品未公开或已撤回');
      }
      setLoaded(true);
      return;
    }

    setLoaded(true);
  }, []);

  const preferredMobileOrigin = () => {
    if (publicOrigin) return publicOrigin;
    const isLocalHost =
      location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.hostname === '[::1]';
    if (isLocalHost && lanOrigin) return lanOrigin;
    return location.protocol === 'file:' ? 'http://127.0.0.1:4177' : location.origin;
  };

  const buildShareUrls = (pubPath: string) => {
    const localBase = location.protocol === 'file:' ? 'http://127.0.0.1:4177' : location.origin;
    const primaryBase = preferredMobileOrigin();
    const primary = new URL(pubPath, primaryBase).href;
    const local = new URL(pubPath, localBase).href;
    return { primary, local, hasPublicTunnel: Boolean(publicOrigin), hasUpgrade: primary !== local };
  };

  const openConnectModal = () => {
    onNavigate();
    if (user) {
      setQuickInfo({
        code: ADMIN_SYNC_CODE,
        magicUrl: `${preferredMobileOrigin()}/?quick=${encodeURIComponent(ADMIN_SYNC_CODE)}`,
      });
    } else {
      setQuickInfo(null);
    }
    setModal('connect');
  };

  const jumpToView = (v: ExhibitionView) => {
    onNavigate();
    setViewFilter(v);
    setWorkId(null);
    setProjectId(null);
    setSideDrawer('none');
    setSearch('');
  };

  const open = (name: string, value: any = {}) => {
    onNavigate();
    setSideDrawer('none');
    if (name === 'auth') {
      setAuthMode('login');
      setAuthError('');
      setDraft({ name: '石头影像', email: '', password: '', code: '', ...value });
    } else {
      setDraft({ ...value });
    }
    setModal(name);
  };

  const openProfileEditor = () => {
    if (!requireLogin()) return;
    open('profile', {
      name: user?.name || '石头影像',
      avatar: user?.avatar || '/media/avatar.jpg',
      tagline: user?.tagline ?? '独立影像创作者 · 导演 / 摄影 / 剪辑',
      bio: user?.bio ?? '用影像记录现场，也记录正在发生的故事。',
      contact: user?.contact ?? '',
    });
  };

  const close = () => {
    onNavigate();
    pendingIntentRef.current = null;
    setAuthError('');
    setModal(null);
  };

  const requireLogin = (intent?: 'upload-work') => {
    if (!user) {
      pendingIntentRef.current = intent || null;
      open('auth');
      return false;
    }
    return true;
  };

  const commit = async (next: Data) => {
    const nextVersion = version + 1;
    safeSetLocal(ADMIN_DATA_KEY, JSON.stringify({ data: next, version: nextVersion }));
    setData(next);
    setVersion(nextVersion);
  };

  const perform = async (fn: () => Promise<void>) => {
    onNavigate();
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      notify((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveWork = () =>
    perform(async () => {
      if (!draft.title?.trim()) throw Error('请填写作品标题');
      const items: MediaItem[] =
        Array.isArray(draft.items) && draft.items.length > 0
          ? draft.items
          : draft.media
            ? [{ url: draft.media, type: draft.type || 'image/jpeg', cover: draft.cover || '' }]
            : [];
      if (items.length === 0) throw Error('请至少上传一张作品图片或一段视频');
      const first = items[0];
      const cover =
        draft.cover ||
        first.cover ||
        items.find((it) => it.type?.startsWith('image/'))?.url ||
        items.find((it) => it.cover)?.cover ||
        '';
      const w: Work = {
        id: draft.id || newId(),
        title: draft.title.trim(),
        category: draft.category || '短片',
        role: String(draft.role || '').trim(),
        description: String(draft.description || '').trim(),
        cover,
        media: first.url,
        type: first.type || 'image/jpeg',
        items,
        coverStyle: draft.coverStyle || 'auto',
        ...(draft.published ? { published: draft.published } : {}),
        ...(draft.projectId ? { projectId: draft.projectId } : {}),
      };
      const nextWorks = data.works.some((x) => x.id === w.id)
        ? data.works.map((x) => (x.id === w.id ? w : x))
        : [w, ...data.works];
      await commit({ ...data, works: nextWorks });
      setWorkId(w.id);
      close();
      notify(`作品已保存（共 ${items.length} 项媒体），点击「发布作品」即可分享`);
    });

  const deleteWork = (w: Work) =>
    perform(async () => {
      await commit({ ...data, works: data.works.filter((x) => x.id !== w.id) });
      if (workId === w.id) setWorkId(null);
      close();
      notify('作品已删除');
    });

  const saveProject = () =>
    perform(async () => {
      if (!draft.title?.trim()) throw Error('请填写项目名称');
      const p: Project = {
        ...draft,
        id: draft.id || newId(),
        title: draft.title.trim(),
        synopsis: String(draft.synopsis || ''),
        shots: draft.shots || [],
        stage: draft.stage || '梗概',
        cover: draft.cover || '',
      };
      const nextProjects = data.projects.some((x) => x.id === p.id)
        ? data.projects.map((x) => (x.id === p.id ? p : x))
        : [p, ...data.projects];
      await commit({ ...data, projects: nextProjects });
      setProjectId(p.id);
      setViewFilter('项目');
      close();
      notify('项目已保存');
    });

  const saveShot = () =>
    perform(async () => {
      if (!project || !draft.title?.trim()) throw Error('请填写镜头名称');
      if (!Number.isFinite(Number(draft.seconds)) || Number(draft.seconds) <= 0) throw Error('时长需大于0秒');
      const s = {
        ...draft,
        id: draft.id || newId(),
        title: draft.title.trim(),
        size: draft.size || '远景',
        motion: draft.motion || '固定镜头',
        seconds: Number(draft.seconds),
        image: draft.image || '',
        note: String(draft.note || ''),
      };
      const shots = project.shots.some((x) => x.id === s.id)
        ? project.shots.map((x) => (x.id === s.id ? s : x))
        : [...project.shots, s];
      await commit({
        ...data,
        projects: data.projects.map((p) => (p.id === project.id ? { ...p, shots, stage: '分镜' } : p)),
      });
      close();
      notify('分镜已保存');
    });

  const publish = (w: Work, withdraw = false) =>
    perform(async () => {
      if (!w.title || !w.media) {
        throw Error('作品标题或媒体文件不完整，请先完善后再发布');
      }
      const ownerId = user?.id || 'owner';
      const pubUrl = '/?public=' + encodeURIComponent(`${ownerId}-${w.id}`);
      const updatedWork: Work = { ...w };
      if (withdraw) {
        delete updatedWork.published;
      } else {
        updatedWork.published = pubUrl;
      }
      const nextWorks = data.works.map((item) => (item.id === w.id ? updatedWork : item));
      await commit({ ...data, works: nextWorks });
      setWorkId(w.id);
      if (withdraw) {
        close();
        notify('已撤回公开分享链接');
      } else {
        const urls = buildShareUrls(pubUrl);
        const copied = await copyTextToClipboard(urls.primary);
        open('share', {
          url: urls.primary,
          localUrl: urls.local,
          hasPublicTunnel: urls.hasPublicTunnel,
          hasUpgrade: urls.hasUpgrade,
          title: updatedWork.title,
        });
        notify(copied ? '作品已发布，分享链接已自动复制' : '作品已发布，可扫码或复制分享');
      }
    });

  const multiFileUpload = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!requireLogin()) return;
    const files = Array.from(fileList);
    perform(async () => {
      const uploadedItems: MediaItem[] = [];
      try {
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const label = files.length > 1 ? `${i + 1}/${files.length} · ${file.name}` : file.name;
          setUploadState({ key: 'media', percent: 0, fileName: label });
          const r = await upload(file, (percent) => setUploadState({ key: 'media', percent, fileName: label }));
          let autoCoverUrl = '';
          if (r.type.startsWith('video/')) {
            const thumbFile = await extractVideoCoverFile(file);
            if (thumbFile) {
              try {
                const coverRes = await upload(thumbFile);
                autoCoverUrl = coverRes.url;
              } catch {}
            }
          }
          uploadedItems.push({
            url: r.url,
            type: r.type,
            cover: r.type.startsWith('image/') ? r.url : autoCoverUrl,
            name: file.name,
          });
        }
        setDraft((d: any) => {
          const existing: MediaItem[] =
            Array.isArray(d.items) && d.items.length > 0
              ? d.items
              : d.media
                ? [{ url: d.media, type: d.type || 'image/jpeg', cover: d.cover || '' }]
                : [];
          const merged = [...existing, ...uploadedItems];
          const first = merged[0];
          const nextCover =
            d.cover ||
            first?.cover ||
            merged.find((it) => it.type?.startsWith('image/'))?.url ||
            '';
          return {
            ...d,
            items: merged,
            media: first?.url || d.media || '',
            type: first?.type || d.type || '',
            cover: nextCover,
            mediaName: `共 ${merged.length} 项媒体`,
          };
        });
        notify(`已上传 ${uploadedItems.length} 个文件，可继续追加或直接保存`);
      } finally {
        setUploadState(null);
      }
    });
  };

  const fileUpload = (file: File | undefined, key: string) => {
    if (!file) return;
    if (!requireLogin()) return;
    perform(async () => {
      setUploadState({ key, percent: 0, fileName: file.name });
      try {
        const r = await upload(file, (percent) => setUploadState({ key, percent, fileName: file.name }));
        let autoCoverUrl = '';
        if (key === 'media' && r.type.startsWith('video/')) {
          const thumbFile = await extractVideoCoverFile(file);
          if (thumbFile) {
            try {
              const coverRes = await upload(thumbFile);
              autoCoverUrl = coverRes.url;
            } catch {}
          }
        }
        setDraft((d: any) => ({
          ...d,
          [key]: r.url,
          [`${key}Name`]: file.name,
          ...(key === 'media'
            ? {
                type: r.type,
                ...(!d.cover && r.type.startsWith('image/') ? { cover: r.url } : {}),
                ...(!d.cover && autoCoverUrl ? { cover: autoCoverUrl } : {}),
              }
            : {}),
        }));
        notify(key === 'avatar' ? '头像已上传，请点击「保存简介」生效' : `「${file.name}」上传完成`);
      } finally {
        setUploadState(null);
      }
    });
  };

  const handleInputBlur = (e: any) => {
    if (!mobile) return;
    const next = e.relatedTarget as HTMLElement | null;
    if (next && next.matches('input, textarea, button, select, a, [role="button"]')) return;
    window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!active || !active.matches('input:not([type="file"]):not([type="checkbox"]), textarea')) {
        onNavigate();
      }
    });
  };

  const handleInputFocus = (e: any) => {
    const target = e.currentTarget as HTMLElement | null;
    if (!target) return;
    window.setTimeout(() => {
      target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 80);
  };

  const textField = (label: string, key: string, multiline = false, type = 'text', placeholder = '') => {
    const Input: any = mobile ? (multiline ? KeyboardTextarea : KeyboardInput) : multiline ? 'textarea' : 'input';
    return (
      <label className="field">
        <span>{label}</span>
        <Input
          {...(!multiline ? { type } : { rows: 3 })}
          placeholder={placeholder}
          value={draft[key] ?? ''}
          onFocus={handleInputFocus}
          onBlur={handleInputBlur}
          onChange={(e: any) => {
            const val = e.target.value;
            if (authError && (key === 'email' || key === 'password' || key === 'code')) {
              setAuthError('');
            }
            setDraft((d: any) => ({ ...d, [key]: val }));
          }}
          required={['title', 'email', 'password', 'code'].includes(key)}
        />
      </label>
    );
  };

  const selectField = (label: string, key: string, options: string[]) => (
    <label className="field">
      <span>{label}</span>
      <select
        value={draft[key] || options[0]}
        onFocus={() => onNavigate()}
        onChange={(e) => {
          const val = e.target.value;
          setDraft((d: any) => ({ ...d, [key]: val }));
        }}
      >
        {options.map((x) => (
          <option key={x} value={x}>
            {x}
          </option>
        ))}
      </select>
    </label>
  );

  const uploadField = (label: string, key: string, accept: string) => {
    const isUploadingThis = uploadState?.key === key;
    const uploadedUrl = draft[key];
    const uploadedName = draft[`${key}Name`];
    return (
      <label className={'upload-zone' + (uploadedUrl ? ' uploaded' : '')} onClick={() => onNavigate()}>
        {uploadedUrl ? <CheckIcon className="accent" /> : <UploadIcon />}
        <span>
          {isUploadingThis
            ? `正在上传 ${uploadState.fileName} (${uploadState.percent}%)…`
            : uploadedUrl
              ? `已上传${uploadedName ? `：${uploadedName}` : ''} · 点击更换`
              : label}
          <small>支持图片 / 视频 / 音频，单个文件最大 1GB</small>
          {isUploadingThis && (
            <span className="upload-progress" aria-hidden="true">
              <i style={{ width: `${uploadState.percent}%` }} />
            </span>
          )}
        </span>
        <input
          aria-label={label}
          type="file"
          accept={accept}
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.currentTarget.value = '';
            fileUpload(f, key);
          }}
        />
      </label>
    );
  };

  const media = (w: Work | any) => <MediaGalleryViewer work={w} />;

  const tileThumb = (w: Work) => {
    const items = getWorkItems(w);
    const imageThumbs = items
      .map((it) => (it.type?.startsWith('image/') ? it.url : it.cover || ''))
      .filter(Boolean);
    const useCollage =
      w.coverStyle !== 'single' &&
      imageThumbs.length >= 2 &&
      (w.coverStyle === 'collage' || w.category === '摄影' || w.category === '系列' || imageThumbs.length >= 2);
    const countBadge =
      items.length > 1 ? (
        <span className="multi-badge">
          {items.every((it) => it.type?.startsWith('video/')) ? `${items.length} 段` : `${items.length} 张`}
        </span>
      ) : null;

    if (useCollage) {
      const picks = imageThumbs.slice(0, 3);
      return (
        <div className={'thumb-collage ' + (picks.length === 2 ? 'collage-2' : 'collage-3')}>
          {picks.map((u, idx) => (
            <img key={u + idx} src={resolveBackendUrl(u)} alt={idx === 0 ? w.title : ''} loading="lazy" />
          ))}
          {countBadge}
        </div>
      );
    }

    if (w.cover) {
      return (
        <div className="thumb-wrap">
          <img src={resolveBackendUrl(w.cover)} alt={w.title} loading="lazy" />
          {countBadge}
        </div>
      );
    }
    if (w.type?.startsWith('video/') && w.media) {
      return (
        <div className="thumb-wrap">
          <video
            className="tile-video-thumb"
            src={resolveBackendUrl(w.media) + '#t=0.1'}
            muted
            playsInline
            preload="metadata"
          />
          {countBadge}
        </div>
      );
    }
    return (
      <div className="media-empty">
        <VideoIcon />
      </div>
    );
  };

  const share = async (pubPath: string, title?: string) => {
    const urls = buildShareUrls(pubPath);
    const copied = await copyTextToClipboard(urls.primary);
    open('share', {
      url: urls.primary,
      localUrl: urls.local,
      hasPublicTunnel: urls.hasPublicTunnel,
      hasUpgrade: urls.hasUpgrade,
      title: title || work?.title || '作品分享',
    });
    if (copied) notify('分享链接已复制');
  };

  const projectRow = (p: Project) => (
    <button
      className="project-row"
      key={p.id}
      onClick={() => {
        onNavigate();
        setProjectId(p.id);
        setStage(p.stage);
      }}
    >
      {p.cover ? <img src={resolveBackendUrl(p.cover)} alt="" loading="lazy" /> : <ArchiveIcon />}
      <span>
        <strong>{p.title}</strong>
        <small>
          {p.stage}创作 · {p.shots.length} 个镜头
        </small>
      </span>
      <ArrowRightIcon className="accent" />
    </button>
  );

  const emptyState = (title: string, desc: string, action?: () => void, actionLabel = '开始创建') => (
    <div className="empty">
      <ImageIcon />
      <h3>{title}</h3>
      <p>{desc}</p>
      {action && (
        <button className="primary" onClick={action}>
          <PlusIcon />
          {actionLabel}
        </button>
      )}
    </div>
  );

  const workForm = (w?: Work) => {
    if (requireLogin('upload-work')) {
      const items = w ? getWorkItems(w) : [];
      open(
        'work',
        w
          ? { ...w, items, coverStyle: w.coverStyle || 'auto' }
          : {
              title: '',
              category: '短片',
              role: '',
              description: '',
              cover: '',
              media: '',
              type: '',
              items: [],
              coverStyle: 'auto',
              projectId: project?.id || '',
            },
      );
    }
  };

  const back = () => {
    onNavigate();
    if (workId) setWorkId(null);
    else setProjectId(null);
  };

  const wordmark = (
    <svg
      className="intro-script"
      viewBox="0 0 420 90"
      role="img"
      aria-label="Bezalel"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* B: open uncial curve with subtle calligraphic top serif */}
      <path d="M20 22 H31 M26 22 V68 C43 70 60 67 61 56 C62 47 49 45 34 46 C48 45 57 39 56 31 C55 23 42 21 26 22" />
      {/* E: airy Ancient Greek lunate epsilon */}
      <path d="M116 26 C100 20 85 30 85 46 C85 62 100 72 117 66 M90 46 H112" />
      {/* Z: open sweeping calligraphic diagonal */}
      <path d="M140 24 Q159 21 178 24 L140 67 Q160 64 179 67" />
      {/* A: classical Greek Lambda apex with suspended Hebrew-style floating dot */}
      <path d="M201 68 L222 21 L243 68" />
      <circle cx="222" cy="52" r="2.2" fill="currentColor" stroke="none" className="wordmark-dot" />
      {/* L: soaring slender Lamed-inspired vertical */}
      <path d="M266 18 C267 35 266 52 266 68 Q282 66 297 68" />
      {/* E: matching airy lunate epsilon */}
      <path d="M344 26 C328 20 313 30 313 46 C313 62 328 72 345 66 M318 46 H340" />
      {/* L: open airy final vertical */}
      <path d="M366 18 V68 Q383 66 399 68" />
    </svg>
  );

  const submitAuthForm = () => {
    onNavigate();
    if (authMode === 'code') {
      const inputCode = String(draft.code || '').replace(/\s+/g, '');
      if (!/^\d{6}$/.test(inputCode)) {
        setAuthError('请输入 6 位数字同步码');
        return;
      }
      if (inputCode !== ADMIN_SYNC_CODE) {
        setAuthError('6 位同步码错误，请核对后重试');
        return;
      }
    } else {
      const inputEmail = String(draft.email || '').trim().toLowerCase();
      const inputPassword = String(draft.password || '');
      if (!inputEmail || !inputPassword) {
        setAuthError('请输入主理人邮箱和管理密码');
        return;
      }
      if (inputEmail !== ADMIN_EMAIL || inputPassword !== ADMIN_PASSWORD) {
        setAuthError('邮箱或密码错误');
        return;
      }
    }

    setAuthError('');
    const owner = loadLocalOwnerProfile();
    safeSetLocal(ADMIN_SESSION_KEY, '1');
    setUser(owner);
    setOwnerProfile(owner);
    setWorkId(null);
    setProjectId(null);
    const pending = pendingIntentRef.current;
    pendingIntentRef.current = null;
    if (pending === 'upload-work') {
      open('work', {
        title: '',
        category: '短片',
        role: '',
        description: '',
        cover: '',
        media: '',
        type: '',
        projectId: '',
      });
      notify('登录成功，现在可以上传你的作品');
    } else {
      close();
      notify(`已进入「${owner.name}」主理人管理模式`);
    }
  };

  const jumpToMiniProgram = () => {
    openConnectModal();
    notify('可扫码直连或在 Safari 点「分享 → 添加到主屏幕」全屏运行');
  };

  const activeIdentity = user || ownerProfile;
  const avatarSrc = activeIdentity?.avatar ? resolveBackendUrl(activeIdentity.avatar) : '/media/avatar.jpg';
  const studioName = activeIdentity?.name || '石头影像';
  const studioTagline = activeIdentity?.tagline ?? '独立影像创作者 · 导演 / 摄影 / 剪辑';
  const studioBio = activeIdentity?.bio ?? '用影像记录现场，也记录正在发生的故事。';
  const studioContact = activeIdentity?.contact ?? '';
  const publishedCount = data.works.filter((w) => w.published).length;

  const q = search.trim().toLowerCase();
  const filteredWorks = data.works.filter((w) => {
    const matchQ =
      !q ||
      w.title.toLowerCase().includes(q) ||
      (w.role || '').toLowerCase().includes(q) ||
      (w.description || '').toLowerCase().includes(q) ||
      w.category.toLowerCase().includes(q);
    if (q) return matchQ;
    if (viewFilter === '项目') return false;
    if (viewFilter === '推荐' || viewFilter === '精选') return true;
    return w.category === viewFilter;
  });
  const filteredProjects = data.projects.filter((p) => {
    const matchQ = !q || p.title.toLowerCase().includes(q) || (p.synopsis || '').toLowerCase().includes(q);
    if (q) return matchQ;
    return viewFilter === '项目';
  });

  const SearchInput: any = mobile ? KeyboardInput : 'input';
  const heroWork = data.works[0] || null;
  const recentWorks = data.works.slice(1, 5);
  const curatedWorks = data.works.some((w) => w.published)
    ? data.works.filter((w) => w.published)
    : data.works;

  const content = publicWork ? (
    <article className="public-exhibition">
      <div className="public-topbar">
        <span className="eyebrow">Bezalel / 作品展映</span>
        <a className="text-link accent" href="/desktop.html">
          进入工作室 <ArrowRightIcon />
        </a>
      </div>
      <h1>{publicWork.title}</h1>
      <p className="muted">{[publicWork.category, publicWork.author, publicWork.role].filter(Boolean).join(' · ')}</p>
      <div className="media-view">{media(publicWork)}</div>
      {publicWork.description && <p className="prose">{publicWork.description}</p>}
    </article>
  ) : publicError ? (
    <div className="empty">
      <ImageIcon />
      <h3>暂时无法查看该作品</h3>
      <p>{publicError}</p>
      <a className="primary link-btn" href="/desktop.html">
        返回 Bezalel 首页
      </a>
    </div>
  ) : work ? (
    <>
      <button className="back" onClick={back}>
        <ArrowLeftIcon />
        {project ? '返回项目' : '返回'}
      </button>
      <div className="heading-row">
        <h1>{work.title}</h1>
        {isOwner && (
          <button aria-label="编辑作品" onClick={() => workForm(work)}>
            <Pencil1Icon />
          </button>
        )}
      </div>
      <p className="muted">{[work.category, studioName, work.role].filter(Boolean).join(' · ')}</p>
      <div className="media-view">{media(work)}</div>
      {work.description ? (
        <p className="prose">{work.description}</p>
      ) : (
        isOwner && <p className="prose">还没有添加创作说明。</p>
      )}
      <div className="actions">
        {isOwner ? (
          <>
            <button className="primary" onClick={() => open('publish', work)}>
              <Share1Icon />
              {work.published ? '发布管理' : '发布作品'}
            </button>
            <button
              className="secondary-btn"
              onClick={() => share(work.published || `/desktop.html?work=${encodeURIComponent(work.id)}`, work.title)}
            >
              <CopyIcon />
              分享二维码 / 链接
            </button>
          </>
        ) : (
          <button
            className="secondary-btn"
            onClick={() => share(work.published || `/desktop.html?work=${encodeURIComponent(work.id)}`, work.title)}
          >
            <Share1Icon />
            分享此作品
          </button>
        )}
      </div>
    </>
  ) : project ? (
    <>
      <button className="back" onClick={back}>
        <ArrowLeftIcon />
        返回
      </button>
      <div className="heading-row">
        <h1>{project.title}</h1>
        {isOwner && (
          <button
            aria-label="编辑项目"
            onClick={() => {
              if (requireLogin()) open('project', project);
            }}
          >
            <Pencil1Icon />
          </button>
        )}
      </div>
      <div className="category-tabs">
        {(isOwner ? stages : ['梗概', '分镜', '成片']).map((x) => (
          <button className={stage === x ? 'selected' : ''} onClick={() => setStage(x)} key={x}>
            {x}
          </button>
        ))}
      </div>
      {stage === '梗概' ? (
        <>
          <h2>故事梗概</h2>
          <p className="prose">{project.synopsis || (isOwner ? '写下一句话概念，再展开你的故事。' : '创作进行中，敬请期待。')}</p>
          {isOwner && (
            <button
              className="primary"
              onClick={() => {
                if (requireLogin()) open('project', project);
              }}
            >
              <Pencil1Icon />
              编辑故事梗概
            </button>
          )}
        </>
      ) : stage === '分镜' ? (
        <>
          <div className="heading-row">
            <h2>分镜故事板</h2>
            {isOwner && (
              <button
                aria-label="添加分镜"
                onClick={() => {
                  if (requireLogin())
                    open('shot', { title: '', image: '', size: '远景', motion: '固定镜头', seconds: 4, note: '' });
                }}
              >
                <PlusIcon />
              </button>
            )}
          </div>
          {project.shots.length === 0
            ? emptyState(
                isOwner ? '添加第一个镜头' : '分镜筹备中',
                isOwner ? '记录画面、景别、运镜与声音提示。' : '该项目正处于前期创作阶段。',
                isOwner
                  ? () => {
                      if (requireLogin())
                        open('shot', { title: '', image: '', size: '远景', motion: '固定镜头', seconds: 4, note: '' });
                    }
                  : undefined,
              )
            : project.shots.map((s, i) => (
                <article className="shot" key={s.id}>
                  <div className="heading-row">
                    <strong>
                      {String(i + 1).padStart(2, '0')} / {s.title}
                    </strong>
                    {isOwner && (
                      <button
                        aria-label={'编辑分镜' + s.title}
                        onClick={() => {
                          if (requireLogin()) open('shot', s);
                        }}
                      >
                        <Pencil1Icon />
                      </button>
                    )}
                  </div>
                  {s.image && <img src={resolveBackendUrl(s.image)} alt={s.title} loading="lazy" />}
                  <p className="muted">
                    {s.size} · {s.motion} · {s.seconds}秒
                  </p>
                  <p>{s.note}</p>
                  {isOwner && (
                    <div className="actions">
                      <button
                        disabled={i === 0 || busy}
                        onClick={() => {
                          if (!requireLogin()) return;
                          perform(async () => {
                            const shots = [...project.shots];
                            [shots[i - 1], shots[i]] = [shots[i], shots[i - 1]];
                            await commit({
                              ...data,
                              projects: data.projects.map((p) => (p.id === project.id ? { ...p, shots } : p)),
                            });
                          });
                        }}
                      >
                        上移
                      </button>
                      <button
                        className="danger"
                        onClick={() => {
                          if (requireLogin()) open('delete-shot', s);
                        }}
                      >
                        <TrashIcon />
                        删除
                      </button>
                    </div>
                  )}
                </article>
              ))}
        </>
      ) : stage === '剪辑' && isOwner ? (
        <>
          <h2>剪辑版本</h2>
          <p className="muted">上传粗剪或成片，记录本轮修改说明。</p>
          <button className="primary" onClick={() => workForm()}>
            <UploadIcon />
            上传剪辑版本
          </button>
          {data.works
            .filter((w) => w.projectId === project.id)
            .map((w) => (
              <button className="list-row" key={w.id} onClick={() => setWorkId(w.id)}>
                <VideoIcon />
                <span>
                  {w.title}
                  <small>{w.description}</small>
                </span>
                <ArrowRightIcon />
              </button>
            ))}
        </>
      ) : (
        <>
          <h2>{isOwner ? '准备发布作品' : '关联影像片段'}</h2>
          {isOwner && <p className="muted">选择此项目的成片，检查封面与介绍后发布。</p>}
          {data.works.filter((w) => w.projectId === project.id).length
            ? data.works
                .filter((w) => w.projectId === project.id)
                .map((w) => (
                  <button key={w.id} className="list-row" onClick={() => setWorkId(w.id)}>
                    <VideoIcon />
                    <span>
                      {w.title}
                      <small>{isOwner ? (w.published ? '已发布' : '待发布') : w.category}</small>
                    </span>
                    <ArrowRightIcon />
                  </button>
                ))
            : emptyState(
                '暂无已公开成片',
                isOwner ? '上传成片并关联当前项目，即可发布。' : '该项目成片正在后期制作中。',
                isOwner ? () => workForm() : undefined,
              )}
        </>
      )}
    </>
  ) : (
    <>
      <header className="brand">
        <button
          type="button"
          className="studio-signature"
          aria-label="返回展厅首页"
          onClick={() => jumpToView('推荐')}
        >
          <span className="brand-wordmark">{wordmark}</span>
        </button>
        <div className="brand-tools">
          <button
            type="button"
            className={'tool-icon-btn' + (searchOpen || search ? ' active' : '')}
            aria-label="搜索作品或项目"
            onClick={() => {
              onNavigate();
              setSearchOpen((v) => !v);
            }}
          >
            <MagnifyingGlassIcon />
          </button>
          {isOwner && (
            <button type="button" className="upload-pill" aria-label="上传作品" onClick={() => workForm()}>
              <UploadIcon />
              <span>上传</span>
            </button>
          )}
          <button
            type="button"
            className={'tool-icon-btn' + (sideDrawer === 'settings' ? ' active' : '')}
            aria-label="打开设置"
            onClick={() => {
              onNavigate();
              setSideDrawer((d) => (d === 'settings' ? 'none' : 'settings'));
            }}
          >
            <GearIcon />
          </button>
        </div>
      </header>

      <div className="home-intro exhibition-intro">
        <div>
          <h1>{studioName}</h1>
          <p className="muted">{studioTagline}</p>
        </div>
        <span className="exhibition-counter">
          {data.works.length} 作品 · {data.projects.length} 项目
        </span>
      </div>

      {(searchOpen || search) && (
        <div className="search-box">
          <MagnifyingGlassIcon />
          <SearchInput
            type="search"
            placeholder="搜索作品标题、角色或项目…"
            value={search}
            onFocus={handleInputFocus}
            onBlur={handleInputBlur}
            onChange={(e: any) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" aria-label="清除搜索" onClick={() => setSearch('')}>
              <Cross2Icon />
            </button>
          )}
        </div>
      )}

      <div className="category-bar-row exhibition-nav-row">
        <div className="category-tabs" role="tablist" aria-label="展厅作品与项目分类">
          {exhibitionViews.map((x) => (
            <button
              key={x}
              type="button"
              role="tab"
              aria-selected={!q && viewFilter === x}
              className={!q && viewFilter === x ? 'selected' : ''}
              onClick={() => {
                setSearch('');
                setViewFilter(x);
              }}
            >
              {x}
            </button>
          ))}
        </div>
        {viewFilter !== '项目' && viewFilter !== '精选' && (
          <button
            type="button"
            className="layout-toggle"
            aria-label="切换双列与大图视图"
            onClick={() => setWorksLayout((m) => (m === 'grid' ? 'cinema' : 'grid'))}
          >
            {worksLayout === 'grid' ? '大图' : '双列'}
          </button>
        )}
      </div>

      {q ? (
        <>
          {filteredWorks.length > 0 && (
            <div className={'works-grid ' + (worksLayout === 'cinema' ? 'cinema-mode' : '')}>
              {filteredWorks.map((w) => (
                <button
                  className="work-tile"
                  key={w.id}
                  onClick={() => {
                    onNavigate();
                    setWorkId(w.id);
                  }}
                >
                  {tileThumb(w)}
                  <strong>{w.title}</strong>
                  <small>{[w.category, w.role].filter(Boolean).join(' · ')}</small>
                  {isOwner && w.published && <span className="status">已发布</span>}
                </button>
              ))}
            </div>
          )}
          {filteredProjects.length > 0 && (
            <section className={filteredWorks.length > 0 ? 'home-section' : ''}>
              <div className="heading-row section-head">
                <h2>匹配项目</h2>
              </div>
              {filteredProjects.map(projectRow)}
            </section>
          )}
          {filteredWorks.length === 0 &&
            filteredProjects.length === 0 &&
            emptyState('没有找到匹配内容', '试试更换关键词，或清空搜索返回全部展映。', () => setSearch(''), '清空搜索')}
        </>
      ) : viewFilter === '推荐' ? (
        <>
          {heroWork ? (
            <button
              className="hero-showcase"
              onClick={() => {
                onNavigate();
                setWorkId(heroWork.id);
              }}
            >
              <div className="hero-media">
                {tileThumb(heroWork)}
                <span className="hero-tag">
                  {heroWork.type?.startsWith('video/') ? '精选短片' : heroWork.category}
                  {isOwner && heroWork.published ? ' · 已发布' : ''}
                </span>
              </div>
              <div className="hero-meta">
                <strong>{heroWork.title}</strong>
                <small>{[heroWork.category, heroWork.role].filter(Boolean).join(' · ') || '最新作品'}</small>
              </div>
            </button>
          ) : (
            emptyState(
              isOwner ? '发布你的第一部作品' : '作品筹备中',
              isOwner ? '上传短片、摄影或系列创作，构建你的极简展映主页。' : '最新影像作品即将上线。',
              isOwner ? () => workForm() : undefined,
              '上传作品',
            )
          )}

          {recentWorks.length > 0 && (
            <section className="home-section">
              <div className="heading-row section-head">
                <h2>最新作品</h2>
                <button type="button" className="accent text-link" onClick={() => setViewFilter('精选')}>
                  影院展映 <ArrowRightIcon />
                </button>
              </div>
              <div className={'works-grid ' + (worksLayout === 'cinema' ? 'cinema-mode' : '')}>
                {recentWorks.map((w) => (
                  <button
                    className="work-tile"
                    key={w.id}
                    onClick={() => {
                      onNavigate();
                      setWorkId(w.id);
                    }}
                  >
                    {tileThumb(w)}
                    <strong>{w.title}</strong>
                    <small>{[w.category, w.role].filter(Boolean).join(' · ')}</small>
                    {isOwner && w.published && <span className="status">已发布</span>}
                  </button>
                ))}
              </div>
            </section>
          )}

          {(data.projects.length > 0 || isOwner) && (
            <section className="home-section">
              <div className="heading-row section-head">
                <h2>进行中的项目</h2>
                <button type="button" className="accent text-link" onClick={() => setViewFilter('项目')}>
                  全部项目 <ArrowRightIcon />
                </button>
              </div>
              {data.projects.slice(0, 3).map(projectRow)}
              {!data.projects.length && isOwner && (
                <button
                  className="list-row"
                  onClick={() => {
                    if (requireLogin()) open('project', { title: '', synopsis: '', stage: '梗概' });
                  }}
                >
                  <PlusIcon />
                  <span>创建新项目档案</span>
                </button>
              )}
            </section>
          )}
        </>
      ) : viewFilter === '精选' ? (
        <section className="curated-feed">
          {curatedWorks.length > 0 ? (
            curatedWorks.map((w) => (
              <button
                className="hero-showcase curated-card"
                key={w.id}
                onClick={() => {
                  onNavigate();
                  setWorkId(w.id);
                }}
              >
                <div className="hero-media">
                  {tileThumb(w)}
                  <span className="hero-tag">{w.published ? '精选展映' : w.category}</span>
                </div>
                <div className="hero-meta">
                  <strong>{w.title}</strong>
                  <small>{[w.category, w.role].filter(Boolean).join(' · ')}</small>
                  {w.description && <p className="curated-desc">{w.description}</p>}
                </div>
              </button>
            ))
          ) : (
            emptyState(
              '还没有精选作品',
              isOwner ? '上传并发布你的代表作，即可在此以影院大图形式展映。' : '精选代表作整理中。',
              isOwner ? () => workForm() : undefined,
              '上传作品',
            )
          )}
        </section>
      ) : viewFilter === '项目' ? (
        <section>
          {isOwner && (
            <div className="heading-row section-head">
              <h2>全部项目档案</h2>
              <button
                type="button"
                className="ghost-pill"
                onClick={() => open('project', { title: '', synopsis: '', stage: '梗概' })}
              >
                <PlusIcon />
                <span>新建项目</span>
              </button>
            </div>
          )}
          {filteredProjects.length > 0
            ? filteredProjects.map(projectRow)
            : emptyState(
                '暂无创作项目',
                isOwner ? '把梗概、分镜、剪辑与发布整理在一个项目档案中。' : '最新创作项目筹备中。',
                isOwner ? () => open('project', { title: '', synopsis: '', stage: '梗概' }) : undefined,
                '新建项目',
              )}
        </section>
      ) : filteredWorks.length > 0 ? (
        <div className={'works-grid ' + (worksLayout === 'cinema' ? 'cinema-mode' : '')}>
          {filteredWorks.map((w) => (
            <button
              className="work-tile"
              key={w.id}
              onClick={() => {
                onNavigate();
                setWorkId(w.id);
              }}
            >
              {tileThumb(w)}
              <strong>{w.title}</strong>
              <small>{[w.category, w.role].filter(Boolean).join(' · ')}</small>
              {isOwner && w.published && <span className="status">已发布</span>}
            </button>
          ))}
        </div>
      ) : (
        emptyState(
          `当前「${viewFilter}」分类暂无作品`,
          isOwner ? '点击右上角上传按钮添加作品。' : '可切换至其他分类浏览更多作品。',
          isOwner ? () => workForm() : undefined,
          '上传作品',
        )
      )}
    </>
  );

  const scrollContent = (
    <main
      className={
        'studio-content ' +
        (isPublicMode ? 'public-content ' : '') +
        (!work && !project && !isPublicMode ? 'portfolio' : '')
      }
    >
      {!loaded ? <p className="loading-state">{initialPublicId ? '正在加载展映作品…' : '正在进入展厅…'}</p> : content}
    </main>
  );

  const modalTitleMap: Record<string, string> = {
    library: library === '声音' ? '音乐音效库' : '创意灵感库',
    profile: '编辑个人简介',
    auth: '主理人管理验证',
    connect: '手机扫码与跨端同步',
    work: draft.id ? '编辑作品' : '上传作品',
    project: draft.id ? '编辑项目' : '新建项目',
    shot: draft.id ? '编辑分镜' : '添加分镜',
    publish: '发布作品',
    resource: '收藏素材',
    'delete-shot': '删除分镜',
    'delete-work': '删除作品',
    share: '分享二维码与链接',
  };

  const modalFooter =
    modal === 'auth' ? (
      <div className="modal-footer">
        <button className="primary" type="submit" form="studio-auth-form" disabled={busy}>
          {busy ? '正在验证…' : authMode === 'code' ? '验证同步码进入管理模式' : '验证进入管理模式'}
        </button>
      </div>
    ) : modal === 'work' ? (
      <div className="modal-footer">
        <button className="primary" disabled={busy} onClick={saveWork}>
          {uploadState ? `正在上传 (${uploadState.percent}%)…` : busy ? '正在保存…' : '保存作品'}
        </button>
      </div>
    ) : modal === 'project' ? (
      <div className="modal-footer">
        <button className="primary" disabled={busy} onClick={saveProject}>
          {busy ? '正在保存…' : '保存项目'}
        </button>
      </div>
    ) : modal === 'shot' ? (
      <div className="modal-footer">
        <button className="primary" disabled={busy} onClick={saveShot}>
          {busy ? '正在保存…' : '保存分镜'}
        </button>
      </div>
    ) : modal === 'profile' ? (
      <div className="modal-footer">
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            perform(async () => {
              const name = String(draft.name || '').trim();
              if (!name || [...name].length > 40) throw Error('名称请输入1至40个字符');
              const updatedUser: User = {
                id: user?.id || 'owner',
                email: user?.email || ADMIN_EMAIL,
                name,
                avatar: draft.avatar || user?.avatar || '/media/avatar.jpg',
                tagline: String(draft.tagline || '').trim(),
                bio: String(draft.bio || '').trim(),
                contact: String(draft.contact || '').trim(),
              };
              safeSetLocal(ADMIN_PROFILE_KEY, JSON.stringify(updatedUser));
              setUser(updatedUser);
              setOwnerProfile(updatedUser);
              close();
              notify('个人简介已保存');
            })
          }
        >
          {busy ? '正在保存…' : '保存简介'}
        </button>
      </div>
    ) : modal === 'resource' ? (
      <div className="modal-footer">
        <button
          className="primary"
          disabled={busy}
          onClick={() =>
            perform(async () => {
              if (!draft.title?.trim()) throw Error('请填写素材标题');
              if (draft.url && !/^https?:\/\//i.test(draft.url)) throw Error('请输入 http 或 https 来源链接');
              const r = { ...draft, id: draft.id || newId(), title: draft.title.trim() };
              await commit({
                ...data,
                resources: data.resources.some((x) => x.id === r.id)
                  ? data.resources.map((x) => (x.id === r.id ? r : x))
                  : [r, ...data.resources],
              });
              open('library');
              notify('素材已保存');
            })
          }
        >
          {busy ? '正在保存…' : '保存素材'}
        </button>
      </div>
    ) : null;

  const connectTargetUrl = quickInfo?.magicUrl || preferredMobileOrigin();

  return (
    <div
      data-theme={theme}
      className={'studio-app ' + (mobile ? 'mobile-app' : 'desktop-app') + (isPublicMode ? ' public-app' : '')}
    >
      <div className="studio-scroll">{mobile ? <MobileScroll>{scrollContent}</MobileScroll> : scrollContent}</div>
      {!isPublicMode && (
        <button
          type="button"
          className={'mine-dock-pill' + (sideDrawer === 'mine' ? ' active' : '')}
          aria-label="打开我的与作品项目导览"
          onClick={() => {
            onNavigate();
            setSideDrawer((d) => (d === 'mine' ? 'none' : 'mine'));
          }}
        >
          <img src={avatarSrc} alt={studioName} />
          <span className="mine-dock-text">
            <strong>我的</strong>
            <small>作品 · 项目</small>
          </span>
          <ChevronRightIcon />
        </button>
      )}
      {!isPublicMode && sideDrawer !== 'none' && (
        <div
          className={'drawer-backdrop ' + (sideDrawer === 'mine' ? 'align-left' : 'align-right')}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSideDrawer('none');
          }}
        >
          {sideDrawer === 'mine' ? (
            <aside className="side-drawer drawer-left" role="dialog" aria-modal="true" aria-label="我的与作品项目导览">
              <div className="drawer-head">
                <span className="eyebrow" style={{ margin: 0 }}>
                  我的 · 作品与项目导览
                </span>
                <button type="button" aria-label="关闭导览" onClick={() => setSideDrawer('none')}>
                  <Cross2Icon />
                </button>
              </div>
              <div className="drawer-body">
                <section className="drawer-profile-card">
                  <div className="profile-card-top">
                    {isOwner ? (
                      <button className="avatar-btn" aria-label="编辑头像与简介" onClick={openProfileEditor}>
                        <img src={avatarSrc} alt={studioName} />
                      </button>
                    ) : (
                      <div className="avatar-btn">
                        <img src={avatarSrc} alt={studioName} />
                      </div>
                    )}
                    <div className="profile-identity">
                      <h2>{studioName}</h2>
                      <p className="muted">{studioTagline}</p>
                    </div>
                    {isOwner && (
                      <button className="edit-bio-btn" aria-label="编辑个人简介" onClick={openProfileEditor}>
                        <Pencil1Icon />
                      </button>
                    )}
                  </div>
                  <p className="prose drawer-bio">{studioBio}</p>
                  {studioContact && <p className="profile-contact">联系：{studioContact}</p>}
                  <div className="drawer-stats">
                    <span>
                      <strong>{data.works.length}</strong> 作品
                    </span>
                    <span>
                      <strong>{data.projects.length}</strong> 项目
                    </span>
                    {isOwner && (
                      <span>
                        <strong>{publishedCount}</strong> 已发布
                      </span>
                    )}
                  </div>
                </section>

                <section className="drawer-section">
                  <div className="eyebrow">展厅分区跳转</div>
                  <div className="drawer-nav-grid">
                    {exhibitionViews.map((v) => (
                      <button
                        key={v}
                        type="button"
                        className={'drawer-nav-chip' + (!work && !project && viewFilter === v ? ' active' : '')}
                        onClick={() => jumpToView(v)}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </section>

                {data.projects.length > 0 && (
                  <section className="drawer-section">
                    <div className="eyebrow">项目直达</div>
                    <div className="drawer-jump-list">
                      {data.projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={'drawer-jump-item' + (projectId === p.id ? ' active' : '')}
                          onClick={() => {
                            onNavigate();
                            setWorkId(null);
                            setProjectId(p.id);
                            setStage(p.stage);
                            setSideDrawer('none');
                          }}
                        >
                          <ArchiveIcon />
                          <span>
                            <strong>{p.title}</strong>
                            <small>
                              {p.stage} · {p.shots.length} 镜头
                            </small>
                          </span>
                          <ChevronRightIcon />
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {data.works.length > 0 && (
                  <section className="drawer-section">
                    <div className="eyebrow">作品直达</div>
                    <div className="drawer-jump-list">
                      {data.works.map((w) => {
                        const preview = w.cover || (w.type?.startsWith('image/') ? w.media : '');
                        return (
                          <button
                            key={w.id}
                            type="button"
                            className={'drawer-jump-item' + (workId === w.id ? ' active' : '')}
                            onClick={() => {
                              onNavigate();
                              setProjectId(null);
                              setWorkId(w.id);
                              setSideDrawer('none');
                            }}
                          >
                            {preview ? (
                              <img className="drawer-mini-thumb" src={resolveBackendUrl(preview)} alt="" />
                            ) : (
                              <VideoIcon />
                            )}
                            <span>
                              <strong>{w.title}</strong>
                              <small>{[w.category, w.role].filter(Boolean).join(' · ')}</small>
                            </span>
                            <ChevronRightIcon />
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
              <div className="drawer-footer">
                <button
                  type="button"
                  className="drawer-footer-btn"
                  onClick={() => setSideDrawer('settings')}
                >
                  <GearIcon />
                  <span>页面设置</span>
                </button>
                <button
                  type="button"
                  className="drawer-footer-btn"
                  onClick={() => {
                    setSideDrawer('none');
                    share('/', studioName);
                  }}
                >
                  <Share1Icon />
                  <span>分享展厅</span>
                </button>
              </div>
            </aside>
          ) : (
            <aside className="side-drawer drawer-right" role="dialog" aria-modal="true" aria-label="展厅与外观设置">
              <div className="drawer-head">
                <span className="eyebrow" style={{ margin: 0 }}>
                  设置 · APPEARANCE &amp; STUDIO
                </span>
                <button type="button" aria-label="关闭设置" onClick={() => setSideDrawer('none')}>
                  <Cross2Icon />
                </button>
              </div>
              <div className="drawer-body">
                <section className="drawer-section">
                  <div className="eyebrow">主题色彩</div>
                  <div className="theme-picker" role="radiogroup" aria-label="界面色彩主题">
                    {themes.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="radio"
                        aria-checked={theme === t.id}
                        className={'theme-chip' + (theme === t.id ? ' active' : '')}
                        onClick={() => {
                          setTheme(t.id);
                          safeSetLocal('bezalel-theme', t.id);
                          notify(`已切换至「${t.name}」主题`);
                        }}
                      >
                        <i className="theme-swatch" style={{ background: t.swatch }} />
                        <span>{t.name}</span>
                      </button>
                    ))}
                  </div>
                </section>

                <section className="drawer-section">
                  <div className="eyebrow">展厅排版视图</div>
                  <div className="layout-card-picker">
                    <button
                      type="button"
                      className={'layout-mode-card' + (worksLayout === 'grid' ? ' active' : '')}
                      onClick={() => setWorksLayout('grid')}
                    >
                      <strong>双列画廊</strong>
                      <small>轻盈通透的多图并列浏览</small>
                    </button>
                    <button
                      type="button"
                      className={'layout-mode-card' + (worksLayout === 'cinema' ? ' active' : '')}
                      onClick={() => setWorksLayout('cinema')}
                    >
                      <strong>影院大图</strong>
                      <small>沉浸式宽幅视觉展映</small>
                    </button>
                  </div>
                </section>

                <section className="drawer-section">
                  <div className="eyebrow">动效与基础设置</div>
                  <label className="list-row toggle-row">
                    <input
                      type="checkbox"
                      checked={motion}
                      onChange={(e) => {
                        setMotion(e.target.checked);
                        safeSetLocal('bezalel-motion', e.target.checked ? 'on' : 'off');
                      }}
                    />
                    <span>
                      启动磨砂瀑布流动画
                      <small>进入展厅时展示磨砂玻璃瀑布流与 Bezalel 字体浮现</small>
                    </span>
                  </label>
                  <button
                    type="button"
                    className="list-row"
                    onClick={() => {
                      setSideDrawer('none');
                      setMotion(true);
                      safeSetLocal('bezalel-motion', 'on');
                      setIntro(true);
                    }}
                  >
                    <VideoIcon />
                    <span>
                      预览开场动效
                      <small>立即重播磨砂瀑布流与 Bezalel 入场动画</small>
                    </span>
                    <ArrowRightIcon />
                  </button>
                  <button
                    type="button"
                    className="list-row"
                    onClick={() => {
                      setSideDrawer('none');
                      share('/', studioName);
                    }}
                  >
                    <Share1Icon />
                    <span>
                      分享「{studioName}」主页
                      <small>生成二维码或复制直达链接</small>
                    </span>
                    <ArrowRightIcon />
                  </button>
                </section>

                <section className="drawer-section">
                  <div className="eyebrow">{isOwner ? '主理人工作室管理' : '主理人入口'}</div>
                  {isOwner ? (
                    <>
                      <button type="button" className="list-row" onClick={openProfileEditor}>
                        <Pencil1Icon />
                        <span>
                          编辑个人简介
                          <small>头像、名称、身份标签与联系方式</small>
                        </span>
                        <ArrowRightIcon />
                      </button>
                      <button type="button" className="list-row" onClick={openConnectModal}>
                        <MobileIcon />
                        <span>
                          手机扫码 / 小程序同步
                          <small>生成 6 位免密同步码与跨端二维码</small>
                        </span>
                        <ArrowRightIcon />
                      </button>
                      <button
                        type="button"
                        className="list-row"
                        onClick={() => {
                          setLibrary('灵感');
                          open('library');
                        }}
                      >
                        <BookmarkIcon />
                        <span>
                          创作资料库
                          <small>灵感收藏与音乐音效素材</small>
                        </span>
                        <ArrowRightIcon />
                      </button>
                      <button
                        type="button"
                        className="list-row"
                        onClick={() =>
                          perform(async () => {
                            await refresh();
                            notify('已刷新本地保存的作品与项目数据');
                          })
                        }
                      >
                        <CheckIcon className="accent" />
                        <span>
                          同步本地存储数据
                          <small>
                            {user?.email} · 本地版本 {version}
                          </small>
                        </span>
                        <ArrowRightIcon />
                      </button>
                      <button
                        type="button"
                        className="list-row danger"
                        onClick={() => {
                          onNavigate();
                          safeRemoveLocal(ADMIN_SESSION_KEY);
                          clearAuthTokens();
                          setUser(null);
                          setQuickInfo(null);
                          setSideDrawer('none');
                          notify('已退出管理模式，当前为访客浏览视角');
                        }}
                      >
                        <ExitIcon />
                        <span>退出管理模式（预览访客视角）</span>
                      </button>
                    </>
                  ) : (
                    <button type="button" className="list-row" onClick={() => open('auth')}>
                      <PersonIcon />
                      <span>
                        主理人管理登录
                        <small>仅限创作者本人验证登录以管理与上传作品</small>
                      </span>
                      <ArrowRightIcon />
                    </button>
                  )}
                </section>
              </div>
            </aside>
          )}
        </div>
      )}
      {intro && motion && (
        <div
          className={'ba-intro' + (mobile ? ' mobile-intro' : '')}
          aria-label="Bezalel"
          onClick={() => setIntro(false)}
        >
          <div className="intro-waterfall" aria-hidden="true">
            <div className="wf-col wf-col-1">
              <span className="wf-pane h-tall" />
              <span className="wf-pane h-mid" />
              <span className="wf-pane h-short" />
            </div>
            <div className="wf-col wf-col-2">
              <span className="wf-pane h-short" />
              <span className="wf-pane h-tall" />
              <span className="wf-pane h-mid" />
            </div>
            <div className="wf-col wf-col-3">
              <span className="wf-pane h-mid" />
              <span className="wf-pane h-short" />
              <span className="wf-pane h-tall" />
            </div>
            <div className="wf-col wf-col-4">
              <span className="wf-pane h-tall" />
              <span className="wf-pane h-mid" />
              <span className="wf-pane h-short" />
            </div>
          </div>
          <div className="intro-brand-center">
            {wordmark}
            <span className="intro-epigraph">בצלאל · VISUAL ATELIER</span>
          </div>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {modal && (
        <div
          className="modal-overlay"
          style={mobile && keyboardVisible ? { paddingBottom: keyboardInset } : undefined}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) close();
          }}
        >
          <section className="modal" role="dialog" aria-modal="true" aria-label={modalTitleMap[modal] || '编辑内容'}>
            <header>
              <h2>{modalTitleMap[modal] || '编辑内容'}</h2>
              <div className="modal-header-actions">
                {mobile && keyboardVisible && (
                  <button className="keyboard-dismiss-btn" type="button" onClick={() => onNavigate()}>
                    收起键盘
                  </button>
                )}
                <button aria-label="关闭" type="button" onClick={close}>
                  <Cross2Icon />
                </button>
              </div>
            </header>
            <div className="modal-body">
              {modal === 'connect' ? (
                <div className="connect-panel">
                  <QrCodeView value={connectTargetUrl} />
                  <p className="connect-caption">
                    {user
                      ? '手机相机或微信扫一扫上方二维码，自动免密进入当前工作室'
                      : '手机相机或微信扫一扫上方二维码，直接全屏打开 Bezalel'}
                  </p>
                  {quickInfo?.code && (
                    <div className="quick-code-box">
                      <span>微信小程序 / 手机端 6 位免密同步码（15分钟有效）</span>
                      <strong>{quickInfo.code.slice(0, 3) + ' ' + quickInfo.code.slice(3)}</strong>
                    </div>
                  )}
                  <div className="share-box">
                    <small>手机直连链接：</small>
                    <textarea readOnly rows={2} value={connectTargetUrl} onFocus={(e) => e.currentTarget.select()} />
                  </div>
                  <div className="actions">
                    <button
                      className="primary"
                      onClick={async () => {
                        const ok = await copyTextToClipboard(connectTargetUrl);
                        notify(ok ? '手机直连链接已复制' : '请长按上方链接复制');
                      }}
                    >
                      <CopyIcon />
                      复制手机直连链接
                    </button>
                    {mpSchemeConfigured && (
                      <button className="secondary-btn" onClick={jumpToMiniProgram}>
                        跳转小程序
                      </button>
                    )}
                  </div>
                </div>
              ) : modal === 'library' ? (
                <>
                  <div className="category-tabs auth-tabs">
                    {['灵感', '声音'].map((k) => (
                      <button
                        key={k}
                        type="button"
                        className={library === k ? 'selected' : ''}
                        onClick={() => setLibrary(k)}
                      >
                        {k === '声音' ? '音乐音效库' : '创意灵感库'}
                      </button>
                    ))}
                  </div>
                  <button
                    className="primary"
                    onClick={() => {
                      if (requireLogin()) open('resource', { kind: library, title: '', url: '', note: '', projectId: '' });
                    }}
                  >
                    添加素材
                  </button>
                  {data.resources
                    .filter((r) => r.kind === library)
                    .map((r) => (
                      <article className="resource" key={r.id}>
                        <h3>{r.title}</h3>
                        <p>{r.note}</p>
                        {r.url && (
                          <a href={r.url} target="_blank" rel="noreferrer">
                            打开来源
                          </a>
                        )}
                        {r.media && <audio controls src={resolveBackendUrl(r.media)} />}
                        <button onClick={() => open('resource', r)}>编辑</button>
                      </article>
                    ))}
                  {!data.resources.some((r) => r.kind === library) && <p className="muted">尚未收藏素材</p>}
                </>
              ) : modal === 'profile' ? (
                <>
                  {uploadField('上传 / 更换头像', 'avatar', 'image/png,image/jpeg,image/webp,image/heic,image/avif')}
                  {textField('名称 / 工作室署名', 'name', false, 'text', '例如：石头影像')}
                  {textField('创作身份 / 头衔', 'tagline', false, 'text', '例如：独立影像创作者 · 导演 / 摄影 / 剪辑')}
                  {textField('个人简介', 'bio', true, 'text', '介绍你的创作方向、风格与代表经历…')}
                  {textField('联系方式（选填）', 'contact', false, 'text', '例如：微信号或合作邮箱')}
                </>
              ) : modal === 'auth' ? (
                <>
                  <div className="category-tabs auth-tabs">
                    {(
                      [
                        ['login', '密码验证'],
                        ['code', '6位同步码'],
                      ] as const
                    ).map(([m, label]) => (
                      <button
                        key={m}
                        type="button"
                        className={authMode === m ? 'selected' : ''}
                        onClick={() => {
                          onNavigate();
                          setAuthError('');
                          setAuthMode(m);
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <form
                    id="studio-auth-form"
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitAuthForm();
                    }}
                  >
                    {authMode === 'code' ? (
                      textField('6位跨端免密同步码', 'code', false, 'tel', '请输入 6 位同步码（演示默认：888888）')
                    ) : (
                      <>
                        {textField('主理人邮箱', 'email', false, 'email', '请输入主理人邮箱')}
                        {textField('密码', 'password', false, 'password', '请输入管理密码')}
                      </>
                    )}
                    {authError && (
                      <p className="auth-error-msg" role="alert">
                        {authError}
                      </p>
                    )}
                  </form>
                </>
              ) : modal === 'work' ? (
                <>
                  {textField('作品标题', 'title', false, 'text', '例如：海岸线以南')}
                  {selectField('作品类别', 'category', ['短片', '摄影', '系列'])}
                  {textField('担任角色', 'role', false, 'text', '例如：导演 / 摄影 / 剪辑')}
                  {textField('作品介绍 / 创作阐述', 'description', true, 'text', '填写创作背景、视听语言或修改说明…')}
                  <label
                    className={'upload-zone' + ((draft.items?.length || draft.media) ? ' uploaded' : '')}
                    onClick={() => onNavigate()}
                  >
                    {draft.items?.length || draft.media ? <CheckIcon className="accent" /> : <UploadIcon />}
                    <span>
                      {uploadState?.key === 'media'
                        ? `正在上传 ${uploadState.fileName} (${uploadState.percent}%)…`
                        : draft.items?.length
                          ? `已添加 ${draft.items.length} 个文件 · 点击继续多选追加`
                          : '点击多选上传作品图片或视频（支持一次选多张）'}
                      <small>支持多图连选、多段视频或图文混排，单文件最大 1GB</small>
                      {uploadState?.key === 'media' && (
                        <span className="upload-progress" aria-hidden="true">
                          <i style={{ width: `${uploadState.percent}%` }} />
                        </span>
                      )}
                    </span>
                    <input
                      aria-label="上传作品图片或视频"
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/avif,video/mp4,video/webm,video/quicktime"
                      disabled={busy}
                      onChange={(e) => {
                        const fl = e.target.files;
                        multiFileUpload(fl);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                  {Array.isArray(draft.items) && draft.items.length > 0 && (
                    <div className="draft-media-list">
                      {draft.items.map((it: MediaItem, idx: number) => {
                        const preview = it.type?.startsWith('image/')
                          ? resolveBackendUrl(it.url)
                          : it.cover
                            ? resolveBackendUrl(it.cover)
                            : '';
                        const isCover = draft.cover && (draft.cover === it.url || draft.cover === it.cover);
                        return (
                          <div className="draft-media-item" key={it.url + idx}>
                            {preview ? (
                              <img src={preview} alt="" />
                            ) : (
                              <span className="thumb-video-icon">
                                <VideoIcon />
                              </span>
                            )}
                            <span className="draft-media-idx">{idx + 1}</span>
                            <div className="draft-media-ops">
                              <button
                                type="button"
                                className={isCover ? 'is-cover' : ''}
                                onClick={() =>
                                  setDraft((d: any) => ({
                                    ...d,
                                    cover: it.type?.startsWith('image/') ? it.url : it.cover || d.cover,
                                  }))
                                }
                              >
                                {isCover ? '当前封面' : '设为封面'}
                              </button>
                              <button
                                type="button"
                                aria-label="删除该媒体"
                                onClick={() =>
                                  setDraft((d: any) => {
                                    const next = (d.items || []).filter((_: any, i: number) => i !== idx);
                                    const first = next[0];
                                    return {
                                      ...d,
                                      items: next,
                                      media: first?.url || '',
                                      type: first?.type || '',
                                      cover:
                                        d.cover === it.url || d.cover === it.cover
                                          ? first?.cover || first?.url || ''
                                          : d.cover,
                                    };
                                  })
                                }
                              >
                                <Cross2Icon />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {Array.isArray(draft.items) && draft.items.length >= 2 && (
                    <label className="field">
                      <span>封面展示样式</span>
                      <select
                        value={draft.coverStyle || 'auto'}
                        onFocus={() => onNavigate()}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraft((d: any) => ({ ...d, coverStyle: val }));
                        }}
                      >
                        <option value="auto">多联拼图封面（自动展示前 2–3 张）</option>
                        <option value="single">单图封面（仅展示指定主封面）</option>
                      </select>
                    </label>
                  )}
                  {uploadField(
                    '自定义单独封面图（选填）',
                    'cover',
                    'image/png,image/jpeg,image/webp,image/heic,image/avif',
                  )}
                  <label className="field">
                    <span>关联项目</span>
                    <select
                      value={draft.projectId || ''}
                      onFocus={() => onNavigate()}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((d: any) => ({ ...d, projectId: val }));
                      }}
                    >
                      <option value="">独立作品</option>
                      {data.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  {draft.id && (
                    <button
                      type="button"
                      className="danger delete-inline"
                      disabled={busy}
                      onClick={() => open('delete-work', draft)}
                    >
                      <TrashIcon />
                      删除该作品
                    </button>
                  )}
                </>
              ) : modal === 'project' ? (
                <>
                  {textField('项目名称', 'title', false, 'text', '例如：借命30天')}
                  {textField('故事梗概', 'synopsis', true, 'text', '写下一句话概念，再展开你的故事…')}
                  {selectField('当前阶段', 'stage', stages)}
                  {uploadField('上传项目封面', 'cover', 'image/png,image/jpeg,image/webp,image/heic,image/avif')}
                </>
              ) : modal === 'shot' ? (
                <>
                  {textField('镜头名称', 'title', false, 'text', '例如：雨夜街口')}
                  {uploadField('上传分镜画面', 'image', 'image/png,image/jpeg,image/webp,image/heic,image/avif')}
                  {selectField('景别', 'size', ['远景', '全景', '中景', '近景', '特写'])}
                  {selectField('运镜', 'motion', ['固定镜头', '缓慢推进', '拉远', '跟拍', '摇镜', '手持'])}
                  {textField('时长（秒）', 'seconds', false, 'number')}
                  {textField('画面 / 对白 / 声音提示', 'note', true)}
                </>
              ) : modal === 'delete-shot' ? (
                <>
                  <p>确认删除分镜“{draft.title}”？此操作无法撤销。</p>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      perform(async () => {
                        await commit({
                          ...data,
                          projects: data.projects.map((p) =>
                            p.id === projectId ? { ...p, shots: p.shots.filter((s) => s.id !== draft.id) } : p,
                          ),
                        });
                        close();
                        notify('分镜已删除');
                      })
                    }
                  >
                    确认删除
                  </button>
                </>
              ) : modal === 'delete-work' ? (
                <>
                  <p>确认删除作品“{draft.title}”？若已发布，其公开分享链接也会一并撤回。</p>
                  <button className="primary" disabled={busy} onClick={() => deleteWork(draft)}>
                    确认删除作品
                  </button>
                </>
              ) : modal === 'publish' ? (
                <>
                  <p>将“{draft.title}”发布为可通过链接或扫码直接观看的展映页面。项目梗概、分镜和收藏素材不会随作品公开。</p>
                  <button className="primary" disabled={busy} onClick={() => publish(draft)}>
                    {busy ? '正在发布…' : '确认发布并生成二维码'}
                  </button>
                  {draft.published && (
                    <button className="danger" disabled={busy} onClick={() => publish(draft, true)}>
                      撤回公开链接
                    </button>
                  )}
                </>
              ) : modal === 'resource' ? (
                <>
                  {textField('素材标题', 'title')}
                  {textField('来源链接（https://）', 'url', false, 'url', 'https://')}
                  {textField(library === '灵感' ? '作者 / 收藏理由' : '作者 / 授权 / 使用备注', 'note', true)}
                  {draft.kind === '声音' && uploadField('上传音乐或音效', 'media', 'audio/*,video/mp4')}
                  <label className="field">
                    <span>关联项目</span>
                    <select
                      value={draft.projectId || ''}
                      onFocus={() => onNavigate()}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraft((d: any) => ({ ...d, projectId: val }));
                      }}
                    >
                      <option value="">暂不关联</option>
                      {data.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              ) : modal === 'share' ? (
                <div className="share-box">
                  <QrCodeView value={draft.url || ''} />
                  <p className="connect-caption">微信扫一扫或手机浏览器扫码，无需登录即可直接观看</p>
                  <textarea readOnly rows={2} value={draft.url || ''} onFocus={(e) => e.currentTarget.select()} />
                  <div className="actions">
                    <button
                      className="primary"
                      onClick={async () => {
                        const ok = await copyTextToClipboard(draft.url || '');
                        notify(ok ? '展映链接已复制' : '请长按上方文本框复制');
                      }}
                    >
                      <CopyIcon />
                      复制分享链接
                    </button>
                    {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                      <button
                        className="secondary-btn"
                        onClick={() => {
                          navigator.share({ title: draft.title || 'Bezalel 作品展映', url: draft.url }).catch(() => {});
                        }}
                      >
                        <Share1Icon />
                        系统分享
                      </button>
                    )}
                  </div>
                  <a className="list-row" href={draft.localUrl || draft.url}>
                    <ExternalLinkIcon />
                    <span>直接打开预览公开展映页</span>
                    <ArrowRightIcon />
                  </a>
                </div>
              ) : null}
            </div>
            {modalFooter}
          </section>
        </div>
      )}
    </div>
  );
}
