import type { SavedSession, Tokens } from './contracts';

export class ApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export class MutationOutcomeUnknown extends ApiError {
  constructor(message = 'The server could not confirm the result. Refresh this load and check its status before trying again.') { super(message, 0); }
}
type Options = {
  baseUrl: string;
  storage: { read(): Promise<SavedSession | null>; write(value: SavedSession): Promise<void>; clear(): Promise<void> };
  fetcher?: typeof fetch;
  onExpired?: () => void;
};

export function assertLiveReadOnly(baseUrl: string, method = 'GET') {
  const host = new URL(baseUrl).hostname.toLowerCase().replace(/\.$/, '');
  const live = host === 'centralfleet.ca' || host.endsWith('.centralfleet.ca');
  if (live && !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) {
    throw new ApiError('Live Central Fleet is read-only during development. Use the local Docker backend for sign-in and changes.', 403);
  }
}

export function validateBaseUrl(raw: string, allowLocalHttp: boolean) {
  const url = new URL(raw);
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('Use only the API server origin, for example https://staging.example.com.');
  }
  // Private network addresses, including 100.64.0.0/10 (used by some Wi-Fi networks and phone hotspots).
  const local = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+)$/.test(url.hostname);
  if (url.protocol !== 'https:' && !(allowLocalHttp && local && url.protocol === 'http:')) {
    throw new Error('Use HTTPS. Local HTTP is allowed only in development on a private network.');
  }
  return url.origin;
}

export type DownloadedFile = { bytes: ArrayBuffer; contentType: string };
export const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024;
async function failure(response: Response): Promise<never> {
  const data = await response.json().catch(() => null);
  throw new ApiError(typeof data?.error === 'string' ? data.error : `Request failed (${response.status}).`, response.status);
}
async function parseJson<T>(response: Response): Promise<T> {
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.ok === false) {
    throw new ApiError(typeof data?.error === 'string' ? data.error : `Request failed (${response.status}).`, response.status);
  }
  if (!data || typeof data !== 'object') throw new ApiError('The server returned an unexpected response.', 502);
  return data as T;
}
async function parseFile(response: Response): Promise<DownloadedFile> {
  if (!response.ok) return failure(response);
  const declared = Number(response.headers.get('content-length'));
  if (declared > MAX_DOWNLOAD_BYTES) throw new ApiError('This document is too large to open on the phone. Use the web portal.', 413);
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > MAX_DOWNLOAD_BYTES) throw new ApiError('This document is too large to open on the phone. Use the web portal.', 413);
  if (!bytes.byteLength) throw new ApiError('The document is empty.', 502);
  return { bytes, contentType: response.headers.get('content-type')?.split(';')[0].trim() || 'application/octet-stream' };
}

// Only idempotent reads are replayed. Mutations need a server idempotency contract first.
export class ApiClient {
  private accessToken: string | null = null;
  private saved: SavedSession | null = null;
  private pendingRevocation: SavedSession | null = null;
  private refreshFlight: Promise<void> | null = null;
  private generation = 0;
  private storageTask: Promise<void> = Promise.resolve();
  private fetcher: typeof fetch;
  private pendingWrites = new Set<string>();
  constructor(private options: Options) {
    // Browser fetch requires its Window receiver; don't call it as an ApiClient method.
    this.fetcher = options.fetcher ?? ((input, init) => globalThis.fetch(input, init));
  }
  get accountType() { return this.saved?.accountType ?? null; }
  private withStorage<T>(task: () => Promise<T>): Promise<T> {
    const next = this.storageTask.then(task);
    this.storageTask = next.then(() => {}, () => {});
    return next;
  }

  private async send<T>(path: string, init: RequestInit = {}, timeoutMs = 20000, parse: (response: Response) => Promise<T> = parseJson): Promise<T> {
    // Login, refresh and logout also write server records. Block before any network call.
    assertLiveReadOnly(this.options.baseUrl, init.method);
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    init.signal?.addEventListener('abort', onAbort, { once: true });
    if (init.signal?.aborted) controller.abort();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await this.fetcher(this.options.baseUrl + path, {
        ...init, signal: controller.signal, credentials: 'omit', redirect: 'error',
        headers: { Accept: 'application/json', ...(init.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
      });
      return await parse(response);
    } catch (error) {
      if (controller.signal.aborted && !init.signal?.aborted) throw new ApiError('Connection timed out. Please try again.', 0);
      throw error;
    } finally {
      clearTimeout(timer);
      init.signal?.removeEventListener('abort', onAbort);
    }
  }

  private async accept(tokens: Tokens, accountType: SavedSession['accountType'], generation: number) {
    if (!tokens.access_token || !tokens.refresh_token) throw new ApiError('Invalid authentication response.', 502);
    if (generation !== this.generation) throw new ApiError('Session has changed. Please sign in again.', 401);
    const saved = { refreshToken: tokens.refresh_token, accountType };
    // Persist rotation before exposing the new access token.
    await this.withStorage(async () => {
      if (generation !== this.generation) throw new ApiError('Session ended.', 401);
      await this.options.storage.write(saved);
      if (generation !== this.generation) { await this.options.storage.clear(); throw new ApiError('Session ended.', 401); }
      this.saved = saved;
      this.accessToken = tokens.access_token;
    });
  }

  async login(email: string, password: string) {
    const generation = ++this.generation;
    const tokens = await this.send<Tokens>('/api/mobile/auth/login', { method: 'POST', body: JSON.stringify({ email: email.trim(), password }) });
    if (!['carrier', 'customer', 'admin'].includes(tokens.account_type ?? '')) throw new ApiError('Unsupported account type.', 403);
    await this.accept(tokens, tokens.account_type!, generation);
    return this.saved!;
  }
  async restore() {
    this.saved = await this.withStorage(() => this.options.storage.read());
    if (this.saved) await this.refresh();
    return this.saved;
  }
  /**
   * Like restore(), but when the server cannot be reached (no signal at the lot) the saved session is kept so
   * the person can read what this phone already has. Nothing is sent until a fresh token is obtained; a
   * sign-in the server has ended (401/403 on refresh) still signs out at once.
   */
  async restoreAllowingOffline(): Promise<{ saved: SavedSession; offline: boolean } | null> {
    this.saved = await this.withStorage(() => this.options.storage.read());
    if (!this.saved) return null;
    try { await this.refresh(); return { saved: this.saved!, offline: false }; }
    catch (error) {
      if (this.saved && (!(error instanceof ApiError) || error.status === 0)) return { saved: this.saved, offline: true };
      throw error;
    }
  }
  /** After an offline start: get a token before the first write (reads refresh on their own 401). */
  async ensureFresh() {
    if (!this.accessToken && this.saved) await this.refresh();
  }
  /** ensureFresh for a write that already holds its pendingWrites key: on failure the key is released and nothing was sent. */
  private async freshForWrite(key: string) {
    try { await this.ensureFresh(); }
    catch (error) {
      this.pendingWrites.delete(key);
      if (error instanceof ApiError && error.status !== 0) throw error;
      throw new ApiError('Could not reach the server, so nothing was sent. Try again when you have signal.', 0);
    }
  }
  private refresh(): Promise<void> {
    if (this.refreshFlight) return this.refreshFlight;
    const saved = this.saved;
    if (!saved) return Promise.reject(new ApiError('Please sign in again.', 401));
    const generation = this.generation;
    this.refreshFlight = (async () => {
      try {
        const tokens = await this.send<Tokens>('/api/mobile/auth/refresh', { method: 'POST', body: JSON.stringify({ refresh_token: saved.refreshToken }) });
        await this.accept(tokens, saved.accountType, generation);
      } catch (error) {
        if (error instanceof ApiError && (error.status === 401 || error.status === 403) && generation === this.generation) {
          this.accessToken = null;
          this.saved = null;
          await this.withStorage(() => this.options.storage.clear());
          this.options.onExpired?.();
        }
        throw error;
      }
    })().finally(() => { this.refreshFlight = null; });
    return this.refreshFlight;
  }
  /**
   * Customer dealership switch. The active dealership is part of the signed tokens, so the server
   * consumes this refresh token and returns a pair for the chosen dealership. A new generation
   * starts first: reads still in flight for the old dealership can no longer refresh or be stored.
   * Sent once. If the answer is lost, the old refresh token may already be used up; the next read
   * then asks the person to sign in again (never a silent mix of two dealerships).
   */
  async switchOrganization(organizationId: string) {
    if (this.refreshFlight) await this.refreshFlight.catch(() => {});
    const saved = this.saved;
    if (!saved || saved.accountType !== 'customer') throw new ApiError('Only customer accounts can switch dealership.', 403);
    const generation = ++this.generation;
    this.accessToken = null;
    try {
      const tokens = await this.send<Tokens>('/api/mobile/auth/switch-organization', { method: 'POST', body: JSON.stringify({ refresh_token: saved.refreshToken, organization_id: organizationId }) });
      await this.accept(tokens, 'customer', generation);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401 && generation === this.generation) {
        this.saved = null;
        await this.withStorage(() => this.options.storage.clear());
        this.options.onExpired?.();
      }
      if (error instanceof TypeError || (error instanceof ApiError && (error.status === 0 || error.status >= 500))) {
        throw new MutationOutcomeUnknown('The switch could not be confirmed. Pull down to refresh; if you are asked to sign in, sign in again.');
      }
      throw error;
    }
  }
  get<T>(path: string, signal?: AbortSignal): Promise<T> { return this.authorizedRead<T>(path, signal); }
  /** Authenticated binary read, such as a shared load document. Read-only, so it may refresh once on 401. */
  getFile(path: string, signal?: AbortSignal): Promise<DownloadedFile> { return this.authorizedRead(path, signal, parseFile, 90000); }
  private async authorizedRead<T>(path: string, signal?: AbortSignal, parse: (response: Response) => Promise<T> = parseJson, timeoutMs = 20000): Promise<T> {
    const generation = this.generation;
    const token = this.accessToken;
    try {
      return await this.send<T>(path, { signal, headers: { Authorization: `Bearer ${token ?? ''}` } }, timeoutMs, parse);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401 || !this.saved || generation !== this.generation) throw error;
      // A different request may already have refreshed this expired token.
      if (token === this.accessToken) await this.refresh();
      if (generation !== this.generation) throw new ApiError('Session ended.', 401);
      return this.send<T>(path, { signal, headers: { Authorization: `Bearer ${this.accessToken}` } }, timeoutMs, parse);
    }
  }
  async logout() {
    const saved = this.saved ?? this.pendingRevocation;
    this.pendingRevocation = saved;
    ++this.generation;
    this.accessToken = null;
    this.saved = null;
    // Local removal is required even when server revocation cannot be reached.
    await this.withStorage(() => this.options.storage.clear());
    if (saved) await this.send('/api/mobile/auth/logout', { method: 'POST', body: JSON.stringify({ refresh_token: saved.refreshToken }) });
    this.pendingRevocation = null;
  }
  async mutate<T>(method: 'POST' | 'PATCH', path: string, body: unknown, version: string): Promise<T> {
    const key = method + ' ' + path;
    if (this.pendingWrites.has(key)) throw new ApiError('This action is already being submitted.', 409);
    if (!version) throw new ApiError('Refresh this load before submitting an action.', 409);
    this.pendingWrites.add(key);
    await this.freshForWrite(key);
    try {
      // Exactly one submission. A timeout can follow a committed change; never replay it automatically.
      return await this.send<T>(path, { method, body: JSON.stringify(body), headers: {
        Authorization: `Bearer ${this.accessToken ?? ''}`, 'x-load-version': version,
      } });
    } catch (error) {
      if (error instanceof TypeError || (error instanceof ApiError && (error.status === 0 || error.status >= 500))) throw new MutationOutcomeUnknown();
      throw error;
    } finally { this.pendingWrites.delete(key); }
  }
  /**
   * A carrier write that is not tied to a load version (profile, documents, quotes, tracking).
   * Sent exactly once like mutate(). A 401 means the server rejected the sign-in before doing anything:
   * the token is refreshed, but the write is not replayed; the person taps again.
   */
  async write<T>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const key = method + ' ' + path;
    if (this.pendingWrites.has(key)) throw new ApiError('This action is already being submitted.', 409);
    this.pendingWrites.add(key);
    await this.freshForWrite(key);
    const token = this.accessToken;
    try {
      return await this.send<T>(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }), headers: { Authorization: `Bearer ${token ?? ''}` } });
    } catch (error) {
      if (error instanceof TypeError || (error instanceof ApiError && (error.status === 0 || error.status >= 500))) {
        throw new MutationOutcomeUnknown('The server could not confirm the result. Refresh and check before trying again.');
      }
      if (error instanceof ApiError && error.status === 401 && this.saved) {
        if (token === this.accessToken) await this.refresh();
        throw new ApiError('Your sign-in was renewed. Nothing was saved yet: tap again to submit.', 401);
      }
      throw error;
    } finally { this.pendingWrites.delete(key); }
  }
  /**
   * Password change. The server signs this person out on their other phones; this phone's own
   * session is named so it stays signed in. Sent once, like write().
   */
  changePassword<T>(method: 'PATCH' | 'POST', path: string, body: Record<string, unknown>): Promise<T> {
    return this.write<T>(method, path, { ...body, keep_refresh_token: this.saved?.refreshToken });
  }
  async upload<T>(path: string, form: FormData, busyMessage = 'A photo is already uploading.'): Promise<T> {
    if (this.pendingWrites.has(path)) throw new ApiError(busyMessage, 409);
    this.pendingWrites.add(path);
    await this.freshForWrite(path);
    try { return await this.send<T>(path, { method: 'POST', body: form, headers: { Authorization: `Bearer ${this.accessToken ?? ''}` } }, 90000); }
    catch (error) {
      if (error instanceof TypeError || (error instanceof ApiError && (error.status === 0 || error.status >= 500))) throw new MutationOutcomeUnknown();
      throw error;
    } finally { this.pendingWrites.delete(path); }
  }
}
