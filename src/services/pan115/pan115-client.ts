import axios, { create, AxiosInstance } from 'axios';
import { pan115Storage } from '../storage/storage-service';
import {
  obfuscateCredential,
  deobfuscateCredential,
  secureClearCredentials,
} from '../storage/credential-security';
import { parseNfo, NfoMetadata } from '../../core/nfo/nfo-parser';
import { NfoSettingsStorageService } from '../storage/nfo-settings';
import { isTimeoutError, withTimeout } from '../network/timeout-helper';

export interface Pan115User {
  userId: string;
  userName: string;
  userFace?: string;
  totalSpace?: number;
  usedSpace?: number;
  vipLevel?: number;
}

export interface Pan115File {
  id: string; // fid or cid
  name: string;
  isFolder: boolean;
  size: number;
  pickcode: string;
  sha1?: string;
  isVideo: boolean;
  isNfo: boolean;
  isImage: boolean;
  updateTime?: number;
  thumbUrl?: string;
}

export interface Pan115MediaItem {
  videoFile: Pan115File;
  nfoFile?: Pan115File;
  nfoMetadata?: NfoMetadata;
  posterFile?: Pan115File;
  posterUrl?: string;
  backdropUrl?: string;
}

export interface QrCodeToken {
  uid: string;
  time: number;
  sign: string;
  qrcodeUrl: string;
}

export type QrCodeStatus = 'waiting' | 'scanned' | 'success' | 'expired' | 'cancelled';

const STORAGE_KEYS = {
  COOKIES: '115_cookies',
  USER_INFO: '115_user_info',
};

const DEFAULT_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

const VIDEO_EXTENSIONS = new Set([
  'mp4',
  'mkv',
  'avi',
  'mov',
  'wmv',
  'flv',
  'webm',
  'm4v',
  'ts',
  'iso',
  'rmvb',
]);
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp']);

export class Pan115Client {
  private static instance: Pan115Client;
  private cookies: string = '';
  private axiosClient: AxiosInstance;
  private currentUser: Pan115User | null = null;

  private constructor() {
    this.cookies = deobfuscateCredential(pan115Storage.getString(STORAGE_KEYS.COOKIES) || '');
    const cachedUser = pan115Storage.getString(STORAGE_KEYS.USER_INFO);
    if (cachedUser) {
      try {
        this.currentUser = JSON.parse(cachedUser);
      } catch {
        this.currentUser = null;
      }
    }

    this.axiosClient = create({
      timeout: 15000,
      headers: {
        'User-Agent': DEFAULT_UA,
      },
    });

    this.axiosClient.interceptors.request.use((config) => {
      if (this.cookies) {
        config.headers.Cookie = this.cookies;
      }
      return config;
    });
  }

  public static getInstance(): Pan115Client {
    if (!Pan115Client.instance) {
      Pan115Client.instance = new Pan115Client();
    }
    return Pan115Client.instance;
  }

  public getCookies(): string {
    return this.cookies;
  }

  public reloadFromStorage(): void {
    this.cookies = deobfuscateCredential(pan115Storage.getString(STORAGE_KEYS.COOKIES) || '');
    const cachedUser = pan115Storage.getString(STORAGE_KEYS.USER_INFO);
    if (cachedUser) {
      try {
        this.currentUser = JSON.parse(cachedUser);
      } catch {
        this.currentUser = null;
      }
    } else {
      this.currentUser = null;
    }
  }

  public setCookies(cookies: string): void {
    this.cookies = cookies.trim();
    pan115Storage.setString(STORAGE_KEYS.COOKIES, obfuscateCredential(this.cookies));
  }

  public isLoggedIn(): boolean {
    return !!this.cookies && (this.cookies.includes('UID=') || this.cookies.includes('CID='));
  }

  public getCurrentUser(): Pan115User | null {
    return this.currentUser;
  }

  public logout(): void {
    this.cookies = '';
    this.currentUser = null;
    secureClearCredentials(pan115Storage, [STORAGE_KEYS.COOKIES, STORAGE_KEYS.USER_INFO]);
  }

  /**
   * 1. QR Code Login: Step 1 - Fetch Token & QR Code Image URL
   */
  public async getQrCodeToken(): Promise<QrCodeToken> {
    const controller = new AbortController();
    const res = await withTimeout(
      axios.get('https://qrcodeapi.115.com/api/1.0/web/1.0/token/', {
        timeout: 10000,
        signal: controller.signal,
      }),
      10000,
      {
        onTimeout: () => controller.abort(),
        message: '获取 115 登录二维码超时，请检查网络连接',
      }
    );
    if (res.data?.state === 1 && res.data?.data) {
      const { uid, time, sign, qrcode } = res.data.data;
      return {
        uid,
        time,
        sign,
        qrcodeUrl: qrcode || `https://qrcodeapi.115.com/api/1.0/mac/1.0/qrcode?uid=${uid}`,
      };
    }
    throw new Error(res.data?.msg || '获取 115 登录二维码失败');
  }

  /**
   * 1. QR Code Login: Step 2 - Poll QR Code Status
   */
  public async checkQrCodeStatus(
    uid: string,
    sign: string,
    time: number
  ): Promise<{ status: QrCodeStatus; user?: Pan115User; errorMsg?: string }> {
    try {
      const controller = new AbortController();
      const res = await withTimeout(
        axios.get('https://qrcodeapi.115.com/get/status/', {
          params: { uid, sign, time, _: Date.now() },
          timeout: 10000,
          signal: controller.signal,
        }),
        10000,
        {
          onTimeout: () => controller.abort(),
        }
      );

      const resData = res.data;
      const statusCode = resData?.data?.status;

      if (statusCode === 0) {
        return { status: 'waiting' };
      } else if (statusCode === 1) {
        return { status: 'scanned' };
      } else if (statusCode === 2) {
        // Confirmed! Extract cookies
        const cookieObj = resData.data?.cookie;
        let cookieString = '';
        if (cookieObj && typeof cookieObj === 'object') {
          cookieString = Object.entries(cookieObj)
            .map(([k, v]) => `${k}=${v}`)
            .join('; ');
        }

        if (!cookieString && res.headers['set-cookie']) {
          cookieString = res.headers['set-cookie'].join('; ');
        }

        if (cookieString) {
          this.setCookies(cookieString);
        }

        const user: Pan115User = {
          userId: String(resData.data?.user_id || ''),
          userName: String(resData.data?.user_name || '115用户'),
        };
        this.currentUser = user;
        pan115Storage.setString(STORAGE_KEYS.USER_INFO, JSON.stringify(user));

        return { status: 'success', user };
      } else if (statusCode === -1) {
        return { status: 'expired', errorMsg: '二维码已过期，请刷新' };
      } else if (statusCode === -2) {
        return { status: 'cancelled', errorMsg: '扫码已被取消' };
      }

      return { status: 'waiting' };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '检查扫码状态失败';
      return { status: 'waiting', errorMsg: msg };
    }
  }

  /**
   * Validates current login session by requesting user profile or root directory
   */
  public async checkLoginStatus(options?: { throwOnTimeout?: boolean }): Promise<boolean> {
    if (!this.isLoggedIn()) return false;
    const controller = new AbortController();
    try {
      const res = await withTimeout(
        this.axiosClient.get(
          'https://webapi.115.com/files?aid=1&cid=0&limit=1&format=json',
          { signal: controller.signal }
        ),
        10000,
        {
          onTimeout: () => controller.abort(),
        }
      );
      if (res.data?.state === true) {
        return true;
      }
      return false;
    } catch (err) {
      if (options?.throwOnTimeout && isTimeoutError(err)) {
        throw new Error('连接 115 网盘超时，请检查网络连接');
      }
      return false;
    }
  }

  /**
   * Fetches files and folders under directory `cid` (0 for root)
   */
  public async getFiles(cid: string = '0', offset: number = 0, limit: number = 100): Promise<Pan115File[]> {
    if (!this.isLoggedIn()) {
      throw new Error('115 网盘未登录，请先登录');
    }

    const controller = new AbortController();
    const res = await withTimeout(
      this.axiosClient.get('https://webapi.115.com/files', {
        params: {
          aid: 1,
          cid,
          o: 'user_ptime',
          asc: 0,
          offset,
          show_dir: 1,
          limit,
          format: 'json',
        },
        signal: controller.signal,
      }),
      15000,
      {
        onTimeout: () => controller.abort(),
        message: '加载 115 目录超时，请检查网络连接',
      }
    );

    if (res.data?.state === false) {
      throw new Error(res.data?.error || res.data?.msg || '加载 115 目录失败');
    }

    const rawList = res.data?.data || [];
    const files: Pan115File[] = rawList.map((item: Record<string, unknown>) => {
      const isFolder = item.tp === 0 || !item.fid;
      const id = String(item.cid || item.fid || '');
      const name = String(item.n || item.name || '');
      const size = Number(item.s || item.size || 0);
      const pickcode = String(item.pc || item.pick_code || '');
      const sha1 = String(item.sha || item.sha1 || '');

      const ext = name.split('.').pop()?.toLowerCase() || '';
      const isVideo = !isFolder && (VIDEO_EXTENSIONS.has(ext) || item.iv === 1);
      const isNfo = !isFolder && ext === 'nfo';
      const isImage = !isFolder && IMAGE_EXTENSIONS.has(ext);

      return {
        id,
        name,
        isFolder,
        size,
        pickcode,
        sha1,
        isVideo,
        isNfo,
        isImage,
        updateTime: Number(item.t || item.user_ptime || 0),
        thumbUrl: typeof item.u === 'string' ? item.u : undefined,
      };
    });

    return files;
  }

  /**
   * Resolves direct download link for a file by pickcode
   */
  public async getFileDownloadUrl(
    pickcode: string
  ): Promise<{ downloadUrl: string; headers: Record<string, string> }> {
    if (!this.isLoggedIn()) {
      throw new Error('115 网盘未登录');
    }

    const controller = new AbortController();
    const res = await withTimeout(
      this.axiosClient.get('https://webapi.115.com/files/download', {
        params: { pickcode },
        signal: controller.signal,
      }),
      15000,
      {
        onTimeout: () => controller.abort(),
        message: '获取 115 直链超时，请检查网络连接',
      }
    );

    const fileUrl = res.data?.file_url;
    if (!fileUrl) {
      throw new Error(res.data?.msg || '获取 115 下载/播放直链失败');
    }

    return {
      downloadUrl: fileUrl,
      headers: {
        'User-Agent': DEFAULT_UA,
        Cookie: this.cookies,
      },
    };
  }

  /**
   * Downloads and parses small text file (e.g. .nfo)
   */
  public async fetchNfoContent(pickcode: string): Promise<string> {
    const { downloadUrl, headers } = await this.getFileDownloadUrl(pickcode);
    const controller = new AbortController();
    const res = await withTimeout(
      axios.get<string>(downloadUrl, {
        responseType: 'text',
        timeout: 10000,
        headers,
        signal: controller.signal,
      }),
      10000,
      {
        onTimeout: () => controller.abort(),
      }
    );
    return res.data;
  }

  /**
   * Scans a directory file list, locates .nfo files & poster images,
   * parses metadata and matches them with video files.
   */
  public async enrichDirectoryMedia(files: Pan115File[]): Promise<Pan115MediaItem[]> {
    const videoFiles = files.filter((f) => f.isVideo);
    if (videoFiles.length === 0) return [];

    const nfoFiles = files.filter((f) => f.isNfo);
    const imageFiles = files.filter((f) => f.isImage);

    // Global movie.nfo or tvshow.nfo in this folder
    const globalMovieNfo = nfoFiles.find(
      (f) => f.name.toLowerCase() === 'movie.nfo' || f.name.toLowerCase() === 'tvshow.nfo'
    );
    const globalPoster = imageFiles.find((f) => {
      const lower = f.name.toLowerCase();
      return (
        lower === 'poster.jpg' ||
        lower === 'folder.jpg' ||
        lower === 'cover.jpg' ||
        lower.endsWith('-poster.jpg')
      );
    });
    const globalFanart = imageFiles.find((f) => {
      const lower = f.name.toLowerCase();
      return lower === 'fanart.jpg' || lower.endsWith('-fanart.jpg');
    });

    const results: Pan115MediaItem[] = [];
    const nfoSettings = NfoSettingsStorageService.getSettings();
    const nfoCache = new Map<string, NfoMetadata | undefined>();
    const MAX_DISTINCT_NFO_FETCHES = 15;

    for (const video of videoFiles) {
      const baseName = video.name.substring(0, video.name.lastIndexOf('.')) || video.name;

      // Matched NFO: specific name `${baseName}.nfo` or global movie.nfo
      const specificNfo = nfoFiles.find(
        (f) => f.name.toLowerCase() === `${baseName.toLowerCase()}.nfo`
      );
      const targetNfo = specificNfo || globalMovieNfo;

      // Matched Poster
      const specificPoster = imageFiles.find((f) => {
        const lower = f.name.toLowerCase();
        return (
          lower === `${baseName.toLowerCase()}-poster.jpg` ||
          lower === `${baseName.toLowerCase()}.jpg` ||
          lower === `${baseName.toLowerCase()}-thumb.jpg`
        );
      });
      const targetPoster = specificPoster || globalPoster;

      let nfoMetadata: NfoMetadata | undefined;
      if (targetNfo && nfoSettings.enableNfoScraping) {
        if (nfoCache.has(targetNfo.pickcode)) {
          nfoMetadata = nfoCache.get(targetNfo.pickcode);
        } else if (nfoCache.size < MAX_DISTINCT_NFO_FETCHES) {
          try {
            const xml = await this.fetchNfoContent(targetNfo.pickcode);
            nfoMetadata = parseNfo(xml);
          } catch {
            // Fallback if NFO fetch fails
            nfoMetadata = undefined;
          }
          nfoCache.set(targetNfo.pickcode, nfoMetadata);
        }
      }

      // Poster resolution
      let posterUrl: string | undefined;
      if (nfoSettings.preferNfoPoster && nfoMetadata?.poster) {
        posterUrl = nfoMetadata.poster;
      } else if (targetPoster) {
        posterUrl = targetPoster.thumbUrl;
      } else {
        posterUrl = nfoMetadata?.poster;
      }

      let backdropUrl = nfoMetadata?.fanart;
      if (!backdropUrl && globalFanart) {
        backdropUrl = globalFanart.thumbUrl;
      }

      results.push({
        videoFile: video,
        nfoFile: targetNfo,
        nfoMetadata,
        posterFile: targetPoster,
        posterUrl,
        backdropUrl,
      });
    }

    return results;
  }
}

export const pan115Client = Pan115Client.getInstance();
