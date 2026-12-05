import fs from 'fs/promises';
import fsSync from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import ffmpegStatic from 'ffmpeg-static';
import { PermissionGrantResult, PermissionSubjectType, RobloxConfig, RobloxUploadResult } from '../types/index.js';

const ROBLOX_ASSETS_API = 'https://apis.roblox.com/assets/v1/assets';
const ROBLOX_OPERATIONS_API = 'https://apis.roblox.com/assets/v1';
const ROBLOX_ASSET_PERMISSIONS_API = 'https://apis.roblox.com/asset-permissions-api/v1/assets/permissions';
const VALID_SUBJECT_TYPES: PermissionSubjectType[] = ['Universe', 'User', 'Group'];

const CACHE_MAX_SIZE = 2000;
const DURATION_CACHE_TTL_MS = 10 * 60 * 1000;
const PLAYABLE_CACHE_TTL_MS = 5 * 60 * 1000;
const ASSET_DETAIL_CACHE_TTL_MS = 60 * 1000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

interface RobloxAssetDetailSnapshot {
  moderationState?: string;
  state?: string;
  displayName?: string;
  revisionId?: string;
  updatedTime?: string;
}

const audioDurationCache = new Map<string, CacheEntry<number>>();
const assetPlayableCache = new Map<string, CacheEntry<boolean>>();
const assetDetailCache = new Map<string, CacheEntry<RobloxAssetDetailSnapshot>>();

async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  maxRetries = 4,
  timeoutMs = 8000
): Promise<Response> {
  let lastRes: Response | null = null;
  let lastErr: any = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        ...options,
        signal: options.signal || AbortSignal.timeout(timeoutMs)
      });
      if (res.status !== 429 && res.status < 500) {
        return res;
      }
      lastRes = res;
      if (attempt < maxRetries) {
        const retryAfterRaw = res.headers.get('retry-after');
        const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : NaN;
        const waitMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
          ? Math.min(retryAfterSec * 1000, 6000)
          : Math.min(600 * Math.pow(2, attempt), 5000);
        await new Promise(r => setTimeout(r, waitMs));
      }
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise(r => setTimeout(r, Math.min(500 * Math.pow(2, attempt), 4000)));
      }
    }
  }

  if (lastRes) return lastRes;
  throw lastErr || new Error('Request failed');
}

async function fetchRobloxAssetDetail(
  assetId: string,
  authHeaders: Record<string, string>
): Promise<RobloxAssetDetailSnapshot | null> {
  if (Object.keys(authHeaders).length === 0) return null;
  const cached = getCachedValue(assetDetailCache, assetId);
  if (cached !== undefined) return cached;

  try {
    const res = await fetchWithRetry(`${ROBLOX_ASSETS_API}/${assetId}`, {
      method: 'GET',
      headers: authHeaders
    });
    if (!res.ok) return null;

    const detail = await res.json().catch(() => null) as any;
    if (!detail) return null;

    const snapshot: RobloxAssetDetailSnapshot = {
      moderationState: detail.moderationResult?.moderationState
        ? String(detail.moderationResult.moderationState)
        : undefined,
      state: detail.state ? String(detail.state) : undefined,
      displayName: detail.displayName ? String(detail.displayName) : undefined,
      revisionId: detail.revisionId ? String(detail.revisionId) : undefined,
      updatedTime: detail.revisionCreateTime ? String(detail.revisionCreateTime) : undefined
    };
    setCachedValue(assetDetailCache, assetId, snapshot, ASSET_DETAIL_CACHE_TTL_MS);
    return snapshot;
  } catch {
    return null;
  }
}

function getCachedValue<T>(cache: Map<string, CacheEntry<T>>, key: string): T | undefined {
  const entry = cache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCachedValue<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  if (cache.size >= CACHE_MAX_SIZE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function buildRobloxAuthHeaders(auth: { apiKey?: string; accessToken?: string }): Record<string, string> {
  if (auth.accessToken && auth.accessToken.trim()) {
    return { Authorization: `Bearer ${auth.accessToken.trim()}` };
  }
  if (auth.apiKey && auth.apiKey.trim()) {
    return { 'x-api-key': auth.apiKey.trim() };
  }
  return {};
}

export async function validateRobloxCredentials({ apiKey, accessToken, creatorId, creatorType = 'user' }: RobloxConfig): Promise<{ isValid: boolean; reason: string }> {
  const authHeaders = buildRobloxAuthHeaders({ apiKey, accessToken });
  if (Object.keys(authHeaders).length === 0) {
    return { isValid: false, reason: 'Login Roblox OAuth atau Roblox API Key wajib diisi.' };
  }
  if (!creatorId || !creatorId.trim()) {
    return { isValid: false, reason: 'Creator ID (User ID atau Group ID) wajib diisi.' };
  }

  const cleanId = creatorId.trim();

  try {
    const creatorParam = creatorType === 'group'
      ? `creator.groupId=${cleanId}`
      : `creator.userId=${cleanId}`;

    const testUrl = `https://apis.roblox.com/assets/v1/assets?${creatorParam}&maxPageSize=1`;
    const res = await fetch(testUrl, {
      method: 'GET',
      headers: authHeaders
    });

    if (res.status === 401 || res.status === 403) {
      return {
        isValid: false,
        reason: accessToken
          ? 'Sesi OAuth Roblox tidak valid atau izin asset:read / asset:write belum diberikan. Silakan login ulang.'
          : 'User not authenticated: Pastikan API Key benar, memiliki izin Assets (Read & Write) di Roblox Creator Hub, dan IP tidak dibatasi (gunakan 0.0.0.0/0).'
      };
    }

    if (res.status === 400) {
      const body = await res.json().catch(() => ({})) as any;
      return {
        isValid: false,
        reason: body.message || 'Format Creator ID atau parameter tidak valid di Roblox.'
      };
    }

    return { isValid: true, reason: 'Koneksi ke Roblox Open Cloud berhasil!' };
  } catch (err: any) {
    return { isValid: false, reason: `Gagal menghubungi server Roblox: ${err.message}` };
  }
}

export class RobloxForbiddenError extends Error {
  readonly statusCode = 403;
  readonly isForbidden = true;

  constructor(message: string) {
    super(message);
    this.name = 'RobloxForbiddenError';
  }
}

export interface UploadAssetParams {
  filePath: string;
  displayName: string;
  description?: string;
  apiKey?: string;
  accessToken?: string;
  creatorId: string;
  creatorType?: 'user' | 'group';
  durationSec?: number;
}

export async function uploadAudioAsset({ filePath, displayName, description = '', apiKey, accessToken, creatorId, creatorType = 'user', durationSec }: UploadAssetParams): Promise<RobloxUploadResult> {
  if (durationSec && durationSec > 420) {
    throw new Error('Durasi audio melebihi batas maksimum 7 menit untuk Roblox Open Cloud.');
  }

  if (!fsSync.existsSync(filePath)) {
    throw new Error(`File audio tidak ditemukan di path: ${filePath}`);
  }

  const authHeaders = buildRobloxAuthHeaders({ apiKey, accessToken });
  const cleanId = (creatorId || '').trim();

  if (Object.keys(authHeaders).length === 0) {
    throw new Error('Token OAuth atau Roblox API Key tidak boleh kosong.');
  }
  if (!cleanId) {
    throw new Error('Roblox Creator ID tidak boleh kosong.');
  }

  const safeName = displayName ? displayName.slice(0, 50).trim() : 'Audio';
  const safeDesc = description ? description.slice(0, 500).trim() : '';

  const creationContext = {
    creator: creatorType === 'group'
      ? { groupId: cleanId }
      : { userId: cleanId }
  };

  const requestPayload: Record<string, any> = {
    assetType: 'Audio',
    displayName: safeName,
    creationContext
  };
  if (safeDesc) {
    requestPayload.description = safeDesc;
  }

  const fileBuffer = await fs.readFile(filePath);
  const fileName = path.basename(filePath);

  const formData = new FormData();
  formData.append('request', JSON.stringify(requestPayload));
  formData.append('fileContent', new Blob([fileBuffer], { type: 'audio/mpeg' }), fileName);

  console.log(`[ROBLOX] Uploading "${safeName}" to Roblox Open Cloud for ${creatorType} ${cleanId}...`);

  const uploadRes = await fetch(ROBLOX_ASSETS_API, {
    method: 'POST',
    headers: authHeaders,
    body: formData
  });

  const uploadData = await uploadRes.json().catch(() => ({})) as any;

  if (!uploadRes.ok) {
    let errMsg = uploadData.message || uploadData.error || `HTTP ${uploadRes.status}`;
    if (uploadRes.status === 401 || String(errMsg).toLowerCase().includes('not authenticated')) {
      errMsg = accessToken
        ? 'Sesi OAuth Roblox kedaluwarsa atau tidak valid. Silakan login ulang dengan Roblox.'
        : 'User not authenticated (Pastikan API Key memiliki izin Assets:Write di Roblox Creator Hub dan IP diizinkan: 0.0.0.0/0)';
    } else if (uploadRes.status === 403 || String(errMsg).toLowerCase().includes('forbidden')) {
      errMsg = 'Forbidden (Akun/API Key tidak memiliki izin menulis aset untuk Creator ID ini)';
      console.error(`[ROBLOX] Upload failed:`, errMsg);
      throw new RobloxForbiddenError(`Roblox Upload Gagal: ${errMsg}`);
    }
    console.error(`[ROBLOX] Upload failed:`, errMsg);
    throw new Error(`Roblox Upload Gagal: ${errMsg}`);
  }

  if (uploadData.path) {
    const operationPath = uploadData.path;
    console.log(`[ROBLOX] Asset operation queued: ${operationPath}. Polling status...`);
    return await pollOperationStatus(operationPath, authHeaders);
  }

  if (uploadData.assetId || uploadData.response?.assetId) {
    const assetId = uploadData.assetId || uploadData.response.assetId;
    const moderationState = uploadData.response?.moderationResult?.moderationState || 'MODERATION_STATE_APPROVED';
    return {
      assetId: String(assetId),
      assetUrl: `https://create.roblox.com/dashboard/creations/marketplace/${assetId}/configure`,
      moderationState
    };
  }

  throw new Error('Respons dari Roblox tidak memuat ID operasi atau Asset ID yang valid.');
}

async function pollOperationStatus(operationPath: string, authHeaders: Record<string, string>, maxAttempts: number = 20, delayMs: number = 1500): Promise<RobloxUploadResult> {
  const url = `${ROBLOX_OPERATIONS_API}/${operationPath}`;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    await new Promise(r => setTimeout(r, delayMs));

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: authHeaders
      });

      if (!res.ok) {
        console.warn(`[ROBLOX] Poll attempt ${attempt} returned HTTP ${res.status}`);
        continue;
      }

      const data = await res.json() as any;

      if (data.done) {
        if (data.error) {
          throw new Error(data.error.message || 'Operasi Roblox gagal diproses.');
        }

        const asset = data.response;
        if (!asset || !asset.assetId) {
          throw new Error('Roblox menyelesaikan operasi tetapi tidak mengembalikan Asset ID.');
        }

        const assetId = String(asset.assetId);
        const moderationState = asset.moderationResult?.moderationState || 'MODERATION_STATE_APPROVED';
        console.log(`[ROBLOX] Asset successfully published! Asset ID: ${assetId} (${moderationState})`);

        return {
          assetId,
          assetUrl: `https://create.roblox.com/dashboard/creations/marketplace/${assetId}/configure`,
          moderationState
        };
      }
    } catch (err) {
      if (attempt === maxAttempts) throw err;
    }
  }

  throw new Error('Waktu tunggu proses Roblox melebihi batas (Timeout 30 detik).');
}


export function parseNumericIds(input: string | string[] | undefined | null): string[] {
  if (!input) return [];
  const rawList = Array.isArray(input)
    ? input.flatMap(item => String(item).split(/[\s,;]+/))
    : String(input).split(/[\s,;]+/);

  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of rawList) {
    const cleaned = raw.trim();
    if (/^\d+$/.test(cleaned) && !seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  }
  return result;
}

export interface GrantPermissionsParams {
  apiKey?: string;
  accessToken?: string;
  assetIds: string | string[];
  subjectType: PermissionSubjectType;
  targetIds: string | string[];
  action?: 'Use' | 'Edit';
}


export async function grantAssetPermissions({
  apiKey,
  accessToken,
  assetIds,
  subjectType,
  targetIds,
  action = 'Use'
}: GrantPermissionsParams): Promise<PermissionGrantResult[]> {
  const authHeaders = buildRobloxAuthHeaders({ apiKey, accessToken });
  if (Object.keys(authHeaders).length === 0) {
    throw new Error('Token OAuth atau Roblox API Key tidak boleh kosong.');
  }

  if (!VALID_SUBJECT_TYPES.includes(subjectType)) {
    throw new Error(`Tipe target permission tidak valid: ${subjectType}. Gunakan Universe, User, atau Group.`);
  }

  const parsedAssets = parseNumericIds(assetIds);
  const parsedTargets = parseNumericIds(targetIds);

  if (parsedAssets.length === 0) {
    throw new Error('Minimal satu Asset ID Roblox yang valid wajib diisi.');
  }
  if (parsedTargets.length === 0) {
    throw new Error(`Minimal satu ${subjectType} ID yang valid wajib diisi.`);
  }

  const results: PermissionGrantResult[] = [];
  const CHUNK_SIZE = 50;

  for (const targetId of parsedTargets) {
    for (let i = 0; i < parsedAssets.length; i += CHUNK_SIZE) {
      const assetChunk = parsedAssets.slice(i, i + CHUNK_SIZE);
      const payload = {
        subjectType: String(subjectType),
        subjectId: String(targetId),
        action,
        requests: assetChunk.map(assetId => ({
          assetId: String(assetId)
        }))
      };

      try {
        const res = await fetch(ROBLOX_ASSET_PERMISSIONS_API, {
          method: 'PATCH',
          headers: {
            ...authHeaders,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        });

        const data = await res.json().catch(() => ({})) as any;

        if (!res.ok) {
          const rawErr = data?.error;
          const errDetail = typeof rawErr === 'string'
            ? rawErr
            : (rawErr?.message || rawErr?.code || '');
          let errMsg = String(data?.message || errDetail || `HTTP ${res.status}`);
          if (res.status === 401) {
            errMsg = accessToken
              ? 'Sesi OAuth kedaluwarsa atau belum memiliki izin asset:write.'
              : 'API Key tidak valid atau belum memiliki izin Assets:Write.';
          } else if (res.status === 403) {
            errMsg = `Akses ditolak untuk ${subjectType} ID ${targetId}. Pastikan akun/API Key adalah pemilik asset dan memiliki izin.`;
          }
          for (const assetId of assetChunk) {
            results.push({ assetId, targetType: subjectType, targetId, success: false, error: errMsg });
          }
          continue;
        }

        const errorByAsset = new Map<string, string>();
        if (Array.isArray(data?.errors)) {
          for (const item of data.errors) {
            const id = String(item?.assetId || '');
            const msg = String(item?.error?.message || item?.message || item?.error || 'Gagal memberikan permission');
            if (id) errorByAsset.set(id, msg);
          }
        }

        console.log(`[ROBLOX] Granted ${action} permission on ${assetChunk.length} asset(s) to ${subjectType} ${targetId}`);
        for (const assetId of assetChunk) {
          const itemErr = errorByAsset.get(String(assetId));
          if (itemErr) {
            results.push({ assetId, targetType: subjectType, targetId, success: false, error: itemErr });
          } else {
            results.push({ assetId, targetType: subjectType, targetId, success: true });
          }
        }
      } catch (err: any) {
        const msg = err?.message || 'Gagal menghubungi Roblox Asset Permissions API.';
        for (const assetId of assetChunk) {
          results.push({ assetId, targetType: subjectType, targetId, success: false, error: msg });
        }
      }
    }
  }

  return results;
}

export async function listAssetPermissions({
  apiKey,
  accessToken,
  assetId
}: {
  apiKey?: string;
  accessToken?: string;
  assetId: string;
}): Promise<Array<{ subjectType: string; subjectId: string; action: string }>> {
  const authHeaders = buildRobloxAuthHeaders({ apiKey, accessToken });
  if (Object.keys(authHeaders).length === 0) {
    throw new Error('Token OAuth atau Roblox API Key tidak boleh kosong.');
  }
  const cleanAssetId = (assetId || '').trim();
  if (!/^\d+$/.test(cleanAssetId)) {
    throw new Error('Asset ID tidak valid.');
  }

  const url = `https://apis.roblox.com/asset-permissions-api/v1/assets/${cleanAssetId}/permissions?maxPageSize=50`;
  const res = await fetch(url, {
    method: 'GET',
    headers: authHeaders
  });
  const data = await res.json().catch(() => ({})) as any;

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        accessToken
          ? 'Sesi OAuth tidak valid atau belum memiliki izin asset:read untuk melihat permission.'
          : 'API Key tidak valid atau belum memiliki izin Assets:Read untuk melihat permission.'
      );
    }
    throw new Error(data?.message || data?.error || `Gagal membaca permission asset (HTTP ${res.status}).`);
  }

  const rawList: any[] = Array.isArray(data?.results)
    ? data.results
    : Array.isArray(data?.permissions)
      ? data.permissions
      : Array.isArray(data?.data)
        ? data.data
        : [];

  return rawList
    .map((item) => ({
      subjectType: String(item?.subjectType || 'Universe'),
      subjectId: String(item?.subjectId || ''),
      action: String(item?.action || 'Use')
    }))
    .filter((p) => Boolean(p.subjectId));
}

export async function revokeAssetPermissions({
  apiKey,
  accessToken,
  assetIds,
  subjectType,
  targetIds,
  action = 'Use'
}: GrantPermissionsParams): Promise<PermissionGrantResult[]> {
  const authHeaders = buildRobloxAuthHeaders({ apiKey, accessToken });
  if (Object.keys(authHeaders).length === 0) {
    throw new Error('Token OAuth atau Roblox API Key tidak boleh kosong.');
  }
  if (!VALID_SUBJECT_TYPES.includes(subjectType)) {
    throw new Error(`Tipe target permission tidak valid: ${subjectType}. Gunakan Universe, User, atau Group.`);
  }

  const parsedAssets = parseNumericIds(assetIds);
  const parsedTargets = parseNumericIds(targetIds);

  if (parsedAssets.length === 0) {
    throw new Error('Minimal satu Asset ID Roblox yang valid wajib diisi.');
  }
  if (parsedTargets.length === 0) {
    throw new Error(`Minimal satu ${subjectType} ID yang valid wajib diisi.`);
  }

  const results: PermissionGrantResult[] = [];
  const CHUNK_SIZE = 50;

  for (const targetId of parsedTargets) {
    for (let i = 0; i < parsedAssets.length; i += CHUNK_SIZE) {
      const assetChunk = parsedAssets.slice(i, i + CHUNK_SIZE);
      const payload = {
        subjectType: String(subjectType),
        subjectId: String(targetId),
        action,
        requests: assetChunk.map(assetId => ({
          assetId: String(assetId)
        }))
      };

      try {
        const res = await fetch(ROBLOX_ASSET_PERMISSIONS_API, {
          method: 'DELETE',
          headers: {
            ...authHeaders,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(payload)
        });

        const data = await res.json().catch(() => ({})) as any;

        if (!res.ok) {
          const rawErr = data?.error;
          const errDetail = typeof rawErr === 'string'
            ? rawErr
            : (rawErr?.message || rawErr?.code || '');
          let errMsg = String(data?.message || errDetail || `HTTP ${res.status}`);
          if (res.status === 401 || res.status === 403) {
            errMsg = `Akses ditolak saat mencabut permission ${subjectType} ID ${targetId}.`;
          }
          for (const assetId of assetChunk) {
            results.push({ assetId, targetType: subjectType, targetId, success: false, error: errMsg });
          }
          continue;
        }

        const errorByAsset = new Map<string, string>();
        if (Array.isArray(data?.errors)) {
          for (const item of data.errors) {
            const id = String(item?.assetId || '');
            const msg = String(item?.error?.message || item?.message || item?.error || 'Gagal mencabut permission');
            if (id) errorByAsset.set(id, msg);
          }
        }

        for (const assetId of assetChunk) {
          const itemErr = errorByAsset.get(String(assetId));
          if (itemErr) {
            results.push({ assetId, targetType: subjectType, targetId, success: false, error: itemErr });
          } else {
            results.push({ assetId, targetType: subjectType, targetId, success: true });
          }
        }
      } catch (err: any) {
        const msg = err?.message || 'Gagal menghubungi Roblox Asset Permissions API.';
        for (const assetId of assetChunk) {
          results.push({ assetId, targetType: subjectType, targetId, success: false, error: msg });
        }
      }
    }
  }

  return results;
}

export interface CreatorAssetItem {
  assetId: string;
  displayName: string;
  assetType: string;
  moderationState: string;
  state?: string;
  createTime?: string;
  updatedTime?: string;
  revisionId?: string;
  playable?: boolean | null;
  assetUrl: string;
  durationSec?: number | null;
}

export interface ListCreatorAssetsParams {
  apiKey?: string;
  accessToken?: string;
  creatorId: string;
  creatorType?: 'user' | 'group';
  assetType?: string;
  pageToken?: string;
  maxPageSize?: number;
}

export async function listCreatorAssets({
  apiKey,
  accessToken,
  creatorId,
  creatorType = 'user',
  assetType = 'All',
  pageToken,
  maxPageSize = 50
}: ListCreatorAssetsParams): Promise<{ assets: CreatorAssetItem[]; nextPageToken?: string }> {
  const authHeaders = buildRobloxAuthHeaders({ apiKey, accessToken });
  if (Object.keys(authHeaders).length === 0) {
    throw new Error('Login Roblox OAuth atau Roblox API Key wajib diisi.');
  }

  const cleanId = (creatorId || '').trim();
  if (!/^\d+$/.test(cleanId)) {
    throw new Error('Creator ID (User ID atau Group ID) harus berupa angka yang valid.');
  }

  const normalizedFilter = (assetType || 'All').trim().toLowerCase();
  const limit = Math.min(Math.max(maxPageSize, 1), 100);

  const enrichAssetDetails = async (items: CreatorAssetItem[]): Promise<CreatorAssetItem[]> => {
    const out: CreatorAssetItem[] = [];
    const batchSize = 6;
    const resolveBatch = async (batch: CreatorAssetItem[], allowUnknownFallback: boolean) => {
      return Promise.all(
        batch.map(async (asset) => {
          let modState = asset.moderationState;
          let state = asset.state || 'Active';
          let displayName = asset.displayName;
          let revisionId = asset.revisionId;
          let updatedTime = asset.updatedTime;
          let playable: boolean | null | undefined = asset.playable;

          const detail = await fetchRobloxAssetDetail(asset.assetId, authHeaders);
          if (!detail && !allowUnknownFallback) {
            return { asset, resolved: false };
          }

          if (detail) {
            if (detail.moderationState) modState = detail.moderationState;
            if (detail.state) state = detail.state;
            if (detail.displayName) displayName = detail.displayName;
            if (detail.revisionId) revisionId = detail.revisionId;
            if (detail.updatedTime) updatedTime = detail.updatedTime;
          } else {
            modState = 'UNKNOWN';
            state = 'Unknown';
          }

          if (
            asset.assetType.toLowerCase() === 'audio' &&
            (isAssetModerated(modState) || !detail)
          ) {
            playable = await isRobloxAudioPlayable(asset.assetId, authHeaders);
          }

          return {
            resolved: true,
            asset: {
              ...asset,
              displayName,
              moderationState: modState,
              state,
              revisionId,
              updatedTime,
              playable
            }
          };
        })
      );
    };

    const retryQueue: Array<{ index: number; asset: CreatorAssetItem }> = [];

    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      const resolved = await resolveBatch(batch, false);
      for (const entry of resolved) {
        if (entry.resolved) {
          out.push(entry.asset);
        } else {
          const idx = out.length;
          out.push(entry.asset);
          retryQueue.push({ index: idx, asset: entry.asset });
        }
      }
      if (i + batchSize < items.length) {
        await new Promise(r => setTimeout(r, 60));
      }
    }

    if (retryQueue.length > 0) {
      const retryBatchSize = 3;
      for (let i = 0; i < retryQueue.length; i += retryBatchSize) {
        await new Promise(r => setTimeout(r, 250));
        const slice = retryQueue.slice(i, i + retryBatchSize);
        const retried = await resolveBatch(slice.map(s => s.asset), true);
        for (let j = 0; j < retried.length; j++) {
          out[slice[j].index] = retried[j].asset;
        }
      }
    }

    return out;
  };

  if (creatorType === 'group') {
    const categoryId = normalizedFilter === 'audio' ? '10' : '10';
    const params = new URLSearchParams({
      creatorTargetId: cleanId,
      creatorType: 'Group',
      limit: String(Math.min(limit, 50))
    });
    if (pageToken) {
      params.set('cursor', pageToken);
    }

    const tbUrl = `https://apis.roblox.com/toolbox-service/v1/marketplace/${categoryId}?${params.toString()}`;
    const tbRes = await fetch(tbUrl, {
      method: 'GET',
      headers: authHeaders
    });
    const tbData = await tbRes.json().catch(() => ({})) as any;

    if (!tbRes.ok) {
      throw new Error(tbData?.message || tbData?.error || `Gagal mengambil daftar aset Group dari Roblox (HTTP ${tbRes.status}).`);
    }

    const rawIds: string[] = (Array.isArray(tbData?.data) ? tbData.data : [])
      .map((item: any) => String(item?.id || ''))
      .filter((id: string) => /^\d+$/.test(id));

    const detailsMap = new Map<string, any>();
    if (rawIds.length > 0) {
      for (let i = 0; i < rawIds.length; i += 50) {
        const chunk = rawIds.slice(i, i + 50);
        const detRes = await fetch(`https://apis.roblox.com/toolbox-service/v1/items/details?assetIds=${chunk.join(',')}`, {
          method: 'GET',
          headers: { Accept: 'application/json' }
        }).catch(() => null);
        if (detRes && detRes.ok) {
          const detJson = await detRes.json().catch(() => null) as any;
          for (const entry of Array.isArray(detJson?.data) ? detJson.data : []) {
            const a = entry?.asset;
            if (a?.id) detailsMap.set(String(a.id), a);
          }
        }
      }
    }

    const baseGroupAssets: CreatorAssetItem[] = rawIds.map((assetId) => {
      const info = detailsMap.get(assetId);
      return {
        assetId,
        displayName: String(info?.name || `Audio ${assetId}`),
        assetType: 'Audio',
        moderationState: 'MODERATION_STATE_APPROVED',
        state: 'Active',
        createTime: info?.createdUtc ? String(info.createdUtc) : undefined,
        updatedTime: info?.updatedUtc ? String(info.updatedUtc) : undefined,
        durationSec: typeof info?.duration === 'number' ? info.duration : null,
        assetUrl: `https://create.roblox.com/dashboard/creations/marketplace/${assetId}/configure`
      };
    });

    const enrichedGroupAssets = await enrichAssetDetails(baseGroupAssets);
    return {
      assets: enrichedGroupAssets,
      nextPageToken: tbData?.nextPageCursor ? String(tbData.nextPageCursor) : undefined
    };
  }

  if (normalizedFilter === 'audio') {
    const params = new URLSearchParams({
      limit: String(limit),
      sortOrder: 'Desc'
    });
    if (pageToken) {
      params.set('cursor', pageToken);
    }

    const invUrl = `https://inventory.roblox.com/v2/users/${cleanId}/inventory/3?${params.toString()}`;
    const res = await fetch(invUrl, { method: 'GET' });
    const data = await res.json().catch(() => ({})) as any;

    if (!res.ok) {
      if (res.status === 403) {
        throw new Error('Inventory audio akun Roblox ini bersifat privat. Buka pengaturan privasi Inventory Roblox agar dapat dipindai.');
      }
      throw new Error(data.errors?.[0]?.message || data.message || `Gagal mengambil daftar audio Roblox (HTTP ${res.status}).`);
    }

    const rawItems: any[] = Array.isArray(data.data) ? data.data : [];
    const baseAssets: CreatorAssetItem[] = rawItems.map(a => {
      const assetId = String(a.assetId || '');
      return {
        assetId,
        displayName: String(a.assetName || `Audio ${assetId}`),
        assetType: 'Audio',
        moderationState: 'MODERATION_STATE_APPROVED',
        state: 'Active',
        createTime: a.created ? String(a.created) : undefined,
        assetUrl: `https://create.roblox.com/dashboard/creations/marketplace/${assetId}/configure`
      };
    });

    const toolboxDurations = await fetchBatchToolboxDurations(baseAssets.map(a => a.assetId));
    const withDuration: CreatorAssetItem[] = baseAssets.map(a => ({
      ...a,
      durationSec: toolboxDurations.has(a.assetId) ? toolboxDurations.get(a.assetId)! : null
    }));
    const mappedAssets = await enrichAssetDetails(withDuration);

    return {
      assets: mappedAssets,
      nextPageToken: data.nextPageCursor ? String(data.nextPageCursor) : undefined
    };
  }

  const cloudParams = new URLSearchParams({
    maxPageSize: String(limit)
  });
  if (pageToken) {
    cloudParams.set('pageToken', pageToken);
  }

  const cloudUrl = `https://apis.roblox.com/cloud/v2/users/${cleanId}/inventory-items?${cloudParams.toString()}`;
  const res = await fetch(cloudUrl, {
    method: 'GET',
    headers: authHeaders
  });

  const data = await res.json().catch(() => ({})) as any;

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        accessToken
          ? 'Sesi OAuth tidak valid atau belum memiliki izin user.inventory-item:read.'
          : 'API Key tidak valid atau belum memiliki izin Inventory:Read.'
      );
    }
    throw new Error(data.message || data.error || `Gagal mengambil daftar asset Roblox (HTTP ${res.status}).`);
  }

  const rawItems: any[] = Array.isArray(data.inventoryItems) ? data.inventoryItems : [];
  const mappedAssets: CreatorAssetItem[] = rawItems
    .map(item => {
      const details = item.assetDetails || {};
      const assetId = String(details.assetId || '');
      const rawType = String(details.inventoryItemAssetType || 'Asset');
      const normalizedType = rawType.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
      return {
        assetId,
        displayName: `${normalizedType} ${assetId}`,
        assetType: rawType,
        moderationState: 'UNKNOWN',
        state: 'Active',
        createTime: item.addTime ? String(item.addTime) : undefined,
        assetUrl: `https://create.roblox.com/dashboard/creations/marketplace/${assetId}/configure`
      };
    })
    .filter(a => {
      if (!a.assetId) return false;
      if (!normalizedFilter || normalizedFilter === 'all') return true;
      const itemType = a.assetType.toLowerCase();
      if (normalizedFilter === 'image') {
        return itemType.includes('image') || itemType.includes('decal');
      }
      if (normalizedFilter === 'mesh') {
        return itemType.includes('mesh');
      }
      return itemType.includes(normalizedFilter);
    });

  return {
    assets: mappedAssets,
    nextPageToken: data.nextPageToken ? String(data.nextPageToken) : undefined
  };
}

export const listCreatorAudioAssets = listCreatorAssets;

export function isAssetModerated(moderationState?: string | null): boolean {
  if (!moderationState) return false;
  const normalized = String(moderationState).toUpperCase();
  return normalized.includes('REJECTED') || normalized.includes('MODERATED');
}

export async function isRobloxAudioPlayable(
  assetId: string,
  authHeaders: Record<string, string>
): Promise<boolean> {
  const cached = getCachedValue(assetPlayableCache, assetId);
  if (cached !== undefined) {
    return cached;
  }

  const endpoints: Array<{ url: string; headers?: Record<string, string> }> = [];
  if (Object.keys(authHeaders).length > 0) {
    endpoints.push({
      url: `https://apis.roblox.com/asset-delivery-api/v1/assetId/${assetId}`,
      headers: { ...authHeaders, Accept: 'application/json' }
    });
  }
  endpoints.push({
    url: `https://assetdelivery.roblox.com/v1/assetId/${assetId}`,
    headers: { Accept: 'application/json' }
  });

  let sawDefinitiveBlock = false;
  let hadValidResponse = false;

  for (const endpoint of endpoints) {
    try {
      const res = await fetchWithRetry(
        endpoint.url,
        {
          method: 'GET',
          headers: endpoint.headers
        },
        2,
        6000
      );

      if (res.status === 403 || res.status === 404 || res.status === 409 || res.status === 410) {
        sawDefinitiveBlock = true;
        hadValidResponse = true;
        continue;
      }
      if (!res.ok) continue;

      hadValidResponse = true;
      const data = await res.json().catch(() => null) as any;
      if (data?.location && typeof data.location === 'string') {
        const cdnRes = await fetch(data.location, {
          method: 'HEAD',
          signal: AbortSignal.timeout(4000)
        }).catch(() => null);
        if (!cdnRes || cdnRes.ok) {
          setCachedValue(assetPlayableCache, assetId, true, PLAYABLE_CACHE_TTL_MS);
          return true;
        }
        if (cdnRes.status === 403 || cdnRes.status === 404 || cdnRes.status === 410) {
          sawDefinitiveBlock = true;
        }
      } else if (Array.isArray(data?.errors) && data.errors.length > 0) {
        sawDefinitiveBlock = true;
      }
    } catch {
    }
  }

  if (sawDefinitiveBlock) {
    setCachedValue(assetPlayableCache, assetId, false, PLAYABLE_CACHE_TTL_MS);
    return false;
  }

  if (hadValidResponse) {
    setCachedValue(assetPlayableCache, assetId, true, PLAYABLE_CACHE_TTL_MS);
    return true;
  }

  return false;
}

export interface ArchiveAssetResult {
  assetId: string;
  success: boolean;
  error?: string;
}


export async function archiveAsset({
  apiKey,
  accessToken,
  assetId
}: {
  apiKey?: string;
  accessToken?: string;
  assetId: string;
}): Promise<ArchiveAssetResult> {
  const authHeaders = buildRobloxAuthHeaders({ apiKey, accessToken });
  if (Object.keys(authHeaders).length === 0) {
    throw new Error('Token OAuth atau Roblox API Key tidak boleh kosong.');
  }

  const cleanAssetId = String(assetId || '').trim();
  if (!/^\d+$/.test(cleanAssetId)) {
    return { assetId: cleanAssetId, success: false, error: 'Asset ID tidak valid.' };
  }

  try {
    const res = await fetch(`${ROBLOX_ASSETS_API}/${cleanAssetId}:archive`, {
      method: 'POST',
      headers: authHeaders
    });

    if (!res.ok) {
      const data = await res.json().catch(() => ({})) as any;
      let errMsg = data.message || data.error || `HTTP ${res.status}`;
      if (res.status === 401 || res.status === 403) {
        errMsg = accessToken
          ? 'Sesi OAuth tidak valid atau belum memiliki izin asset:write.'
          : 'API Key tidak valid atau belum memiliki izin Assets:Write.';
      }
      return { assetId: cleanAssetId, success: false, error: errMsg };
    }

    assetDetailCache.delete(cleanAssetId);
    assetPlayableCache.delete(cleanAssetId);
    console.log(`[ROBLOX] Archived asset ${cleanAssetId}`);
    return { assetId: cleanAssetId, success: true };
  } catch (err: any) {
    return {
      assetId: cleanAssetId,
      success: false,
      error: err?.message || 'Gagal mengarsipkan asset Roblox.'
    };
  }
}

export async function scanModeratedAssets({
  apiKey,
  accessToken,
  creatorId,
  creatorType = 'user',
  assetType = 'All',
  dateFilter,
  durationFilter
}: {
  apiKey?: string;
  accessToken?: string;
  creatorId?: string;
  creatorType?: 'user' | 'group';
  assetType?: string;
  dateFilter?: ScanDateFilter;
  durationFilter?: ScanDurationFilter;
}): Promise<{ moderatedAssets: CreatorAssetItem[]; scannedCount: number; moderatedCount: number }> {
  const authHeaders = buildRobloxAuthHeaders({ apiKey, accessToken });
  if (Object.keys(authHeaders).length === 0) {
    throw new Error('Token OAuth atau Roblox API Key tidak boleh kosong.');
  }
  if (!creatorId || !creatorId.trim()) {
    throw new Error('Creator ID wajib diisi untuk memindai asset yang terkena moderasi.');
  }

  const allAssets: CreatorAssetItem[] = [];
  let pageToken: string | undefined = undefined;
  let pages = 0;

  do {
    const page = await listCreatorAssets({
      apiKey,
      accessToken,
      creatorId,
      creatorType,
      assetType,
      pageToken,
      maxPageSize: 100
    });
    allAssets.push(...page.assets);
    pageToken = page.nextPageToken;
    pages++;
  } while (pageToken && pages < 10);

  const dateFilteredAssets = allAssets.filter(asset => matchesScanDateFilter(asset.createTime, dateFilter));
  const checkDuration = isScanDurationFilterActive(durationFilter);

  const enrichedAssets: CreatorAssetItem[] = [];
  const batchSize = 6;

  for (let i = 0; i < dateFilteredAssets.length; i += batchSize) {
    const batch = dateFilteredAssets.slice(i, i + batchSize);
    const resolved = await Promise.all(
      batch.map(async (asset) => {
        let modState = asset.moderationState;
        let state = asset.state || 'Active';
        let displayName = asset.displayName;

        const detail = await fetchRobloxAssetDetail(asset.assetId, authHeaders);
        if (detail) {
          if (detail.moderationState) modState = detail.moderationState;
          if (detail.state) state = detail.state;
          if (detail.displayName) displayName = detail.displayName;
        }

        return {
          ...asset,
          displayName,
          moderationState: modState,
          state
        };
      })
    );
    enrichedAssets.push(...resolved);
  }

  const rawModerated = enrichedAssets.filter(
    a => isAssetModerated(a.moderationState) && String(a.state || '').toLowerCase() !== 'archived'
  );

  const moderatedCandidates: CreatorAssetItem[] = [];
  for (let i = 0; i < rawModerated.length; i += batchSize) {
    const batch = rawModerated.slice(i, i + batchSize);
    const checked = await Promise.all(
      batch.map(async (a) => {
        if (a.assetType.toLowerCase() === 'audio') {
          const playable = await isRobloxAudioPlayable(a.assetId, authHeaders);
          if (playable) return null;
        }
        return a;
      })
    );
    for (const item of checked) {
      if (item) moderatedCandidates.push(item);
    }
  }

  let moderatedAssets = moderatedCandidates;
  if (checkDuration && moderatedCandidates.length > 0) {
    const toolboxDurations = await fetchBatchToolboxDurations(moderatedCandidates.map(a => a.assetId));
    const filteredModerated: CreatorAssetItem[] = [];

    for (let i = 0; i < moderatedCandidates.length; i += batchSize) {
      const batch = moderatedCandidates.slice(i, i + batchSize);
      const checked = await Promise.all(
        batch.map(async (asset) => {
          const isAudio = asset.assetType.toLowerCase() === 'audio';
          let dur = asset.durationSec ?? (toolboxDurations.has(asset.assetId) ? toolboxDurations.get(asset.assetId)! : null);
          if (dur === null && isAudio) {
            dur = await fetchRobloxAudioDurationSec(asset.assetId, authHeaders);
          }
          return matchesScanDurationFilter(dur, durationFilter) ? { ...asset, durationSec: dur } : null;
        })
      );
      for (const item of checked) {
        if (item) filteredModerated.push(item);
      }
    }
    moderatedAssets = filteredModerated;
  }

  return {
    moderatedAssets,
    scannedCount: allAssets.length,
    moderatedCount: moderatedAssets.length
  };
}

export async function archiveModeratedAssets({
  apiKey,
  accessToken,
  creatorId,
  creatorType = 'user',
  assetIds,
  assetType = 'All',
  dateFilter,
  durationFilter
}: {
  apiKey?: string;
  accessToken?: string;
  creatorId?: string;
  creatorType?: 'user' | 'group';
  assetIds?: string | string[];
  assetType?: string;
  dateFilter?: ScanDateFilter;
  durationFilter?: ScanDurationFilter;
}): Promise<{ results: ArchiveAssetResult[]; scannedCount: number; moderatedCount: number }> {
  const explicitIds = parseNumericIds(assetIds);
  const batchSize = 5;

  if (explicitIds.length > 0) {
    const results: ArchiveAssetResult[] = [];
    for (let i = 0; i < explicitIds.length; i += batchSize) {
      const batch = explicitIds.slice(i, i + batchSize);
      const batchRes = await Promise.all(
        batch.map(id => archiveAsset({ apiKey, accessToken, assetId: id }))
      );
      results.push(...batchRes);
    }
    return {
      results,
      scannedCount: explicitIds.length,
      moderatedCount: explicitIds.length
    };
  }

  const { moderatedAssets, scannedCount } = await scanModeratedAssets({
    apiKey,
    accessToken,
    creatorId,
    creatorType,
    assetType,
    dateFilter,
    durationFilter
  });

  const results: ArchiveAssetResult[] = [];
  for (let i = 0; i < moderatedAssets.length; i += batchSize) {
    const batch = moderatedAssets.slice(i, i + batchSize);
    const batchRes = await Promise.all(
      batch.map(asset => archiveAsset({ apiKey, accessToken, assetId: asset.assetId }))
    );
    results.push(...batchRes);
  }

  return {
    results,
    scannedCount,
    moderatedCount: moderatedAssets.length
  };
}

export async function archiveAssetsByDate({
  apiKey,
  accessToken,
  creatorId,
  creatorType = 'user',
  assetType = 'Audio',
  assetIds,
  dateFilter,
  durationFilter
}: {
  apiKey?: string;
  accessToken?: string;
  creatorId?: string;
  creatorType?: 'user' | 'group';
  assetType?: string;
  assetIds?: string | string[];
  dateFilter?: ScanDateFilter;
  durationFilter?: ScanDurationFilter;
}): Promise<{
  results: ArchiveAssetResult[];
  scannedCount: number;
  matchedCount: number;
  skippedDateFilter: number;
  skippedDurationFilter: number;
}> {
  const explicitIds = parseNumericIds(assetIds);
  const results: ArchiveAssetResult[] = [];
  const batchSize = 5;

  if (explicitIds.length > 0) {
    for (let i = 0; i < explicitIds.length; i += batchSize) {
      const batch = explicitIds.slice(i, i + batchSize);
      const batchRes = await Promise.all(
        batch.map(assetId => archiveAsset({ apiKey, accessToken, assetId }))
      );
      results.push(...batchRes);
    }
    return {
      results,
      scannedCount: explicitIds.length,
      matchedCount: explicitIds.length,
      skippedDateFilter: 0,
      skippedDurationFilter: 0
    };
  }

  const hasDateFilter = Boolean(dateFilter && dateFilter.mode !== 'all');
  const checkDuration = isScanDurationFilterActive(durationFilter);

  if (!hasDateFilter && !checkDuration) {
    throw new Error('Pilih mode tanggal, bulan, atau filter durasi terlebih dahulu untuk mengarsipkan asset.');
  }
  if (!creatorId || !creatorId.trim()) {
    throw new Error('Creator ID (User ID atau Group ID) wajib diisi.');
  }

  const allAssets: CreatorAssetItem[] = [];
  let pageToken: string | undefined = undefined;
  let pages = 0;

  do {
    const page = await listCreatorAssets({
      apiKey,
      accessToken,
      creatorId,
      creatorType,
      assetType,
      pageToken,
      maxPageSize: 100
    });
    allAssets.push(...page.assets);
    pageToken = page.nextPageToken;
    pages++;
  } while (pageToken && pages < 20);

  const dateMatchedAssets = allAssets.filter(asset => {
    const isAlreadyArchived = String(asset.state || '').toLowerCase() === 'archived';
    if (isAlreadyArchived) return false;
    return matchesScanDateFilter(asset.createTime, dateFilter);
  });

  const skippedDateFilter = allAssets.length - dateMatchedAssets.length;
  let matchedAssets = dateMatchedAssets;
  let skippedDurationFilter = 0;

  if (checkDuration && dateMatchedAssets.length > 0) {
    const authHeaders = buildRobloxAuthHeaders({ apiKey, accessToken });
    const toolboxDurations = await fetchBatchToolboxDurations(dateMatchedAssets.map(a => a.assetId));
    const durationFiltered: CreatorAssetItem[] = [];

    for (let i = 0; i < dateMatchedAssets.length; i += 10) {
      const batch = dateMatchedAssets.slice(i, i + 10);
      const checked = await Promise.all(
        batch.map(async (asset) => {
          const isAudio = asset.assetType.toLowerCase() === 'audio';
          let dur = asset.durationSec ?? (toolboxDurations.has(asset.assetId) ? toolboxDurations.get(asset.assetId)! : null);
          if (dur === null && isAudio) {
            dur = await fetchRobloxAudioDurationSec(asset.assetId, authHeaders);
          }
          return matchesScanDurationFilter(dur, durationFilter) ? asset : null;
        })
      );
      for (const item of checked) {
        if (item) {
          durationFiltered.push(item);
        } else {
          skippedDurationFilter++;
        }
      }
    }
    matchedAssets = durationFiltered;
  }

  for (let i = 0; i < matchedAssets.length; i += batchSize) {
    const batch = matchedAssets.slice(i, i + batchSize);
    const batchRes = await Promise.all(
      batch.map(asset => archiveAsset({ apiKey, accessToken, assetId: asset.assetId }))
    );
    results.push(...batchRes);
  }

  return {
    results,
    scannedCount: allAssets.length,
    matchedCount: matchedAssets.length,
    skippedDateFilter,
    skippedDurationFilter
  };
}

export interface ScannedAudioEntry {
  title: string;
  sound_id: string;
  speed?: number;
}

export function formatAudioJsonEntry(
  title: string,
  soundId: string,
  speed?: number | string | null
): ScannedAudioEntry {
  const entry: ScannedAudioEntry = {
    title,
    sound_id: String(soundId)
  };
  if (speed !== undefined && speed !== null && String(speed).trim() !== '') {
    const parsed = typeof speed === 'number' ? speed : parseFloat(String(speed));
    if (Number.isFinite(parsed) && Math.abs(parsed - 1) > 0.001) {
      entry.speed = parsed;
    }
  }
  return entry;
}

export interface ScanDateFilter {
  mode: 'all' | 'date' | 'month';
  date?: string;
  month?: string;
  tzOffsetMinutes?: number;
}

export type ScanDurationMode = 'all' | 'below' | 'exact' | 'above' | 'range';

export interface ScanDurationFilter {
  mode: ScanDurationMode;
  targetSeconds?: number | null;
  minSeconds?: number | null;
  maxSeconds?: number | null;
}

export function isScanDurationFilterActive(durationFilter?: ScanDurationFilter | null): boolean {
  if (!durationFilter || durationFilter.mode === 'all') {
    return false;
  }
  if (durationFilter.mode === 'below' || durationFilter.mode === 'exact' || durationFilter.mode === 'above') {
    return typeof durationFilter.targetSeconds === 'number' && Number.isFinite(durationFilter.targetSeconds) && durationFilter.targetSeconds >= 0;
  }
  if (durationFilter.mode === 'range') {
    const hasMin = typeof durationFilter.minSeconds === 'number' && Number.isFinite(durationFilter.minSeconds);
    const hasMax = typeof durationFilter.maxSeconds === 'number' && Number.isFinite(durationFilter.maxSeconds);
    return hasMin || hasMax;
  }
  return false;
}

export function matchesScanDurationFilter(
  durationSec: number | null | undefined,
  durationFilter?: ScanDurationFilter | null
): boolean {
  if (!isScanDurationFilterActive(durationFilter)) {
    return true;
  }
  if (durationSec === null || durationSec === undefined || !Number.isFinite(durationSec) || durationSec < 0) {
    return false;
  }

  const mode = durationFilter!.mode;
  const targetSec = durationFilter?.targetSeconds;

  if (mode === 'below' && typeof targetSec === 'number' && Number.isFinite(targetSec)) {
    return durationSec < targetSec;
  }
  if (mode === 'exact' && typeof targetSec === 'number' && Number.isFinite(targetSec)) {
    return Math.round(durationSec) === Math.round(targetSec);
  }
  if (mode === 'above' && typeof targetSec === 'number' && Number.isFinite(targetSec)) {
    return durationSec > targetSec;
  }

  const minSec = durationFilter?.minSeconds;
  const maxSec = durationFilter?.maxSeconds;

  if (typeof minSec === 'number' && Number.isFinite(minSec) && durationSec < minSec) {
    return false;
  }
  if (typeof maxSec === 'number' && Number.isFinite(maxSec) && durationSec > maxSec) {
    return false;
  }
  return true;
}

function resolveFfmpegBin(): string {
  const rootExe = path.join(process.cwd(), 'ffmpeg.exe');
  if (fsSync.existsSync(rootExe)) return rootExe;
  const rootBin = path.join(process.cwd(), 'ffmpeg');
  if (fsSync.existsSync(rootBin)) return rootBin;
  if (typeof ffmpegStatic === 'string' && fsSync.existsSync(ffmpegStatic)) {
    return ffmpegStatic;
  }
  return 'ffmpeg';
}

export function parseFfmpegDurationSeconds(stderrOutput: string): number | null {
  const match = stderrOutput.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/i);
  if (!match) return null;
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const seconds = parseFloat(match[3]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) {
    return null;
  }
  return hours * 3600 + minutes * 60 + seconds;
}

async function probeAudioDurationFromFile(filePath: string): Promise<number | null> {
  const ffmpegBin = resolveFfmpegBin();
  return new Promise((resolve) => {
    const child = spawn(ffmpegBin, ['-hide_banner', '-i', filePath], {
      stdio: ['ignore', 'ignore', 'pipe']
    });
    let stderr = '';
    let settled = false;

    const finish = (val: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };

    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch {}
      finish(parseFfmpegDurationSeconds(stderr));
    }, 10000);

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.on('error', () => finish(null));
    child.on('close', () => finish(parseFfmpegDurationSeconds(stderr)));
  });
}

async function fetchBatchToolboxDurations(assetIds: string[]): Promise<Map<string, number>> {
  const durations = new Map<string, number>();
  const uncachedIds: string[] = [];

  for (const id of assetIds) {
    const cached = getCachedValue(audioDurationCache, id);
    if (cached !== undefined) {
      durations.set(id, cached);
    } else {
      uncachedIds.push(id);
    }
  }

  const batchSize = 50;
  for (let i = 0; i < uncachedIds.length; i += batchSize) {
    const chunk = uncachedIds.slice(i, i + batchSize);
    if (chunk.length === 0) continue;
    try {
      const url = `https://apis.roblox.com/toolbox-service/v1/items/details?assetIds=${chunk.join(',')}`;
      const res = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) continue;
      const json = await res.json().catch(() => null) as any;
      const items: any[] = Array.isArray(json?.data) ? json.data : [];
      for (const item of items) {
        const asset = item?.asset;
        const id = asset?.id !== undefined && asset?.id !== null ? String(asset.id) : '';
        const dur = asset?.duration;
        if (id && typeof dur === 'number' && Number.isFinite(dur) && dur >= 0) {
          durations.set(id, dur);
          setCachedValue(audioDurationCache, id, dur, DURATION_CACHE_TTL_MS);
        }
      }
    } catch {
    }
  }

  return durations;
}

async function probeAudioDurationViaFetch(
  downloadUrl: string,
  headers?: Record<string, string>
): Promise<number | null> {
  const tmpFile = path.join(os.tmpdir(), `rbx_audio_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.bin`);
  try {
    const res = await fetch(downloadUrl, {
      method: 'GET',
      headers
    });
    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    if (!arrayBuf || arrayBuf.byteLength === 0) return null;
    await fs.writeFile(tmpFile, Buffer.from(arrayBuf));
    return await probeAudioDurationFromFile(tmpFile);
  } catch {
    return null;
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

async function fetchRobloxAudioDurationSec(
  assetId: string,
  authHeaders: Record<string, string>
): Promise<number | null> {
  const cached = getCachedValue(audioDurationCache, assetId);
  if (cached !== undefined) {
    return cached;
  }

  const endpoints: Array<{ url: string; headers?: Record<string, string> }> = [];
  if (Object.keys(authHeaders).length > 0) {
    endpoints.push({
      url: `https://apis.roblox.com/asset-delivery-api/v1/assetId/${assetId}`,
      headers: { ...authHeaders, Accept: 'application/json' }
    });
  }
  endpoints.push({
    url: `https://assetdelivery.roblox.com/v1/assetId/${assetId}`,
    headers: { Accept: 'application/json' }
  });

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint.url, {
        method: 'GET',
        headers: endpoint.headers,
        signal: AbortSignal.timeout(6000)
      });
      if (!res.ok) continue;
      const data = await res.json().catch(() => null) as any;
      if (data?.location && typeof data.location === 'string') {
        const probed = await probeAudioDurationViaFetch(data.location);
        if (probed !== null) {
          setCachedValue(audioDurationCache, assetId, probed, DURATION_CACHE_TTL_MS);
          return probed;
        }
      }
    } catch {
    }
  }

  const fallback = await probeAudioDurationViaFetch(
    `https://assetdelivery.roblox.com/v1/asset/?id=${assetId}`,
    Object.keys(authHeaders).length > 0 ? authHeaders : undefined
  );
  if (fallback !== null) {
    setCachedValue(audioDurationCache, assetId, fallback, DURATION_CACHE_TTL_MS);
  }
  return fallback;
}

export function matchesScanDateFilter(createTime?: string, dateFilter?: ScanDateFilter): boolean {
  if (!dateFilter || dateFilter.mode === 'all') {
    return true;
  }
  if (!createTime) {
    return false;
  }

  const parsed = new Date(createTime);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }

  const offsetMinutes = typeof dateFilter.tzOffsetMinutes === 'number' && Number.isFinite(dateFilter.tzOffsetMinutes)
    ? dateFilter.tzOffsetMinutes
    : 0;
  const localDate = new Date(parsed.getTime() - offsetMinutes * 60_000);
  const year = localDate.getUTCFullYear();
  const month = String(localDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(localDate.getUTCDate()).padStart(2, '0');

  if (dateFilter.mode === 'date') {
    if (!dateFilter.date) return true;
    return `${year}-${month}-${day}` === dateFilter.date.trim();
  }

  if (dateFilter.mode === 'month') {
    if (!dateFilter.month) return true;
    return `${year}-${month}` === dateFilter.month.trim();
  }

  return true;
}

export async function scanCreatorAudioAssets({
  apiKey,
  accessToken,
  creatorId,
  creatorType = 'user',
  dateFilter,
  durationFilter,
  speed
}: {
  apiKey?: string;
  accessToken?: string;
  creatorId: string;
  creatorType?: 'user' | 'group';
  dateFilter?: ScanDateFilter;
  durationFilter?: ScanDurationFilter;
  speed?: number | string | null;
}): Promise<{
  audios: ScannedAudioEntry[];
  totalScanned: number;
  skippedModerated: number;
  skippedDateFilter: number;
  skippedDurationFilter: number;
}> {
  if (!creatorId || !creatorId.trim()) {
    throw new Error('Creator ID (User ID atau Group ID) wajib diisi untuk scan audio.');
  }

  const allAudioAssets: CreatorAssetItem[] = [];
  const seenAssetIds = new Set<string>();
  let pageToken: string | undefined = undefined;
  let pages = 0;

  do {
    const page = await listCreatorAssets({
      apiKey,
      accessToken,
      creatorId,
      creatorType,
      assetType: 'Audio',
      pageToken,
      maxPageSize: 100
    });
    for (const asset of page.assets) {
      if (!seenAssetIds.has(asset.assetId)) {
        seenAssetIds.add(asset.assetId);
        allAudioAssets.push(asset);
      }
    }
    pageToken = page.nextPageToken;
    pages++;
  } while (pageToken && pages < 20);

  let skippedModerated = 0;
  let skippedDateFilter = 0;
  let skippedDurationFilter = 0;
  const dateMatchedAssets: CreatorAssetItem[] = [];

  for (const asset of allAudioAssets) {
    if (!matchesScanDateFilter(asset.createTime, dateFilter)) {
      skippedDateFilter++;
      continue;
    }
    dateMatchedAssets.push(asset);
  }

  const checkDuration = isScanDurationFilterActive(durationFilter);
  const authHeaders = buildRobloxAuthHeaders({ apiKey, accessToken });
  const toolboxDurations = checkDuration
    ? await fetchBatchToolboxDurations(dateMatchedAssets.map(a => a.assetId))
    : new Map<string, number>();
  const audios: ScannedAudioEntry[] = [];
  const batchSize = 6;

  for (let i = 0; i < dateMatchedAssets.length; i += batchSize) {
    const batch = dateMatchedAssets.slice(i, i + batchSize);
    const checked = await Promise.all(
      batch.map(async (asset): Promise<{ status: 'ok'; entry: ScannedAudioEntry } | { status: 'moderated' | 'duration' }> => {
        let modState = asset.moderationState;
        let state = asset.state || 'Active';
        let name = asset.displayName;
        let playable = asset.playable;

        if (state === 'Unknown' || modState === 'UNKNOWN') {
          const detail = await fetchRobloxAssetDetail(asset.assetId, authHeaders);
          if (detail) {
            if (detail.moderationState) modState = detail.moderationState;
            if (detail.state) state = detail.state;
            if (detail.displayName) name = detail.displayName;
          }
        }

        const isArchived = String(state || '').toLowerCase() === 'archived';
        if (isArchived) {
          return { status: 'moderated' };
        }
        if (isAssetModerated(modState) || state === 'Unknown') {
          if (playable === undefined || playable === null) {
            playable = await isRobloxAudioPlayable(asset.assetId, authHeaders);
          }
          if (!playable) {
            return { status: 'moderated' };
          }
        }

        if (checkDuration) {
          const cachedDuration = toolboxDurations.get(asset.assetId);
          const durationSec = cachedDuration !== undefined
            ? cachedDuration
            : await fetchRobloxAudioDurationSec(asset.assetId, authHeaders);
          if (!matchesScanDurationFilter(durationSec, durationFilter)) {
            return { status: 'duration' };
          }
        }

        return { status: 'ok', entry: formatAudioJsonEntry(name, asset.assetId, speed) };
      })
    );

    for (const item of checked) {
      if (item.status === 'moderated') {
        skippedModerated++;
      } else if (item.status === 'duration') {
        skippedDurationFilter++;
      } else if (item.status === 'ok') {
        audios.push(item.entry);
      }
    }
  }

  return {
    audios,
    totalScanned: allAudioAssets.length,
    skippedModerated,
    skippedDateFilter,
    skippedDurationFilter
  };
}
