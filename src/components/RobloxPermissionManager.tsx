'use client';

import React, { useState, useMemo } from 'react';
import {
  ShieldCheck,
  Loader2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  ListChecks,
  ExternalLink,
  Archive,
  FileJson,
  Copy,
  Check,
  Download,
  Calendar,
  Clock
} from 'lucide-react';
import { getNormalizedApiUrl } from '../utils/api';
import { formatAudioExportList } from '../utils/audioExportFormatter';
import { parseDurationInput } from '../utils/durationParser';
import type { PermissionGrantResult, PermissionSubjectType, RobloxConfig } from '../types/index.js';

interface CreatorAssetItem {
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

function formatDurationBadge(seconds?: number | null): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

interface RobloxPermissionManagerProps {
  robloxConfig: RobloxConfig;
  setRobloxConfig: (config: RobloxConfig) => void;
}

function parseIds(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const cleaned = part.trim();
    if (/^\d+$/.test(cleaned) && !seen.has(cleaned)) {
      seen.add(cleaned);
      out.push(cleaned);
    }
  }
  return out;
}

export default function RobloxPermissionManager({ robloxConfig, setRobloxConfig }: RobloxPermissionManagerProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [subTab, setSubTab] = useState<'scan' | 'moderate' | 'permission'>('scan');
  const [assetSourceMode, setAssetSourceMode] = useState<'account' | 'manual'>('account');
  const [manualAssetIdsText, setManualAssetIdsText] = useState('');

  const [assets, setAssets] = useState<CreatorAssetItem[]>([]);
  const [selectedAssetIds, setSelectedAssetIds] = useState<string[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [isLoadingAssets, setIsLoadingAssets] = useState(false);
  const [assetSearch, setAssetSearch] = useState('');
  const subjectType: PermissionSubjectType = robloxConfig.autoPermission?.subjectType || 'Universe';
  const permissionAction: 'Use' | 'Edit' = robloxConfig.autoPermission?.action || 'Use';
  const [targetIdsText, setTargetIdsText] = useState(
    (robloxConfig.autoPermission?.targetIds || []).join(', ')
  );

  const updateAutoPermission = (patch: Partial<NonNullable<RobloxConfig['autoPermission']>>) => {
    setRobloxConfig({
      ...robloxConfig,
      autoPermission: {
        enabled: robloxConfig.autoPermission?.enabled ?? false,
        subjectType: robloxConfig.autoPermission?.subjectType || 'Universe',
        targetIds: robloxConfig.autoPermission?.targetIds || [],
        action: robloxConfig.autoPermission?.action || 'Use',
        ...patch
      }
    });
  };

  const [assetTypeFilter, setAssetTypeFilter] = useState<string>('Audio');
  const [moderationAssetTypeFilter, setModerationAssetTypeFilter] = useState<string>('Audio');
  const [isGranting, setIsGranting] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);
  const [isScanningModerated, setIsScanningModerated] = useState(false);
  const [moderatedScanResult, setModeratedScanResult] = useState<{
    scannedCount: number;
    moderatedAssets: CreatorAssetItem[];
  } | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanDateMode, setScanDateMode] = useState<'all' | 'date' | 'month'>('all');
  const [scanDateValue, setScanDateValue] = useState<string>(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  });
  const [scanMonthValue, setScanMonthValue] = useState<string>(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  });
  const [scanSpeedValue, setScanSpeedValue] = useState<string>('');
  const [scanDurationMode, setScanDurationMode] = useState<'all' | 'below' | 'exact' | 'above' | 'range'>('all');
  const [scanDurationTarget, setScanDurationTarget] = useState<string>('');
  const [scanDurationMin, setScanDurationMin] = useState<string>('');
  const [scanDurationMax, setScanDurationMax] = useState<string>('');
  const [archivingSingleId, setArchivingSingleId] = useState<string | null>(null);
  const [isArchivingByDate, setIsArchivingByDate] = useState(false);
  const [scanResult, setScanResult] = useState<{
    jsonText: string;
    count: number;
    skippedModerated: number;
    skippedDateFilter: number;
    skippedDurationFilter: number;
  } | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const [archiveMessage, setArchiveMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [grantSummary, setGrantSummary] = useState<{
    successCount: number;
    failCount: number;
    results: PermissionGrantResult[];
  } | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);
  const [isCheckingPerm, setIsCheckingPerm] = useState(false);
  const [inspectedPermissions, setInspectedPermissions] = useState<{
    assetId: string;
    permissions: Array<{ subjectType: string; subjectId: string; action: string }>;
  } | null>(null);

  const hasAuth = Boolean(robloxConfig?.accessToken?.trim() || robloxConfig?.apiKey?.trim());

  const parsedManualAssets = useMemo(() => parseIds(manualAssetIdsText), [manualAssetIdsText]);
  const parsedTargetIds = useMemo(() => parseIds(targetIdsText), [targetIdsText]);

  const effectiveAssetIds = assetSourceMode === 'account' ? selectedAssetIds : parsedManualAssets;

  const buildDurationFilterPayload = (): {
    ok: boolean;
    durationFilter?: {
      mode: 'all' | 'below' | 'exact' | 'above' | 'range';
      targetSeconds?: number | null;
      minSeconds?: number | null;
      maxSeconds?: number | null;
    };
  } => {
    if (scanDurationMode === 'all') {
      return { ok: true, durationFilter: { mode: 'all' } };
    }
    if (scanDurationMode === 'below' || scanDurationMode === 'exact' || scanDurationMode === 'above') {
      const targetSeconds = parseDurationInput(scanDurationTarget);
      if (Number.isNaN(targetSeconds)) {
        setErrorMsg('Format durasi tidak valid. Gunakan angka detik (misal: 90) atau format menit:detik (misal: 1:30).');
        return { ok: false };
      }
      if (targetSeconds === null) {
        setErrorMsg('Isi durasi target terlebih dahulu untuk mode filter durasi yang dipilih.');
        return { ok: false };
      }
      return { ok: true, durationFilter: { mode: scanDurationMode, targetSeconds } };
    }

    const minSeconds = parseDurationInput(scanDurationMin);
    const maxSeconds = parseDurationInput(scanDurationMax);
    if (Number.isNaN(minSeconds) || Number.isNaN(maxSeconds)) {
      setErrorMsg('Format durasi tidak valid. Gunakan angka detik (misal: 90) atau format menit:detik (misal: 1:30).');
      return { ok: false };
    }
    if (minSeconds === null && maxSeconds === null) {
      setErrorMsg('Isi minimal salah satu batas durasi (Durasi Min atau Durasi Max) untuk filter durasi.');
      return { ok: false };
    }
    if (minSeconds !== null && maxSeconds !== null && minSeconds > maxSeconds) {
      setErrorMsg('Durasi minimal tidak boleh lebih besar dari durasi maksimal.');
      return { ok: false };
    }
    return { ok: true, durationFilter: { mode: 'range', minSeconds, maxSeconds } };
  };

  const filteredAssets = useMemo(() => {
    const q = assetSearch.trim().toLowerCase();
    const tFilter = assetTypeFilter.toLowerCase();
    const parsedTarget = parseDurationInput(scanDurationTarget);
    const parsedMin = parseDurationInput(scanDurationMin);
    const parsedMax = parseDurationInput(scanDurationMax);

    return assets.filter((a) => {
      if (String(a.state || '').toLowerCase() === 'archived') {
        return false;
      }
      const matchesType =
        tFilter === 'all' ||
        (tFilter === 'image' && ['image', 'decal'].includes(a.assetType.toLowerCase())) ||
        (tFilter === 'mesh' && ['mesh', 'meshpart'].includes(a.assetType.toLowerCase())) ||
        a.assetType.toLowerCase() === tFilter;
      const matchesQuery =
        !q || a.displayName.toLowerCase().includes(q) || a.assetId.includes(q) || a.assetType.toLowerCase().includes(q);
      let matchesDate = true;
      if (scanDateMode !== 'all') {
        if (!a.createTime) {
          matchesDate = false;
        } else {
          const parsed = new Date(a.createTime);
          if (Number.isNaN(parsed.getTime())) {
            matchesDate = false;
          } else {
            const y = parsed.getFullYear();
            const m = String(parsed.getMonth() + 1).padStart(2, '0');
            const d = String(parsed.getDate()).padStart(2, '0');
            if (scanDateMode === 'date' && scanDateValue) {
              matchesDate = `${y}-${m}-${d}` === scanDateValue;
            } else if (scanDateMode === 'month' && scanMonthValue) {
              matchesDate = `${y}-${m}` === scanMonthValue;
            }
          }
        }
      }

      let matchesDuration = true;
      if (subTab !== 'permission' && scanDurationMode !== 'all') {
        const dur = a.durationSec;
        if (dur === null || dur === undefined || !Number.isFinite(dur)) {
          matchesDuration = false;
        } else if (scanDurationMode === 'below' && parsedTarget !== null && !Number.isNaN(parsedTarget)) {
          matchesDuration = dur < parsedTarget;
        } else if (scanDurationMode === 'exact' && parsedTarget !== null && !Number.isNaN(parsedTarget)) {
          matchesDuration = Math.round(dur) === Math.round(parsedTarget);
        } else if (scanDurationMode === 'above' && parsedTarget !== null && !Number.isNaN(parsedTarget)) {
          matchesDuration = dur > parsedTarget;
        } else if (scanDurationMode === 'range') {
          if (parsedMin !== null && !Number.isNaN(parsedMin) && dur < parsedMin) {
            matchesDuration = false;
          }
          if (parsedMax !== null && !Number.isNaN(parsedMax) && dur > parsedMax) {
            matchesDuration = false;
          }
        }
      }

      return matchesType && matchesQuery && matchesDate && matchesDuration;
    });
  }, [
    assets,
    assetSearch,
    assetTypeFilter,
    scanDateMode,
    scanDateValue,
    scanMonthValue,
    scanDurationMode,
    scanDurationTarget,
    scanDurationMin,
    scanDurationMax,
    subTab
  ]);

  const handleLoadAssets = async (append = false, overrideAssetType?: string) => {
    setErrorMsg(null);
    if (!hasAuth) {
      setErrorMsg('Silakan login Roblox OAuth atau isi API Key di panel atas terlebih dahulu.');
      return;
    }
    if (!robloxConfig.creatorId?.trim()) {
      setErrorMsg('Creator ID (User ID atau Group ID) wajib diisi terlebih dahulu.');
      return;
    }

    const effectiveType = overrideAssetType || assetTypeFilter || 'All';
    setIsLoadingAssets(true);
    try {
      let cursor: string | undefined = append ? nextPageToken : undefined;
      let pages = 0;
      const accumulated: CreatorAssetItem[] = [];
      const seenIds = new Set<string>();

      do {
        const res = await fetch(`${getNormalizedApiUrl()}/roblox/assets/list`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            apiKey: robloxConfig.apiKey,
            accessToken: robloxConfig.accessToken,
            creatorId: robloxConfig.creatorId,
            creatorType: robloxConfig.creatorType || 'user',
            assetType: effectiveType,
            pageToken: cursor,
            maxPageSize: 100
          })
        });

        const json = await res.json();
        if (!json.success) {
          throw new Error(json.error || 'Gagal memuat daftar asset dari Roblox.');
        }

        const fetched: CreatorAssetItem[] = json.data?.assets || [];
        for (const item of fetched) {
          if (!seenIds.has(item.assetId)) {
            seenIds.add(item.assetId);
            accumulated.push(item);
          }
        }
        cursor = json.data?.nextPageToken;
        pages++;
      } while (cursor && pages < 20);

      setAssets(prev => {
        if (!append) return accumulated;
        const existingIds = new Set(prev.map(a => a.assetId));
        return [...prev, ...accumulated.filter(a => !existingIds.has(a.assetId))];
      });
      setNextPageToken(cursor);
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal mengambil daftar asset Roblox.');
    } finally {
      setIsLoadingAssets(false);
    }
  };

  const isAssetModeratedItem = (asset: CreatorAssetItem): boolean => {
    if (asset.playable === true) return false;
    if (asset.playable === false && (asset.state === 'Unknown' || asset.moderationState === 'UNKNOWN')) {
      return true;
    }
    const mod = (asset.moderationState || '').toUpperCase();
    return mod.includes('REJECTED') || mod.includes('MODERATED');
  };

  const toggleAssetSelection = (assetId: string) => {
    setSelectedAssetIds(prev =>
      prev.includes(assetId) ? prev.filter(id => id !== assetId) : [...prev, assetId]
    );
  };

  const handleGrantPermissions = async () => {
    setErrorMsg(null);
    setGrantSummary(null);

    if (!hasAuth) {
      setErrorMsg('Silakan login Roblox OAuth atau isi API Key terlebih dahulu.');
      return;
    }
    if (effectiveAssetIds.length === 0) {
      setErrorMsg('Pilih atau masukkan minimal 1 Asset ID audio terlebih dahulu.');
      return;
    }
    if (parsedTargetIds.length === 0) {
      setErrorMsg(`Masukkan minimal 1 ${subjectType} ID yang valid.`);
      return;
    }

    setIsGranting(true);
    try {
      const res = await fetch(`${getNormalizedApiUrl()}/roblox/permissions/grant`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: robloxConfig.apiKey,
          accessToken: robloxConfig.accessToken,
          assetIds: effectiveAssetIds,
          subjectType,
          targetIds: parsedTargetIds,
          action: permissionAction
        })
      });

      const json = await res.json();
      if (!json.data) {
        throw new Error(json.error || 'Gagal menerapkan permission.');
      }

      setGrantSummary({
        successCount: json.data.successCount || 0,
        failCount: json.data.failCount || 0,
        results: json.data.results || []
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat memberikan permission.');
    } finally {
      setIsGranting(false);
    }
  };

  const handleCheckPermissions = async (assetId: string) => {
    setErrorMsg(null);
    setInspectedPermissions(null);
    if (!hasAuth) {
      setErrorMsg('Silakan login Roblox OAuth atau isi API Key terlebih dahulu.');
      return;
    }
    setIsCheckingPerm(true);
    try {
      const res = await fetch(`${getNormalizedApiUrl()}/roblox/permissions/list`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: robloxConfig.apiKey,
          accessToken: robloxConfig.accessToken,
          assetId
        })
      });
      const json = await res.json();
      if (!json.success || !json.data) {
        throw new Error(json.error || 'Gagal membaca permission asset.');
      }
      setInspectedPermissions({
        assetId,
        permissions: Array.isArray(json.data.permissions) ? json.data.permissions : []
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat memeriksa permission asset.');
    } finally {
      setIsCheckingPerm(false);
    }
  };

  const handleRevokePermissions = async (single?: {
    assetId: string;
    subjectType: PermissionSubjectType;
    subjectId: string;
    action: 'Use' | 'Edit';
  }) => {
    setErrorMsg(null);
    setGrantSummary(null);

    if (!hasAuth) {
      setErrorMsg('Silakan login Roblox OAuth atau isi API Key terlebih dahulu.');
      return;
    }

    const targetAssetIds = single ? [single.assetId] : effectiveAssetIds;
    const targetSubType = single ? single.subjectType : subjectType;
    const targetList = single ? [single.subjectId] : parsedTargetIds;
    const targetAct = single ? single.action : permissionAction;

    if (targetAssetIds.length === 0) {
      setErrorMsg('Pilih atau masukkan minimal 1 Asset ID terlebih dahulu.');
      return;
    }
    if (targetList.length === 0) {
      setErrorMsg(`Masukkan minimal 1 ${targetSubType} ID yang valid.`);
      return;
    }

    setIsRevoking(true);
    try {
      const res = await fetch(`${getNormalizedApiUrl()}/roblox/permissions/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: robloxConfig.apiKey,
          accessToken: robloxConfig.accessToken,
          assetIds: targetAssetIds,
          subjectType: targetSubType,
          targetIds: targetList,
          action: targetAct
        })
      });
      const json = await res.json();
      if (!json.data) {
        throw new Error(json.error || 'Gagal mencabut permission.');
      }
      setGrantSummary({
        successCount: json.data.successCount || 0,
        failCount: json.data.failCount || 0,
        results: json.data.results || []
      });
      if (single && inspectedPermissions && inspectedPermissions.assetId === single.assetId) {
        setInspectedPermissions({
          assetId: single.assetId,
          permissions: inspectedPermissions.permissions.filter(
            p => !(p.subjectType === single.subjectType && p.subjectId === single.subjectId && p.action === single.action)
          )
        });
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat mencabut permission.');
    } finally {
      setIsRevoking(false);
    }
  };

  const handleScanModerated = async () => {
    setErrorMsg(null);
    setArchiveMessage(null);
    setModeratedScanResult(null);

    if (!hasAuth) {
      setErrorMsg('Silakan login Roblox OAuth atau isi API Key terlebih dahulu.');
      return;
    }
    if (!robloxConfig.creatorId?.trim()) {
      setErrorMsg('Creator ID (User ID atau Group ID) wajib diisi untuk memindai asset moderated.');
      return;
    }

    const durationCheck = buildDurationFilterPayload();
    if (!durationCheck.ok) return;

    setIsScanningModerated(true);
    try {
      const res = await fetch(`${getNormalizedApiUrl()}/roblox/assets/scan-moderated`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: robloxConfig.apiKey,
          accessToken: robloxConfig.accessToken,
          creatorId: robloxConfig.creatorId,
          creatorType: robloxConfig.creatorType || 'user',
          assetType: moderationAssetTypeFilter || 'All',
          dateFilter: {
            mode: scanDateMode,
            date: scanDateMode === 'date' ? scanDateValue : undefined,
            month: scanDateMode === 'month' ? scanMonthValue : undefined,
            tzOffsetMinutes: new Date().getTimezoneOffset()
          },
          durationFilter: durationCheck.durationFilter
        })
      });

      const json = await res.json();
      if (!json.success || !json.data) {
        throw new Error(json.error || 'Gagal memindai asset moderated.');
      }

      const { scannedCount, moderatedAssets } = json.data;
      setModeratedScanResult({
        scannedCount: scannedCount || 0,
        moderatedAssets: Array.isArray(moderatedAssets) ? moderatedAssets : []
      });

      if (!moderatedAssets || moderatedAssets.length === 0) {
        setArchiveMessage(`Dipindai ${scannedCount} asset: tidak ditemukan asset moderated yang belum diarsipkan.`);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat memindai asset moderated.');
    } finally {
      setIsScanningModerated(false);
    }
  };

  const handleArchiveModerated = async (explicitAssetIds?: string[]) => {
    setErrorMsg(null);
    setArchiveMessage(null);

    if (!hasAuth) {
      setErrorMsg('Silakan login Roblox OAuth atau isi API Key terlebih dahulu.');
      return;
    }
    if (!explicitAssetIds?.length && !robloxConfig.creatorId?.trim()) {
      setErrorMsg('Creator ID (User ID atau Group ID) wajib diisi untuk memindai asset moderated.');
      return;
    }

    const durationCheck = !explicitAssetIds?.length
      ? buildDurationFilterPayload()
      : { ok: true, durationFilter: undefined };
    if (!durationCheck.ok) return;

    setIsArchiving(true);
    try {
      const res = await fetch(`${getNormalizedApiUrl()}/roblox/assets/archive-moderated`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: robloxConfig.apiKey,
          accessToken: robloxConfig.accessToken,
          creatorId: robloxConfig.creatorId,
          creatorType: robloxConfig.creatorType || 'user',
          assetType: moderationAssetTypeFilter || 'All',
          assetIds: explicitAssetIds && explicitAssetIds.length > 0 ? explicitAssetIds : undefined,
          dateFilter: !explicitAssetIds?.length
            ? {
                mode: scanDateMode,
                date: scanDateMode === 'date' ? scanDateValue : undefined,
                month: scanDateMode === 'month' ? scanMonthValue : undefined,
                tzOffsetMinutes: new Date().getTimezoneOffset()
              }
            : undefined,
          durationFilter: durationCheck.durationFilter
        })
      });

      const json = await res.json();
      if (!json.data) {
        throw new Error(json.error || 'Gagal mengarsipkan asset moderated.');
      }

      const { scannedCount, moderatedCount, successCount, failCount } = json.data;
      setArchiveMessage(
        moderatedCount === 0
          ? `Dipindai ${scannedCount} asset: tidak ditemukan asset moderated yang belum diarsipkan.`
          : `Dipindai ${scannedCount} asset: ${moderatedCount} moderated, ${successCount} berhasil diarsipkan${failCount > 0 ? `, ${failCount} gagal` : ''}.`
      );
      if (successCount > 0) {
        setModeratedScanResult(null);
      }
      if (assets.length > 0 && successCount > 0) {
        handleLoadAssets(false);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat mengarsipkan asset moderated.');
    } finally {
      setIsArchiving(false);
    }
  };

  const handleArchiveSingle = async (asset: CreatorAssetItem) => {
    setErrorMsg(null);
    setArchiveMessage(null);
    if (!hasAuth) {
      setErrorMsg('Silakan login Roblox OAuth atau isi API Key terlebih dahulu.');
      return;
    }

    setArchivingSingleId(asset.assetId);
    try {
      const res = await fetch(`${getNormalizedApiUrl()}/roblox/assets/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: robloxConfig.apiKey,
          accessToken: robloxConfig.accessToken,
          assetIds: [asset.assetId]
        })
      });

      const json = await res.json();
      if (!json.data) {
        throw new Error(json.error || 'Gagal mengarsipkan asset.');
      }

      const first = json.data.results?.[0];
      if (!first?.success) {
        throw new Error(first?.error || `Gagal mengarsipkan asset ${asset.assetId}.`);
      }

      setAssets(prev => prev.map(a => (a.assetId === asset.assetId ? { ...a, state: 'Archived' } : a)));
      setSelectedAssetIds(prev => prev.filter(id => id !== asset.assetId));
      setArchiveMessage(`Asset "${asset.displayName}" (${asset.assetId}) berhasil diarsipkan.`);
    } catch (err: any) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat mengarsipkan asset.');
    } finally {
      setArchivingSingleId(null);
    }
  };

  const handleArchiveByDate = async (mode: 'selected' | 'dateFilter') => {
    setErrorMsg(null);
    setArchiveMessage(null);

    if (!hasAuth) {
      setErrorMsg('Silakan login Roblox OAuth atau isi API Key terlebih dahulu.');
      return;
    }

    if (mode === 'selected') {
      if (effectiveAssetIds.length === 0) {
        setErrorMsg('Pilih atau masukkan minimal 1 Asset ID untuk diarsipkan.');
        return;
      }
      if (typeof window !== 'undefined' && !window.confirm(`Arsipkan ${effectiveAssetIds.length} asset yang dipilih?`)) {
        return;
      }
    } else {
      if (scanDateMode === 'all' && scanDurationMode === 'all') {
        setErrorMsg('Pilih filter Tanggal/Bulan atau Filter Durasi terlebih dahulu untuk mengarsipkan asset.');
        return;
      }
      if (!robloxConfig.creatorId?.trim()) {
        setErrorMsg('Creator ID (User ID atau Group ID) wajib diisi.');
        return;
      }
      const durationCheck = buildDurationFilterPayload();
      if (!durationCheck.ok) return;

      const labelParts: string[] = [];
      if (scanDateMode === 'date') labelParts.push(`tanggal ${scanDateValue}`);
      if (scanDateMode === 'month') labelParts.push(`bulan ${scanMonthValue}`);
      if (scanDurationMode !== 'all') labelParts.push(`filter durasi`);
      const label = labelParts.join(' & ');
      if (typeof window !== 'undefined' && !window.confirm(`Yakin ingin mengarsipkan SEMUA asset ${moderationAssetTypeFilter} yang cocok dengan ${label}?`)) {
        return;
      }
    }

    const durationPayload = mode === 'dateFilter' ? buildDurationFilterPayload().durationFilter : undefined;

    setIsArchivingByDate(true);
    try {
      const res = await fetch(`${getNormalizedApiUrl()}/roblox/assets/archive`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          mode === 'selected'
            ? {
                apiKey: robloxConfig.apiKey,
                accessToken: robloxConfig.accessToken,
                assetIds: effectiveAssetIds
              }
            : {
                apiKey: robloxConfig.apiKey,
                accessToken: robloxConfig.accessToken,
                creatorId: robloxConfig.creatorId,
                creatorType: robloxConfig.creatorType || 'user',
                assetType: moderationAssetTypeFilter || 'Audio',
                dateFilter: {
                  mode: scanDateMode,
                  date: scanDateMode === 'date' ? scanDateValue : undefined,
                  month: scanDateMode === 'month' ? scanMonthValue : undefined,
                  tzOffsetMinutes: new Date().getTimezoneOffset()
                },
                durationFilter: durationPayload
              }
        )
      });

      const json = await res.json();
      if (!json.data) {
        throw new Error(json.error || 'Gagal mengarsipkan asset.');
      }

      const { matchedCount, successCount, failCount, results } = json.data;
      if (matchedCount === 0) {
        setArchiveMessage('Tidak ada asset aktif yang cocok dengan filter tanggal/bulan tersebut.');
      } else {
        const archivedIds = new Set<string>(
          (results || []).filter((r: any) => r.success).map((r: any) => String(r.assetId))
        );
        if (archivedIds.size > 0) {
          setAssets(prev => prev.map(a => (archivedIds.has(a.assetId) ? { ...a, state: 'Archived' } : a)));
          setSelectedAssetIds(prev => prev.filter(id => !archivedIds.has(id)));
        }
        setArchiveMessage(
          `Berhasil mengarsipkan ${successCount} dari ${matchedCount} asset${failCount > 0 ? ` (${failCount} gagal)` : ''}.`
        );
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat mengarsipkan asset.');
    } finally {
      setIsArchivingByDate(false);
    }
  };

  const handleScanAudioJson = async () => {
    setErrorMsg(null);
    setScanResult(null);

    if (!hasAuth) {
      setErrorMsg('Silakan login Roblox OAuth atau isi API Key terlebih dahulu.');
      return;
    }
    if (!robloxConfig.creatorId?.trim()) {
      setErrorMsg('Creator ID (User ID atau Group ID) wajib diisi untuk scan audio.');
      return;
    }

    const durationCheck = buildDurationFilterPayload();
    if (!durationCheck.ok) return;

    setIsScanning(true);
    try {
      const res = await fetch(`${getNormalizedApiUrl()}/roblox/assets/scan`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiKey: robloxConfig.apiKey,
          accessToken: robloxConfig.accessToken,
          creatorId: robloxConfig.creatorId,
          creatorType: robloxConfig.creatorType || 'user',
          dateFilter: {
            mode: scanDateMode,
            date: scanDateMode === 'date' ? scanDateValue : undefined,
            month: scanDateMode === 'month' ? scanMonthValue : undefined,
            tzOffsetMinutes: new Date().getTimezoneOffset()
          },
          durationFilter: durationCheck.durationFilter,
          speed: scanSpeedValue ? Number(scanSpeedValue) : undefined
        })
      });

      const json = await res.json();
      if (!json.success || !json.data) {
        throw new Error(json.error || 'Gagal melakukan scan audio Roblox.');
      }

      const audios = json.data.audios || [];
      setScanResult({
        jsonText: formatAudioExportList(audios),
        count: audios.length,
        skippedModerated: json.data.skippedModerated || 0,
        skippedDateFilter: json.data.skippedDateFilter || 0,
        skippedDurationFilter: json.data.skippedDurationFilter || 0
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat scan audio Roblox.');
    } finally {
      setIsScanning(false);
    }
  };

  return (
    <div className="w-full music-card rounded-3xl p-5 sm:p-6 space-y-4">
      <button
        type="button"
        onClick={() => setIsOpen(prev => !prev)}
        className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <ListChecks className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">
              Kelola Asset, Moderasi &amp; Scan Audio Roblox
            </h3>
            <p className="text-xs text-neutral-400">
              Pusat pengaturan permission (Universe / User / Group), moderasi &amp; archive asset, dan scan audio JSON.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="p-2 rounded-xl bg-white/[0.04] text-neutral-300">
            {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
        </div>
      </button>

      {isOpen && (
        <div className="pt-4 border-t border-white/[0.08] space-y-4">
          <div className="flex flex-wrap items-center gap-1.5 bg-black/35 p-1.5 rounded-2xl border border-white/[0.07]">
            <button
              type="button"
              onClick={() => setSubTab('scan')}
              className={`flex-1 min-w-[130px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                subTab === 'scan'
                  ? 'bg-emerald-500 text-black shadow-sm'
                  : 'text-neutral-300 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>Scan Audio</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('moderate')}
              className={`flex-1 min-w-[150px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                subTab === 'moderate'
                  ? 'bg-rose-500 text-white shadow-sm'
                  : 'text-neutral-300 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Moderasi &amp; Archive</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('permission')}
              className={`flex-1 min-w-[150px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                subTab === 'permission'
                  ? 'bg-[#f59e0b] text-black shadow-sm'
                  : 'text-neutral-300 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Permission &amp; Asset</span>
            </button>
          </div>

          <div className="rounded-xl px-3.5 py-2.5 border border-white/[0.08] bg-white/[0.03] text-xs text-neutral-300 leading-relaxed">
            {subTab === 'scan' && (
              <p>
                <strong className="text-emerald-300">Scan Audio:</strong> Memindai daftar audio <strong className="text-white">aktif yang bisa diputar</strong> di akun/grup Roblox untuk diekspor ke JSON. Audio yang terkena <strong className="text-white">moderasi</strong> maupun yang sudah <strong className="text-white">archived</strong> otomatis dilewati.
              </p>
            )}
            {subTab === 'moderate' && (
              <p>
                <strong className="text-rose-300">Moderasi &amp; Archive:</strong> <strong className="text-white">Scan Asset Moderated</strong> mencari asset yang terkena moderasi dan <strong className="text-white">belum diarsipkan</strong> (asset yang sudah <code className="text-neutral-200">Archived</code> dilewati). <strong className="text-white">Auto-Archive Langsung</strong> langsung mengarsipkan asset moderated, sedangkan <strong className="text-white">Archive Sesuai Filter</strong> mengarsipkan semua asset yang cocok dengan filter tanggal/durasi.
              </p>
            )}
            {subTab === 'permission' && (
              <p>
                <strong className="text-amber-300">Permission &amp; Asset:</strong> Muat asset dari akun/grup atau tempel Asset ID manual untuk memberi, mengecek, dan mencabut izin akses (<strong className="text-white">Universe / User / Group</strong>), atau mengarsipkan asset yang dipilih.
              </p>
            )}
          </div>

          {subTab === 'permission' && (
            <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 bg-black/30 p-1 rounded-xl border border-white/[0.06]">
              <button
                type="button"
                onClick={() => setAssetSourceMode('account')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${assetSourceMode === 'account'
                    ? 'bg-[#1ed760] text-black'
                    : 'text-neutral-400 hover:text-white'
                  }`}
              >
                Ambil dari Akun Roblox
              </button>
              <button
                type="button"
                onClick={() => setAssetSourceMode('manual')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${assetSourceMode === 'manual'
                    ? 'bg-[#1ed760] text-black'
                    : 'text-neutral-400 hover:text-white'
                  }`}
              >
                Tempel Asset ID Manual
              </button>
            </div>

            <span className="text-xs text-neutral-400">
              <strong className="text-white">{effectiveAssetIds.length}</strong> asset dipilih
            </span>
          </div>

          {assetSourceMode === 'account' ? (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => handleLoadAssets(false)}
                  disabled={isLoadingAssets}
                  className="btn-glass px-4 py-2 text-xs font-semibold text-amber-300 border-amber-500/30 flex items-center justify-center gap-2 shrink-0 cursor-pointer"
                >
                  {isLoadingAssets ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>{assets.length > 0 ? 'Muat Ulang Daftar Asset' : 'Muat Asset dari Akun Roblox'}</span>
                </button>

                <select
                  value={assetTypeFilter}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setAssetTypeFilter(nextType);
                    if (assets.length > 0) {
                      handleLoadAssets(false, nextType);
                    }
                  }}
                  className="music-input rounded-xl px-3 py-2 text-xs text-neutral-200"
                >
                  <option value="Audio" className="bg-[#181922]">Audio</option>
                  <option value="All" className="bg-[#181922]">Semua Tipe</option>
                  <option value="Animation" className="bg-[#181922]">Animation</option>
                  <option value="Image" className="bg-[#181922]">Image / Decal</option>
                  <option value="Mesh" className="bg-[#181922]">Mesh / MeshPart</option>
                  <option value="Model" className="bg-[#181922]">Model</option>
                  <option value="Video" className="bg-[#181922]">Video</option>
                </select>

                {assets.length > 0 && (
                  <input
                    type="text"
                    value={assetSearch}
                    onChange={(e) => setAssetSearch(e.target.value)}
                    placeholder="Cari nama asset atau ID..."
                    className="flex-1 music-input rounded-xl px-3.5 py-2 text-xs text-neutral-200"
                  />
                )}
              </div>

              {assets.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-neutral-400">
                    <span>Menampilkan {filteredAssets.length} asset</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedAssetIds(
                            filteredAssets
                              .filter(a => !isAssetModeratedItem(a))
                              .map(a => a.assetId)
                          )
                        }
                        className="text-[#1ed760] hover:underline font-medium"
                      >
                        Pilih Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedAssetIds([])}
                        className="text-neutral-400 hover:text-white"
                      >
                        Bersihkan
                      </button>
                    </div>
                  </div>

                  <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                    {filteredAssets.map((asset) => {
                      const checked = selectedAssetIds.includes(asset.assetId);
                      return (
                        <label
                          key={asset.assetId}
                          className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border text-xs cursor-pointer transition ${checked
                              ? 'bg-[#1ed760]/10 border-[#1ed760]/35 text-white'
                              : 'bg-white/[0.02] border-white/[0.06] text-neutral-300 hover:bg-white/[0.04]'
                            }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAssetSelection(asset.assetId)}
                              className="accent-[#1ed760] w-3.5 h-3.5 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold truncate">{asset.displayName}</span>
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] shrink-0">
                                  {asset.assetType}
                                </span>
                                {formatDurationBadge(asset.durationSec) && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-mono shrink-0">
                                    {formatDurationBadge(asset.durationSec)}
                                  </span>
                                )}
                                {asset.moderationState?.toUpperCase().includes('REVIEW') && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] shrink-0">
                                    Reviewing
                                  </span>
                                )}
                                {asset.moderationState?.toUpperCase().includes('APPROVED') && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[10px] shrink-0">
                                    Approved
                                  </span>
                                )}
                                {(asset.moderationState?.toUpperCase().includes('REJECTED') ||
                                  asset.moderationState?.toUpperCase().includes('MODERATED')) && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full border text-[10px] shrink-0 ${
                                      asset.playable === true
                                        ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                                        : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                                    }`}
                                  >
                                    {asset.playable === true
                                      ? 'Moderated • Playable'
                                      : asset.playable === false
                                        ? 'Moderated • Blocked'
                                        : 'Moderated'}
                                  </span>
                                )}
                                {asset.state?.toLowerCase() === 'archived' && (
                                  <span className="px-2 py-0.5 rounded-full bg-neutral-500/20 border border-neutral-500/30 text-neutral-300 text-[10px] shrink-0">
                                    Archived
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-neutral-400">
                                ID: {asset.assetId}
                                {asset.revisionId && (
                                  <span className="ml-2 text-neutral-500 font-mono">
                                    • Rev {asset.revisionId}
                                  </span>
                                )}
                                {asset.createTime && (
                                  <span className="ml-2 text-neutral-500">
                                    • {new Date(asset.createTime).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
                                  </span>
                                )}
                                {asset.updatedTime && asset.updatedTime !== asset.createTime && (
                                  <span className="ml-2 text-neutral-500">
                                    • Upd {new Date(asset.updatedTime).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                            {asset.state?.toLowerCase() !== 'archived' && (
                              <button
                                type="button"
                                onClick={() => handleArchiveSingle(asset)}
                                disabled={archivingSingleId === asset.assetId}
                                title="Arsipkan asset ini (1-1)"
                                className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-[10px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {archivingSingleId === asset.assetId ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Archive className="w-3 h-3" />
                                )}
                                <span>Archive</span>
                              </button>
                            )}
                            <a
                              href={asset.assetUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1 text-neutral-400 hover:text-white"
                              title="Buka di Creator Hub"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </label>
                      );
                    })}
                  </div>

                  {nextPageToken && (
                    <button
                      type="button"
                      onClick={() => handleLoadAssets(true)}
                      disabled={isLoadingAssets}
                      className="w-full py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs text-neutral-300 font-medium"
                    >
                      {isLoadingAssets ? 'Memuat...' : 'Muat Lebih Banyak Audio'}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-neutral-300">
                <span>Daftar Asset ID (Audio, Animation, Decal, Mesh, dll. - bisa multi ID)</span>
                <span className="text-neutral-400">{parsedManualAssets.length} ID valid</span>
              </div>
              <textarea
                rows={3}
                value={manualAssetIdsText}
                onChange={(e) => setManualAssetIdsText(e.target.value)}
                placeholder="Tempel Asset ID dipisah koma, spasi, atau baris baru. Contoh:&#10;1841234567, 1847654321"
                className="w-full music-input rounded-xl px-3.5 py-2.5 text-xs text-neutral-200 placeholder-neutral-500"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-white/[0.06]">
            <div className="space-y-1">
              <label className="text-xs text-neutral-300 font-medium block">Mode Target Permission</label>
              <select
                value={subjectType}
                onChange={(e) => updateAutoPermission({ subjectType: e.target.value as PermissionSubjectType })}
                className="w-full music-input rounded-xl px-3 py-2 text-xs text-neutral-200"
              >
                <option value="Universe" className="bg-[#181922]">Universe ID (Experience)</option>
                <option value="User" className="bg-[#181922]">User ID (Akun Roblox)</option>
                <option value="Group" className="bg-[#181922]">Group ID (Grup Roblox)</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-neutral-300 font-medium block">Jenis Izin (Action)</label>
              <select
                value={permissionAction}
                onChange={(e) => updateAutoPermission({ action: e.target.value as 'Use' | 'Edit' })}
                className="w-full music-input rounded-xl px-3 py-2 text-xs text-neutral-200"
              >
                <option value="Use" className="bg-[#181922]">Use (Pakai di Game)</option>
                <option value="Edit" className="bg-[#181922]">Edit (Ubah Asset)</option>
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <div className="flex items-center justify-between text-xs text-neutral-300">
                <label className="font-medium">Target {subjectType} ID (Multi ID)</label>
                <span className="text-amber-300">{parsedTargetIds.length} target ID</span>
              </div>
              <textarea
                rows={2}
                value={targetIdsText}
                onChange={(e) => {
                  const raw = e.target.value;
                  setTargetIdsText(raw);
                  updateAutoPermission({ targetIds: parseIds(raw) });
                }}
                placeholder={`Masukkan satu atau banyak ${subjectType} ID (pisahkan koma/baris baru)`}
                className="w-full music-input rounded-xl px-3.5 py-2 text-xs text-neutral-200 placeholder-neutral-500"
              />
            </div>
          </div>
            </>
          )}

          <div className="rounded-xl p-4 border border-white/[0.08] bg-black/25 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-neutral-200 font-semibold">
                <Calendar className="w-4 h-4 text-emerald-400" />
                <span>
                  {subTab === 'scan'
                    ? 'Filter Tanggal & Bulan (Scan Audio)'
                    : subTab === 'moderate'
                      ? 'Filter Tanggal & Bulan (Moderasi & Archive)'
                      : 'Filter Tanggal & Bulan (Muat Asset Akun)'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setScanDateMode('all')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                    scanDateMode === 'all'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-white/[0.04] text-neutral-400 border-white/[0.08] hover:text-white'
                  }`}
                >
                  Semua Tanggal
                </button>
                <button
                  type="button"
                  onClick={() => setScanDateMode('date')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                    scanDateMode === 'date'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-white/[0.04] text-neutral-400 border-white/[0.08] hover:text-white'
                  }`}
                >
                  Tanggal, Bulan &amp; Tahun
                </button>
                <button
                  type="button"
                  onClick={() => setScanDateMode('month')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                    scanDateMode === 'month'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : 'bg-white/[0.04] text-neutral-400 border-white/[0.08] hover:text-white'
                  }`}
                >
                  Bulan &amp; Tahun Sama
                </button>
              </div>
            </div>

            {scanDateMode === 'date' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={scanDateValue}
                  onChange={(e) => setScanDateValue(e.target.value)}
                  className="music-input rounded-xl px-3 py-1.5 text-xs text-neutral-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    const y = now.getFullYear();
                    const m = String(now.getMonth() + 1).padStart(2, '0');
                    const d = String(now.getDate()).padStart(2, '0');
                    setScanDateValue(`${y}-${m}-${d}`);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-neutral-200 text-[11px] font-medium cursor-pointer"
                >
                  Tanggal Sama (Hari Ini)
                </button>
              </div>
            )}

            {scanDateMode === 'month' && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="month"
                  value={scanMonthValue}
                  onChange={(e) => setScanMonthValue(e.target.value)}
                  className="music-input rounded-xl px-3 py-1.5 text-xs text-neutral-100"
                />
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    const y = now.getFullYear();
                    const m = String(now.getMonth() + 1).padStart(2, '0');
                    setScanMonthValue(`${y}-${m}`);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-neutral-200 text-[11px] font-medium cursor-pointer"
                >
                  Bulan &amp; Tahun Ini
                </button>
              </div>
            )}

            {subTab !== 'permission' && (
              <div className="space-y-2.5 pt-2.5 border-t border-white/[0.06]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-neutral-200 font-semibold">
                    <Clock className="w-4 h-4 text-emerald-400" />
                    <span>Filter Durasi Audio</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { mode: 'all' as const, label: 'Semua Durasi' },
                      { mode: 'below' as const, label: 'Di Bawah (<)' },
                      { mode: 'exact' as const, label: 'Sesuai Durasi (=)' },
                      { mode: 'above' as const, label: 'Di Atas (>)' },
                      { mode: 'range' as const, label: 'Rentang (Min - Max)' }
                    ].map((opt) => (
                      <button
                        key={opt.mode}
                        type="button"
                        onClick={() => setScanDurationMode(opt.mode)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                          scanDurationMode === opt.mode
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : 'bg-white/[0.04] text-neutral-400 border-white/[0.08] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {(scanDurationMode === 'below' || scanDurationMode === 'exact' || scanDurationMode === 'above') && (
                  <div className="space-y-2">
                    <div className="space-y-1">
                      <label className="text-[11px] text-neutral-400 block">
                        {scanDurationMode === 'below'
                          ? 'Scan audio dengan durasi di bawah (detik atau mm:ss)'
                          : scanDurationMode === 'exact'
                            ? 'Scan audio dengan durasi tepat/sama dengan (detik atau mm:ss)'
                            : 'Scan audio dengan durasi di atas (detik atau mm:ss)'}
                      </label>
                      <input
                        type="text"
                        value={scanDurationTarget}
                        onChange={(e) => setScanDurationTarget(e.target.value)}
                        placeholder="Contoh: 90 atau 1:30 (bebas atur berapa saja)"
                        className="w-full sm:max-w-xs music-input rounded-xl px-3 py-1.5 text-xs text-neutral-100 placeholder:text-neutral-500"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-neutral-500 mr-1">Preset cepat:</span>
                      {[
                        { label: '30 detik', val: '0:30' },
                        { label: '1 menit', val: '1:00' },
                        { label: '2 menit', val: '2:00' },
                        { label: '3 menit', val: '3:00' },
                        { label: '5 menit', val: '5:00' }
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => setScanDurationTarget(preset.val)}
                          className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-neutral-300 text-[11px] cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-neutral-500">
                      {scanDurationMode === 'below'
                        ? 'Hanya menampilkan audio yang durasinya lebih pendek dari durasi target.'
                        : scanDurationMode === 'exact'
                          ? 'Hanya menampilkan audio yang durasinya sama dengan durasi target (pembulatan ke detik terdekat).'
                          : 'Hanya menampilkan audio yang durasinya lebih panjang dari durasi target.'}
                    </p>
                  </div>
                )}

                {scanDurationMode === 'range' && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] text-neutral-400 block">
                          Durasi Minimal (detik atau mm:ss)
                        </label>
                        <input
                          type="text"
                          value={scanDurationMin}
                          onChange={(e) => setScanDurationMin(e.target.value)}
                          placeholder="Contoh: 0 atau 0:30"
                          className="w-full music-input rounded-xl px-3 py-1.5 text-xs text-neutral-100 placeholder:text-neutral-500"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] text-neutral-400 block">
                          Durasi Maksimal (detik atau mm:ss)
                        </label>
                        <input
                          type="text"
                          value={scanDurationMax}
                          onChange={(e) => setScanDurationMax(e.target.value)}
                          placeholder="Contoh: 180 atau 3:00 (bebas)"
                          className="w-full music-input rounded-xl px-3 py-1.5 text-xs text-neutral-100 placeholder:text-neutral-500"
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-neutral-500 mr-1">Preset cepat:</span>
                      {[
                        { label: '< 1 menit', min: '0', max: '1:00' },
                        { label: '1 - 3 menit', min: '1:00', max: '3:00' },
                        { label: '3 - 5 menit', min: '3:00', max: '5:00' },
                        { label: '> 5 menit', min: '5:00', max: '' }
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setScanDurationMin(preset.min);
                            setScanDurationMax(preset.max);
                          }}
                          className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-neutral-300 text-[11px] cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-neutral-500">
                      Bebas atur berapa saja (detik atau format <code className="text-neutral-300">mm:ss</code> / <code className="text-neutral-300">hh:mm:ss</code>). Kosongkan salah satu jika hanya ingin batas minimal atau maksimal.
                    </p>
                  </div>
                )}
              </div>
            )}

            {subTab === 'moderate' && (
              <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-white/[0.06]">
                <label className="text-[11px] text-neutral-400 font-medium">Tipe Asset:</label>
                <select
                  value={moderationAssetTypeFilter}
                  onChange={(e) => setModerationAssetTypeFilter(e.target.value)}
                  className="music-input rounded-xl px-3 py-1.5 text-xs text-neutral-200"
                >
                  <option value="Audio" className="bg-[#181922]">Audio</option>
                  <option value="All" className="bg-[#181922]">Semua Tipe</option>
                  <option value="Animation" className="bg-[#181922]">Animation</option>
                  <option value="Image" className="bg-[#181922]">Image / Decal</option>
                  <option value="Mesh" className="bg-[#181922]">Mesh / MeshPart</option>
                  <option value="Model" className="bg-[#181922]">Model</option>
                  <option value="Video" className="bg-[#181922]">Video</option>
                </select>
              </div>
            )}

            {subTab === 'scan' && (
              <div className="flex flex-wrap items-center gap-2.5 pt-2.5 border-t border-white/[0.06]">
                <label className="text-[11px] text-neutral-400 font-medium">Speed (Opsional):</label>
                <select
                  value={scanSpeedValue}
                  onChange={(e) => setScanSpeedValue(e.target.value)}
                  className="music-input rounded-xl px-3 py-1.5 text-xs text-neutral-200"
                >
                  <option value="" className="bg-[#181922]">Normal (tanpa speed)</option>
                  <option value="0.8" className="bg-[#181922]">Bypass 25% (speed = 0.8)</option>
                  <option value="0.667" className="bg-[#181922]">Bypass 50% (speed = 0.667)</option>
                </select>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5">
            {subTab === 'scan' && (
              <button
                type="button"
                onClick={handleScanAudioJson}
                disabled={isScanning}
                className="px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-black text-xs font-bold flex items-center gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer"
              >
                {isScanning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Scanning Audio...</span>
                  </>
                ) : (
                  <>
                    <FileJson className="w-3.5 h-3.5" />
                    <span>Scan Audio (JSON)</span>
                  </>
                )}
              </button>
            )}

            {subTab === 'moderate' && (
              <>
                <button
                  type="button"
                  onClick={() => handleArchiveByDate('dateFilter')}
                  disabled={isArchivingByDate || (scanDateMode === 'all' && scanDurationMode === 'all')}
                  title={
                    scanDateMode === 'all' && scanDurationMode === 'all'
                      ? 'Pilih filter Tanggal/Bulan atau Filter Durasi terlebih dahulu'
                      : 'Arsipkan semua asset sesuai filter tanggal/bulan/durasi'
                  }
                  className="btn-glass px-4 py-2.5 text-xs font-semibold text-rose-300 hover:text-rose-200 border-rose-500/30 flex items-center gap-2 cursor-pointer disabled:opacity-45"
                >
                  {isArchivingByDate ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Archive className="w-3.5 h-3.5" />
                  )}
                  <span>Archive Sesuai Filter</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleArchiveModerated()}
                  disabled={isArchiving}
                  className="btn-glass px-4 py-2.5 text-xs font-semibold text-rose-300 hover:text-rose-200 border-rose-500/30 flex items-center gap-2 cursor-pointer"
                >
                  {isArchiving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Memindai &amp; Mengarsipkan...</span>
                    </>
                  ) : (
                    <>
                      <Archive className="w-3.5 h-3.5" />
                      <span>Auto-Archive Langsung</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleScanModerated}
                  disabled={isScanningModerated}
                  className="px-4 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-black text-xs font-bold flex items-center gap-2 cursor-pointer"
                >
                  {isScanningModerated ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Memindai Moderated...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Scan Asset Moderated</span>
                    </>
                  )}
                </button>
              </>
            )}

            {subTab === 'permission' && (
              <>
                <button
                  type="button"
                  onClick={() => handleCheckPermissions(effectiveAssetIds[0])}
                  disabled={isCheckingPerm || effectiveAssetIds.length === 0}
                  title="Cek daftar Universe/User/Group yang memiliki permission pada asset pertama yang dipilih"
                  className="btn-glass px-4 py-2.5 text-xs font-semibold text-amber-300 hover:text-amber-200 border-amber-500/30 flex items-center gap-2 cursor-pointer disabled:opacity-45"
                >
                  {isCheckingPerm ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ListChecks className="w-3.5 h-3.5" />
                  )}
                  <span>Cek Permission</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRevokePermissions()}
                  disabled={isRevoking || effectiveAssetIds.length === 0 || parsedTargetIds.length === 0}
                  className="btn-glass px-4 py-2.5 text-xs font-semibold text-rose-300 hover:text-rose-200 border-rose-500/30 flex items-center gap-2 cursor-pointer disabled:opacity-45"
                >
                  {isRevoking ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5" />
                  )}
                  <span>Cabut Permission ({effectiveAssetIds.length})</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleArchiveByDate('selected')}
                  disabled={isArchivingByDate || effectiveAssetIds.length === 0}
                  className="btn-glass px-4 py-2.5 text-xs font-semibold text-rose-300 hover:text-rose-200 border-rose-500/30 flex items-center gap-2 cursor-pointer disabled:opacity-45"
                >
                  {isArchivingByDate ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Archive className="w-3.5 h-3.5" />
                  )}
                  <span>Archive Terpilih ({effectiveAssetIds.length})</span>
                </button>

                <button
                  type="button"
                  onClick={handleGrantPermissions}
                  disabled={isGranting || effectiveAssetIds.length === 0 || parsedTargetIds.length === 0}
                  className="px-5 py-2.5 rounded-full bg-[#f59e0b] hover:bg-[#d97706] disabled:opacity-45 text-black font-bold text-xs flex items-center gap-2 shadow-lg shadow-[#f59e0b]/25 cursor-pointer"
                >
                  {isGranting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menerapkan Permission...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Terapkan Permission Sekarang</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>

          {errorMsg && (
            <div className="rounded-xl p-3 border border-rose-500/30 bg-rose-500/10 text-rose-200 text-xs flex items-center gap-2">
              <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {grantSummary && (
            <div className="rounded-xl p-3.5 border border-white/[0.08] bg-black/25 space-y-2 text-xs">
              <div className="flex items-center gap-3 font-semibold">
                <span className="text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" />
                  {grantSummary.successCount} berhasil
                </span>
                {grantSummary.failCount > 0 && (
                  <span className="text-rose-400 flex items-center gap-1">
                    <XCircle className="w-4 h-4" />
                    {grantSummary.failCount} gagal
                  </span>
                )}
              </div>
              {grantSummary.results.some(r => !r.success) && (
                <div className="max-h-28 overflow-y-auto space-y-1 text-[11px] text-rose-300">
                  {grantSummary.results
                    .filter(r => !r.success)
                    .map((r, i) => (
                      <div key={`${r.assetId}-${r.targetId}-${i}`}>
                        Asset {r.assetId} &rarr; {r.targetType} {r.targetId}: {typeof r.error === 'string' ? r.error : JSON.stringify(r.error)}
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          {archiveMessage && (
            <div className="rounded-xl p-3 border border-amber-500/30 bg-amber-500/10 text-amber-200 text-xs flex items-center gap-2">
              <Archive className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{archiveMessage}</span>
            </div>
          )}

          {subTab === 'scan' && scanResult && (
            <div className="rounded-xl p-3.5 border border-emerald-500/25 bg-black/35 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                  <FileJson className="w-4 h-4" />
                  <span>
                    Hasil Scan: {scanResult.count} audio aktif ({scanResult.skippedModerated} moderated/archived dilewati
                    {scanResult.skippedDateFilter > 0 ? `, ${scanResult.skippedDateFilter} di luar filter tanggal` : ''}
                    {scanResult.skippedDurationFilter > 0 ? `, ${scanResult.skippedDurationFilter} di luar filter durasi` : ''})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        navigator.clipboard.writeText(scanResult.jsonText);
                        setCopiedJson(true);
                        setTimeout(() => setCopiedJson(false), 2000);
                      }
                    }}
                    className="px-3 py-1 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-200 text-[11px] font-semibold flex items-center gap-1"
                  >
                    {copiedJson ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedJson ? 'Tersalin' : 'Salin JSON'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const blob = new Blob([scanResult.jsonText], { type: 'application/json' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `roblox-audios-${robloxConfig.creatorId || 'scan'}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-neutral-200 text-[11px] font-semibold flex items-center gap-1"
                  >
                    <Download className="w-3 h-3" />
                    <span>Unduh .json</span>
                  </button>
                </div>
              </div>
              <pre className="max-h-56 overflow-auto rounded-lg bg-[#0c0d12] p-3 text-[11px] text-emerald-200 border border-white/[0.06]">
                {scanResult.jsonText}
              </pre>
            </div>
          )}

          {subTab === 'moderate' && moderatedScanResult && moderatedScanResult.moderatedAssets.length > 0 && (
            <div className="rounded-xl p-4 border border-rose-500/30 bg-rose-500/[0.06] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-rose-300">
                    Hasil Scan Moderated: {moderatedScanResult.moderatedAssets.length} asset terkena moderasi
                  </div>
                  <div className="text-[11px] text-neutral-400">
                    Total {moderatedScanResult.scannedCount} asset dipindai. Periksa daftar di bawah sebelum mengarsipkan.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleArchiveModerated(moderatedScanResult.moderatedAssets.map(a => a.assetId))}
                    disabled={isArchiving}
                    className="px-3.5 py-1.5 rounded-full bg-rose-500 hover:bg-rose-400 disabled:opacity-45 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {isArchiving ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Mengarsipkan...</span>
                      </>
                    ) : (
                      <>
                        <Archive className="w-3 h-3" />
                        <span>Arsipkan Semua ({moderatedScanResult.moderatedAssets.length})</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setModeratedScanResult(null)}
                    className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-neutral-300 text-[11px] font-semibold cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {moderatedScanResult.moderatedAssets.map(asset => (
                  <div
                    key={asset.assetId}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#0c0d12]/80 border border-white/[0.06] text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-white font-medium truncate">{asset.displayName}</p>
                      <p className="text-[11px] text-neutral-400 font-mono">
                        ID: {asset.assetId} • <span className="text-rose-400">{asset.moderationState}</span>
                      </p>
                    </div>
                    <a
                      href={asset.assetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-neutral-400 hover:text-amber-300 shrink-0"
                      title="Buka di Roblox"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          {subTab === 'permission' && inspectedPermissions && (
            <div className="rounded-xl p-3.5 border border-amber-500/25 bg-black/30 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-amber-300">
                  Permission Aktif untuk Asset ID {inspectedPermissions.assetId} ({inspectedPermissions.permissions.length})
                </span>
                <button
                  type="button"
                  onClick={() => setInspectedPermissions(null)}
                  className="text-[11px] text-neutral-400 hover:text-white cursor-pointer"
                >
                  Tutup
                </button>
              </div>
              {inspectedPermissions.permissions.length === 0 ? (
                <p className="text-[11px] text-neutral-400">Belum ada permission tambahan yang tercatat pada asset ini.</p>
              ) : (
                <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                  {inspectedPermissions.permissions.map((perm, idx) => (
                    <div
                      key={`${perm.subjectType}-${perm.subjectId}-${perm.action}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#0c0d12] border border-white/[0.06]"
                    >
                      <span className="text-neutral-200 font-mono text-[11px]">
                        {perm.subjectType} ID: {perm.subjectId} • <span className="text-emerald-300">{perm.action}</span>
                      </span>
                      <button
                        type="button"
                        disabled={isRevoking}
                        onClick={() =>
                          handleRevokePermissions({
                            assetId: inspectedPermissions.assetId,
                            subjectType: (perm.subjectType as PermissionSubjectType) || 'Universe',
                            subjectId: perm.subjectId,
                            action: perm.action === 'Edit' ? 'Edit' : 'Use'
                          })
                        }
                        className="px-2.5 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 text-[10px] font-semibold cursor-pointer disabled:opacity-45"
                      >
                        Cabut
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
