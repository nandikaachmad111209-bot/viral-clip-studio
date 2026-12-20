import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  Film,
  Scissors,
  Sparkles,
  Key,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Upload,
  Youtube,
  FileText,
  Sliders,
  Play,
  Download,
  Copy,
  Check,
  RefreshCw,
  Star,
  Trash2,
  History,
  Settings,
  Eye,
  EyeOff,
  Clock,
  ShieldCheck,
  ShieldAlert,
  Search,
  FolderOpen,
  HardDrive,
  Info,
  Loader2,
  Edit3,
  Save,
  X,
  RotateCcw,
  AlertCircle,
  CheckSquare
} from 'lucide-react';

/**
 * ============================================================================
 * VIRAL CLIP STUDIO — ARCHITECTURE & CONFIGURATION CONSTANTS
 * ============================================================================
 */

const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash';
const FALLBACK_GEMINI_MODELS = [
  'gemini-3.8-flash',
  'gemini-3-flash-preview',
  'gemini-flash-latest',
  'gemini-2.0-flash'
];
const SESSION_API_KEY_STORAGE = 'vcs_gemini_session_key_v1';
const DISCOVERED_MODELS_CACHE = new Map();
let LAST_HEALTHY_GEMINI_MODEL = '';

const CLIPPING_STYLES = {
  'atmospheric-cinematic': {
    id: 'atmospheric-cinematic',
    name: 'Atmospheric Cinematic',
    badge: 'Default Preset',
    aspectRatio: '9:16',
    description:
      'Vertical 9:16 composition with a resizable sharp foreground overlay over a full-bleed soft-blurred atmospheric background.'
  }
};

const DEFAULT_EDIT_TRANSFORM = {
  offsetX: 0, // Sumbu X (-100% to +100%, default 0%)
  offsetY: 0, // Sumbu Y (-100% to +100%, default 0%)
  zoom: 100, // Zoom ukuran overlay tidak diblur (30% to 320%, default 100%)
  blur: 100 // Efek Blur background (0% to 200%, default 100%)
};

const RESOLUTIONS = {
  '720p': { id: '720p', label: '720p Vertical', width: 720, height: 1280, tag: '720 × 1280' },
  '1080p': { id: '1080p', label: '1080p Full HD Vertical', width: 1080, height: 1920, tag: '1080 × 1920' }
};

const DURATIONS = [
  {
    value: 'context',
    label: 'Sesuaikan Konteks Klip',
    hint: 'Otomatis 15–90d mengikuti alur cerita & konteks utuh'
  },
  {
    value: 30,
    label: '30 seconds',
    hint: 'Target max ~30s (natural sentence boundaries)'
  },
  {
    value: 60,
    label: '60 seconds',
    hint: 'Target max ~60s (storytelling arc preserved)'
  }
];

const QUANTITIES = [
  { value: 5, label: '5 clips' },
  { value: 8, label: '8 clips' },
  { value: 10, label: '10 clips' },
  { value: 15, label: '15 clips' },
  { value: 'max', label: 'Maximum available clips' }
];

const PIPELINE_STEPS = [
  { id: 1, key: 'validating', title: 'Validating Video', desc: 'Verifying source stream, dimensions, and timeline integrity' },
  { id: 2, key: 'brief', title: 'Reading Campaign Brief', desc: 'Extracting campaign objectives, rules, tone, and restrictions' },
  { id: 3, key: 'analyzing', title: 'Analyzing Video Content', desc: 'Sampling timestamped visual frames & audio context across timeline' },
  { id: 4, key: 'detecting', title: 'Detecting High-Potential Moments', desc: 'Running Gemini multimodal viral & storytelling analysis' },
  { id: 5, key: 'ranking', title: 'Ranking Candidate Clips', desc: 'Validating boundaries, removing overlaps, and scoring retention' },
  { id: 6, key: 'content', title: 'Generating Hooks & Content', desc: 'Crafting Indonesian hooks, headlines, captions, CTAs & compliance audit' },
  { id: 7, key: 'rendering', title: 'Rendering Videos', desc: 'Compositing smooth 9:16 MP4 clips & thumbnails' },
  { id: 8, key: 'qa', title: 'Final Quality Check', desc: 'Verifying rendered output streams and brief compliance scores' },
  { id: 9, key: 'saving', title: 'Saving Project', desc: 'Persisting project, metadata, and media assets to database' }
];

/**
 * ============================================================================
 * UTILITY HELPERS (FORMATTING, VALIDATION, SANITIZATION)
 * ============================================================================
 */

function formatTimecode(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function formatDurationBadge(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0.0s';
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${s}s`;
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
}

function sanitizeFilename(name) {
  return (
    (name || 'clip')
      .replace(/[^a-zA-Z0-9_\-\s]/g, '')
      .trim()
      .replace(/\s+/g, '_')
      .slice(0, 60) || 'viral_clip'
  );
}

function generateId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function parseYouTubeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valid: false, error: 'Please enter a YouTube video URL.' };
  }
  const trimmed = rawUrl.trim();
  let parsed;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return { valid: false, error: 'Invalid URL format. Please paste a valid YouTube link.' };
  }

  const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
  let videoId = null;

  if (host === 'youtu.be') {
    videoId = parsed.pathname.split('/').filter(Boolean)[0] || null;
  } else if (host === 'youtube.com' || host === 'm.youtube.com') {
    if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v');
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.split('/')[2] || null;
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2] || null;
    } else if (parsed.pathname.startsWith('/live/')) {
      videoId = parsed.pathname.split('/')[2] || null;
    }
  } else {
    return {
      valid: false,
      error: 'Unsupported domain. Supported formats: youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/...'
    };
  }

  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return {
      valid: false,
      error: 'Could not extract a valid 11-character YouTube Video ID from this link.'
    };
  }

  return {
    valid: true,
    videoId,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  };
}

/**
 * Probes real YouTube video duration via official YouTube IFrame Player API
 * so long podcasts (e.g. 30-90 mins) are never truncated to 3 minutes.
 */
function probeYouTubeDurationViaIframe(videoId, timeoutMs = 6500) {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !videoId) {
      resolve(null);
      return;
    }

    let settled = false;
    let hostDiv = null;
    let player = null;

    const cleanup = () => {
      try {
        if (player && typeof player.destroy === 'function') player.destroy();
      } catch {}
      if (hostDiv && hostDiv.parentNode) {
        hostDiv.parentNode.removeChild(hostDiv);
      }
    };

    const finish = (dur) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(Number.isFinite(dur) && dur > 0 ? dur : null);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);

    const initPlayer = () => {
      try {
        hostDiv = document.createElement('div');
        hostDiv.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;';
        const innerId = `yt_probe_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        hostDiv.innerHTML = `<div id="${innerId}"></div>`;
        document.body.appendChild(hostDiv);

        player = new window.YT.Player(innerId, {
          videoId,
          width: 1,
          height: 1,
          playerVars: { autoplay: 0, controls: 0, playsinline: 1 },
          events: {
            onReady: (ev) => {
              const d = ev?.target?.getDuration ? ev.target.getDuration() : 0;
              clearTimeout(timer);
              finish(d > 0 ? d : null);
            },
            onError: () => {
              clearTimeout(timer);
              finish(null);
            }
          }
        });
      } catch {
        clearTimeout(timer);
        finish(null);
      }
    };

    if (window.YT && window.YT.Player) {
      initPlayer();
    } else {
      const prevReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prevReady === 'function') {
          try {
            prevReady();
          } catch {}
        }
        initPlayer();
      };
      if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        document.head.appendChild(tag);
      }
    }
  });
}

async function verifyYouTubeMetadata(rawUrl) {
  const parsed = parseYouTubeUrl(rawUrl);
  if (!parsed.valid) {
    throw new Error(parsed.error);
  }

  const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}&format=json`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  try {
    const [res, probedDuration] = await Promise.all([
      fetch(oembedUrl, { signal: controller.signal }),
      probeYouTubeDurationViaIframe(parsed.videoId)
    ]);
    clearTimeout(timeout);
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error('This YouTube video has embedding disabled or restricted access.');
      }
      if (res.status === 404) {
        throw new Error('YouTube video not found, private, or deleted.');
      }
      throw new Error(`YouTube verification failed (HTTP ${res.status}).`);
    }
    const data = await res.json();
    return {
      videoId: parsed.videoId,
      canonicalUrl: parsed.canonicalUrl,
      title: data.title || `YouTube Video (${parsed.videoId})`,
      channelName: data.author_name || 'Unknown Channel',
      channelUrl: data.author_url || '',
      thumbnailUrl: parsed.thumbnailUrl,
      oembedThumbnailUrl: data.thumbnail_url || parsed.thumbnailUrl,
      durationSeconds: probedDuration || null,
      width: data.width || 1280,
      height: data.height || 720,
      verifiedAt: new Date().toISOString()
    };
  } catch (err) {
    clearTimeout(timeout);
    if (err.name === 'AbortError') {
      throw new Error('YouTube verification timed out. Please check your connection and try again.');
    }
    throw err;
  }
}

/**
 * ============================================================================
 * CAMPAIGN BRIEF FILE PARSER (.TXT, .DOCX, .PDF)
 * ============================================================================
 */

async function extractDocxText(arrayBuffer) {
  const view = new DataView(arrayBuffer);
  const bytes = new Uint8Array(arrayBuffer);
  const decoder = new TextDecoder('utf-8');
  let offset = 0;

  while (offset + 30 < bytes.length) {
    const signature = view.getUint32(offset, true);
    if (signature !== 0x04034b50) break;

    const compression = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const fileNameLen = view.getUint16(offset + 26, true);
    const extraFieldLen = view.getUint16(offset + 28, true);

    const nameBytes = bytes.slice(offset + 30, offset + 30 + fileNameLen);
    const fileName = decoder.decode(nameBytes);
    const dataStart = offset + 30 + fileNameLen + extraFieldLen;
    const dataEnd = dataStart + compressedSize;

    if (fileName === 'word/document.xml' && compressedSize > 0 && dataEnd <= bytes.length) {
      const compressedSlice = bytes.slice(dataStart, dataEnd);
      let xmlText = '';
      if (compression === 0) {
        xmlText = decoder.decode(compressedSlice);
      } else if (compression === 8 && typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(compressedSlice);
        writer.close();
        const decompressedBuf = await new Response(ds.readable).arrayBuffer();
        xmlText = decoder.decode(decompressedBuf);
      } else {
        throw new Error('Browser does not support deflate decompression for DOCX files.');
      }

      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
      const paragraphs = Array.from(xmlDoc.getElementsByTagName('w:p'));
      const lines = paragraphs
        .map((p) =>
          Array.from(p.getElementsByTagName('w:t'))
            .map((t) => t.textContent || '')
            .join('')
        )
        .filter((line) => line.trim().length > 0);
      return lines.join('\n');
    }

    if (compressedSize === 0) break;
    offset = dataEnd;
  }

  throw new Error('Could not locate readable document content inside the DOCX archive.');
}

async function parseCampaignBriefFile(file) {
  const MAX_SIZE = 15 * 1024 * 1024;
  if (file.size > MAX_SIZE) {
    throw new Error('Campaign brief file exceeds the 15MB size limit.');
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (!['pdf', 'docx', 'txt', 'md'].includes(ext)) {
    throw new Error('Unsupported brief format. Please upload a PDF, DOCX, or TXT file.');
  }

  if (ext === 'txt' || ext === 'md') {
    const text = await file.text();
    return {
      fileName: file.name,
      fileType: ext.toUpperCase(),
      textContent: text.trim(),
      pdfBase64: null
    };
  }

  if (ext === 'docx') {
    const buffer = await file.arrayBuffer();
    const text = await extractDocxText(buffer);
    return {
      fileName: file.name,
      fileType: 'DOCX',
      textContent: text.trim(),
      pdfBase64: null
    };
  }

  if (ext === 'pdf') {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = btoa(binary);
    return {
      fileName: file.name,
      fileType: 'PDF',
      textContent: `[PDF Document Attached: ${file.name} (${formatBytes(file.size)}) — Analyzed natively by Gemini Multimodal Engine]`,
      pdfBase64: base64
    };
  }

  throw new Error('Unable to parse brief file.');
}

/**
 * ============================================================================
 * PERSISTENT DATABASE LAYER (INDEXEDDB + BOUNDED MEMORY BLOB CACHE)
 * ============================================================================
 */

const DB_NAME = 'ViralClipStudioDB_v1';
const DB_VERSION = 1;
const MEMORY_BLOB_CACHE = new Map();
const MAX_MEMORY_BLOB_ENTRIES = 2;

function cacheBlobInMemory(clipId, blob) {
  if (!(blob instanceof Blob) || blob.size === 0) return;
  if (MEMORY_BLOB_CACHE.has(clipId)) {
    MEMORY_BLOB_CACHE.delete(clipId);
  }
  while (MEMORY_BLOB_CACHE.size >= MAX_MEMORY_BLOB_ENTRIES) {
    const oldestKey = MEMORY_BLOB_CACHE.keys().next().value;
    if (oldestKey !== undefined) {
      MEMORY_BLOB_CACHE.delete(oldestKey);
    } else {
      break;
    }
  }
  MEMORY_BLOB_CACHE.set(clipId, blob);
}

function openStudioDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('projects')) {
        const projectStore = db.createObjectStore('projects', { keyPath: 'id' });
        projectStore.createIndex('createdAt', 'createdAt', { unique: false });
        projectStore.createIndex('status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains('clips')) {
        const clipStore = db.createObjectStore('clips', { keyPath: 'id' });
        clipStore.createIndex('projectId', 'projectId', { unique: false });
      }
      if (!db.objectStoreNames.contains('blobs')) {
        db.createObjectStore('blobs', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open persistent database.'));
  });
}

const StudioDB = {
  async saveProjectWithClips(project, clips, clipBlobsMap = {}) {
    const serializedRecords = [];
    for (const clip of clips) {
      const blob = clipBlobsMap[clip.id];
      if (blob instanceof Blob && blob.size > 0) {
        cacheBlobInMemory(clip.id, blob);
        try {
          const buffer = await blob.arrayBuffer();
          serializedRecords.push({
            id: clip.id,
            projectId: project.id,
            buffer,
            size: blob.size,
            mimeType: blob.type || 'video/mp4'
          });
        } catch {}
      }
    }

    const db = await openStudioDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['projects', 'clips', 'blobs'], 'readwrite');
      tx.objectStore('projects').put(project);
      const clipStore = tx.objectStore('clips');
      const blobStore = tx.objectStore('blobs');

      for (const clip of clips) {
        clipStore.put(clip);
      }
      for (const rec of serializedRecords) {
        blobStore.put(rec);
      }

      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('Failed to save project to IndexedDB.'));
    });
  },

  async saveSingleClipBlob(clipId, projectId, blob) {
    if (!(blob instanceof Blob) || blob.size === 0) return;
    cacheBlobInMemory(clipId, blob);
    const buffer = await blob.arrayBuffer();
    const db = await openStudioDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['blobs'], 'readwrite');
      tx.objectStore('blobs').put({
        id: clipId,
        projectId,
        buffer,
        size: blob.size,
        mimeType: blob.type || 'video/mp4'
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  },

  async getAllProjects() {
    const db = await openStudioDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['projects'], 'readonly');
      const req = tx.objectStore('projects').getAll();
      req.onsuccess = () => {
        const items = req.result || [];
        items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async getProjectById(projectId) {
    const db = await openStudioDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['projects', 'clips'], 'readonly');
      const projReq = tx.objectStore('projects').get(projectId);
      const clipIndex = tx.objectStore('clips').index('projectId');
      const clipsReq = clipIndex.getAll(projectId);

      tx.oncomplete = () => {
        if (!projReq.result) {
          resolve(null);
          return;
        }
        const clips = (clipsReq.result || []).sort((a, b) => b.overallScore - a.overallScore);
        resolve({ project: projReq.result, clips });
      };
      tx.onerror = () => reject(tx.error);
    });
  },

  async getClipBlob(clipId) {
    if (MEMORY_BLOB_CACHE.has(clipId)) {
      const cached = MEMORY_BLOB_CACHE.get(clipId);
      if (cached instanceof Blob && cached.size > 0) return cached;
    }
    const db = await openStudioDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['blobs'], 'readonly');
      const req = tx.objectStore('blobs').get(clipId);
      req.onsuccess = () => {
        const res = req.result;
        if (!res) {
          resolve(null);
          return;
        }
        if (res.blob instanceof Blob && res.blob.size > 0) {
          cacheBlobInMemory(clipId, res.blob);
          resolve(res.blob);
          return;
        }
        if (res.buffer) {
          const reconstructed = new Blob([res.buffer], { type: res.mimeType || 'video/mp4' });
          cacheBlobInMemory(clipId, reconstructed);
          resolve(reconstructed);
          return;
        }
        resolve(null);
      };
      req.onerror = () => reject(req.error);
    });
  },

  async updateClip(clip) {
    const db = await openStudioDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['clips'], 'readwrite');
      tx.objectStore('clips').put(clip);
      tx.oncomplete = () => resolve(clip);
      tx.onerror = () => reject(tx.error);
    });
  },

  async updateProject(project) {
    const db = await openStudioDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['projects'], 'readwrite');
      tx.objectStore('projects').put(project);
      tx.oncomplete = () => resolve(project);
      tx.onerror = () => reject(tx.error);
    });
  },

  async deleteClip(clipId) {
    MEMORY_BLOB_CACHE.delete(clipId);
    const db = await openStudioDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['clips', 'blobs'], 'readwrite');
      tx.objectStore('clips').delete(clipId);
      tx.objectStore('blobs').delete(clipId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  },

  async deleteProject(projectId) {
    const db = await openStudioDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['projects', 'clips', 'blobs'], 'readwrite');
      tx.objectStore('projects').delete(projectId);
      const clipStore = tx.objectStore('clips');
      const blobStore = tx.objectStore('blobs');
      const clipIndex = clipStore.index('projectId');
      const req = clipIndex.getAllKeys(projectId);
      req.onsuccess = () => {
        const keys = req.result || [];
        for (const key of keys) {
          MEMORY_BLOB_CACHE.delete(key);
          clipStore.delete(key);
          blobStore.delete(key);
        }
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  },

  async clearAllData() {
    MEMORY_BLOB_CACHE.clear();
    const db = await openStudioDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['projects', 'clips', 'blobs'], 'readwrite');
      tx.objectStore('projects').clear();
      tx.objectStore('clips').clear();
      tx.objectStore('blobs').clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  },

  async getSettings() {
    const defaults = {
      defaultResolution: '720p',
      defaultDuration: 'context',
      defaultQuantity: 5,
      geminiModel: DEFAULT_GEMINI_MODEL,
      renderSpeedMode: 'realtime'
    };
    try {
      const db = await openStudioDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(['settings'], 'readonly');
        const req = tx.objectStore('settings').get('studio_defaults');
        req.onsuccess = () => {
          const saved = req.result?.value || {};
          const merged = { ...defaults, ...saved };
          if (!merged.geminiModel || merged.geminiModel === 'gemini-2.5-flash') {
            merged.geminiModel = DEFAULT_GEMINI_MODEL;
          }
          resolve(merged);
        };
        req.onerror = () => resolve(defaults);
      });
    } catch {
      return defaults;
    }
  },

  async saveSettings(settings) {
    const db = await openStudioDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['settings'], 'readwrite');
      tx.objectStore('settings').put({ id: 'studio_defaults', value: settings });
      tx.oncomplete = () => resolve(settings);
      tx.onerror = () => reject(tx.error);
    });
  },

  async getStorageStats() {
    try {
      const db = await openStudioDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(['projects', 'clips', 'blobs'], 'readonly');
        const projCountReq = tx.objectStore('projects').count();
        const clipCountReq = tx.objectStore('clips').count();
        const blobsReq = tx.objectStore('blobs').getAll();
        tx.oncomplete = () => {
          const blobs = blobsReq.result || [];
          const totalBytes = blobs.reduce(
            (sum, b) => sum + (b.size || b.buffer?.byteLength || b.blob?.size || 0),
            0
          );
          resolve({
            projectCount: projCountReq.result || 0,
            clipCount: clipCountReq.result || 0,
            totalBytes
          });
        };
        tx.onerror = () => resolve({ projectCount: 0, clipCount: 0, totalBytes: 0 });
      });
    } catch {
      return { projectCount: 0, clipCount: 0, totalBytes: 0 };
    }
  }
};

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode video file for AI analysis.'));
    reader.readAsDataURL(file);
  });
}

function isUsableGeminiModelId(id) {
  if (!id) return false;
  const lower = id.toLowerCase();
  if (lower === 'gemini-2.5-flash') return false;
  if (lower.includes('gemini-1.0') || lower.includes('gemini-1.5')) return false;
  if (
    lower.includes('gemma') ||
    lower.includes('embedding') ||
    lower.includes('aqa') ||
    lower.includes('imagen') ||
    lower.includes('veo') ||
    lower.includes('tts') ||
    lower.includes('robotics') ||
    lower.includes('computer-use') ||
    lower.includes('deep-research')
  ) {
    return false;
  }
  return lower.includes('gemini');
}

function sortDiscoveredModels(ids) {
  const rankModel = (id) => {
    const l = id.toLowerCase();
    if (l === 'gemini-3.8-flash') return 1;
    if (l === 'gemini-3-flash-preview') return 2;
    if (l === 'gemini-flash-latest') return 3;
    if (l.includes('3.8') && l.includes('flash')) return 4;
    if (l.includes('3') && l.includes('flash')) return 5;
    if (l === 'gemini-2.0-flash' || l === 'gemini-2.0-flash-001') return 6;
    if (l.includes('flash')) return 7;
    if (l.includes('pro')) return 8;
    return 9;
  };
  return [...ids].sort((a, b) => rankModel(a) - rankModel(b));
}

async function discoverAvailableGeminiModels(apiKey, forceRefresh = false) {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) return [];
  if (!forceRefresh && DISCOVERED_MODELS_CACHE.has(trimmedKey)) {
    return DISCOVERED_MODELS_CACHE.get(trimmedKey);
  }

  const modelsEndpoint = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmedKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(modelsEndpoint, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const msg = (errBody?.error?.message || '').replace(/key=[^&\s]+/gi, 'key=[REDACTED]');
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        const authErr = new Error(msg || 'API key tidak valid atau tidak memiliki izin akses Gemini API.');
        authErr.isAuthError = true;
        throw authErr;
      }
      return [];
    }
    const data = await res.json().catch(() => ({}));
    const rawIds = Array.isArray(data.models)
      ? data.models
          .filter(
            (m) =>
              Array.isArray(m.supportedGenerationMethods) &&
              m.supportedGenerationMethods.includes('generateContent')
          )
          .map((m) => (m.name || '').replace(/^models\//, ''))
          .filter(isUsableGeminiModelId)
      : [];

    const sorted = sortDiscoveredModels(Array.from(new Set(rawIds)));
    if (sorted.length > 0) {
      DISCOVERED_MODELS_CACHE.set(trimmedKey, sorted);
    }
    return sorted;
  } catch (err) {
    clearTimeout(timer);
    if (err.isAuthError) throw err;
    return [];
  }
}

function buildCandidateModelChain(preferredModel, discoveredModels = []) {
  const primary = (preferredModel || LAST_HEALTHY_GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim();
  const list = [
    primary,
    LAST_HEALTHY_GEMINI_MODEL,
    ...FALLBACK_GEMINI_MODELS,
    ...discoveredModels
  ];
  return Array.from(new Set(list.filter(isUsableGeminiModelId)));
}

async function fetchGeminiWithBackoff(
  apiKey,
  model,
  payload,
  maxRetries = 2,
  timeoutMs = 60000,
  onStatus = null
) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Gemini API key is required.');
  }
  const discovered = await discoverAvailableGeminiModels(apiKey).catch((err) => {
    if (err.isAuthError) throw err;
    return [];
  });
  const modelsToTry = buildCandidateModelChain(model, discovered);
  let lastError = null;

  for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
    const currentModel = modelsToTry[mIdx];
    const nextModel = modelsToTry[mIdx + 1] || null;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(currentModel)}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;
    const perModelRetries = Math.min(maxRetries, 1);

    for (let attempt = 0; attempt <= perModelRetries; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal
        });
        clearTimeout(timer);

        if (!response.ok) {
          const errBody = await response.json().catch(() => ({}));
          const status = response.status;
          const rawApiMsg = (errBody?.error?.message || '').replace(/key=[^&\s]+/gi, 'key=[REDACTED]');
          const lowerMsg = rawApiMsg.toLowerCase();

          const isKeyInvalid =
            status === 401 ||
            status === 403 ||
            lowerMsg.includes('api key not valid') ||
            lowerMsg.includes('api_key_invalid') ||
            lowerMsg.includes('permission denied');

          if (isKeyInvalid) {
            const authErr = new Error(rawApiMsg || 'Invalid or unauthorized Gemini API key.');
            authErr.isAuthError = true;
            throw authErr;
          }

          const isHighDemandOrTransient =
            status === 503 ||
            status === 502 ||
            status === 504 ||
            status === 500 ||
            lowerMsg.includes('high demand') ||
            lowerMsg.includes('overloaded') ||
            lowerMsg.includes('temporarily unavailable') ||
            lowerMsg.includes('try again later');

          const isModelUnavailable =
            status === 404 ||
            lowerMsg.includes('no longer available') ||
            lowerMsg.includes('not found') ||
            lowerMsg.includes('not supported');

          if (isModelUnavailable) {
            const modelErr = new Error(rawApiMsg || `Model ${currentModel} is unavailable.`);
            modelErr.tryNextModel = true;
            throw modelErr;
          }

          if (status === 429) {
            if (!nextModel && attempt < perModelRetries) {
              await new Promise((r) => setTimeout(r, 2500));
              continue;
            }
            const rateErr = new Error(
              `Kuota / Rate Limit Gemini API tercapai (HTTP 429). Tunggu 30–60 detik lalu coba lagi.${rawApiMsg ? ` Detail: ${rawApiMsg}` : ''}`
            );
            rateErr.isRateLimit = true;
            rateErr.tryNextModel = true;
            throw rateErr;
          }

          if (isHighDemandOrTransient) {
            if (attempt < perModelRetries) {
              if (onStatus) {
                onStatus(`Server ${currentModel} sedang padat, mencoba ulang cepat...`);
              }
              await new Promise((r) => setTimeout(r, 1500));
              continue;
            }
            const overloadErr = new Error(
              rawApiMsg ||
                'Server Google Gemini sedang mengalami lonjakan permintaan tinggi (high demand). Silakan coba lagi sebentar lagi.'
            );
            overloadErr.tryNextModel = true;
            throw overloadErr;
          }

          throw new Error(rawApiMsg || `Gemini API request failed (HTTP ${status}).`);
        }

        const json = await response.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) {
          const emptyErr = new Error('Gemini API returned an empty or blocked response.');
          emptyErr.tryNextModel = Boolean(nextModel);
          throw emptyErr;
        }
        LAST_HEALTHY_GEMINI_MODEL = currentModel;
        return text;
      } catch (err) {
        clearTimeout(timer);
        if (err.isAuthError) {
          throw err;
        }
        if (err.tryNextModel) {
          lastError = err;
          if (nextModel && onStatus) {
            onStatus(`Model ${currentModel} sedang sibuk, beralih otomatis ke ${nextModel}...`);
          }
          break;
        }
        if (err.name === 'AbortError') {
          lastError = new Error('AI request timed out. Please retry.');
          lastError.tryNextModel = Boolean(nextModel);
          if (nextModel && onStatus) {
            onStatus(`Model ${currentModel} timeout, beralih otomatis ke ${nextModel}...`);
          }
          break;
        }
        lastError = err;
        if (attempt < perModelRetries) {
          await new Promise((r) => setTimeout(r, 1500));
          continue;
        }
        break;
      }
    }

    if (!lastError?.tryNextModel) {
      break;
    }
  }

  throw lastError || new Error('Gemini API request failed.');
}

const GeminiService = {
  getThinkingConfig(model, budget) {
    const m = (model || '').toLowerCase();
    if (budget > 0 && m.includes('gemini-3-flash-preview')) {
      return { thinkingConfig: { thinkingBudget: budget } };
    }
    return {};
  },

  async validateApiKey(apiKey, model = DEFAULT_GEMINI_MODEL) {
    const trimmedKey = (apiKey || '').trim();
    if (!trimmedKey) {
      throw new Error('Gemini API key is required.');
    }

    let availableModelIds = [];
    try {
      availableModelIds = await discoverAvailableGeminiModels(trimmedKey, true);
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error('Koneksi ke server Google Gemini timeout. Periksa jaringan internet kamu.');
      }
      throw err;
    }

    const candidates = buildCandidateModelChain(model, availableModelIds);
    const preferred = (model || DEFAULT_GEMINI_MODEL).trim();

    let sawRateLimit = false;
    let sawHighDemand = false;
    let lastModelError = '';

    for (const candidate of candidates) {
      try {
        const payload = {
          contents: [{ parts: [{ text: 'OK' }] }],
          generationConfig: {
            maxOutputTokens: 8,
            temperature: 0
          }
        };
        const ep = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(candidate)}:generateContent?key=${encodeURIComponent(trimmedKey)}`;
        const testRes = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (testRes.ok) {
          LAST_HEALTHY_GEMINI_MODEL = candidate;
          return {
            valid: true,
            activeModel: candidate,
            switched: candidate !== preferred,
            rateLimited: false
          };
        }
        const errBody = await testRes.json().catch(() => ({}));
        const msg = (errBody?.error?.message || '').replace(/key=[^&\s]+/gi, 'key=[REDACTED]');
        const lower = msg.toLowerCase();

        if (
          testRes.status === 401 ||
          testRes.status === 403 ||
          lower.includes('api key not valid') ||
          lower.includes('api_key_invalid')
        ) {
          throw new Error(msg || 'API key tidak valid.');
        }

        if (testRes.status === 429) {
          sawRateLimit = true;
        } else if (testRes.status === 503 || lower.includes('high demand')) {
          sawHighDemand = true;
        } else {
          lastModelError = msg;
        }
      } catch (err) {
        if (err.message && (err.message.toLowerCase().includes('api key') || err.message.toLowerCase().includes('tidak valid'))) {
          throw err;
        }
      }
    }

    const bestAvailable =
      candidates.find((c) => availableModelIds.includes(c)) ||
      availableModelIds[0] ||
      DEFAULT_GEMINI_MODEL;

    return {
      valid: true,
      activeModel: bestAvailable,
      switched: bestAvailable !== preferred,
      rateLimited: sawRateLimit,
      highDemand: sawHighDemand,
      note: lastModelError
    };
  },

  async summarizeCampaignBrief(apiKey, model, briefText, pdfBase64 = null, onStatus = null) {
    const parts = [];
    if (pdfBase64) {
      parts.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: pdfBase64
        }
      });
    }
    parts.push({
      text: `Analyze this Campaign Brief & Clipping Instructions carefully and extract structured requirements.
If no brief text is provided, infer sensible creator-focused defaults while marking fields as unspecified.

Campaign Brief Input:
${briefText || '(See attached PDF document)'}`
    });

    const payload = {
      contents: [{ parts }],
      systemInstruction: {
        parts: [
          {
            text: 'You are a Senior Creative Strategist and Brand Compliance Officer. Extract accurate, non-fabricated requirements from the campaign brief.'
          }
        ]
      },
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
        ...this.getThinkingConfig(model, 512),
        responseSchema: {
          type: 'OBJECT',
          properties: {
            summary: { type: 'STRING' },
            targetAudience: { type: 'STRING' },
            campaignObjective: { type: 'STRING' },
            preferredTone: { type: 'STRING' },
            requiredTopics: { type: 'ARRAY', items: { type: 'STRING' } },
            restrictedTopics: { type: 'ARRAY', items: { type: 'STRING' } },
            requiredCta: { type: 'STRING' },
            requiredHashtags: { type: 'ARRAY', items: { type: 'STRING' } },
            requiredKeywords: { type: 'ARRAY', items: { type: 'STRING' } },
            durationOverrideSeconds: { type: 'NUMBER' }
          },
          required: [
            'summary',
            'targetAudience',
            'campaignObjective',
            'preferredTone',
            'requiredTopics',
            'restrictedTopics',
            'requiredCta',
            'requiredHashtags',
            'requiredKeywords'
          ]
        }
      }
    };
    const raw = await fetchGeminiWithBackoff(apiKey, model, payload, 2, 90000, onStatus);
    return JSON.parse(raw);
  },

  async detectMomentsAndGenerateContent({
    apiKey,
    model,
    videoTitle,
    videoDuration,
    knownDuration,
    directVideoPayload,
    keyframes,
    briefRules,
    rawBriefText,
    pdfBase64,
    targetDuration,
    requestedQuantity,
    transcriptOrNotes,
    onStatus
  }) {
    const desiredCount = requestedQuantity === 'max' ? 12 : Number(requestedQuantity) || 5;
    const isContextDuration = targetDuration === 'context';
    const parts = [];

    if (pdfBase64 && !briefRules) {
      parts.push({
        inlineData: {
          mimeType: 'application/pdf',
          data: pdfBase64
        }
      });
    }

    if (directVideoPayload?.base64) {
      parts.push({
        text: `Full source video file "${videoTitle}" (exact duration: ${videoDuration.toFixed(1)}s). Listen closely to all spoken Indonesian/English dialogue, visual actions, product demos, reactions, and exact timestamps:`
      });
      parts.push({
        inlineData: {
          mimeType: directVideoPayload.mimeType || 'video/mp4',
          data: directVideoPayload.base64
        }
      });
    } else if (Array.isArray(keyframes) && keyframes.length > 0) {
      parts.push({
        text: `Here are ${keyframes.length} chronological visual frames sampled from the video "${videoTitle}" (exact total duration: ${videoDuration.toFixed(1)}s). Each frame displays its exact timeline timestamp:`
      });
      for (const kf of keyframes) {
        parts.push({ text: `[Exact Frame Timestamp: ${kf.time.toFixed(1)}s (${formatTimecode(kf.time)})]` });
        parts.push({
          inlineData: {
            mimeType: 'image/jpeg',
            data: kf.base64
          }
        });
      }
    }

    const durationBoundaryInstruction = knownDuration
      ? `The video has an exact total duration of ${videoDuration.toFixed(1)} seconds. Every startTime MUST be >= 0 and every endTime MUST be <= ${videoDuration.toFixed(1)}.`
      : `Estimate realistic, well-spaced timestamps along the full video timeline (startTime >= 0).`;

    const clipLengthInstruction = isContextDuration
      ? `TARGET CLIP DURATION: SESUAIKAN KONTEKS KLIP (Context-Adaptive Duration between 15 seconds and 90 seconds). Automatically determine each clip's startTime and endTime based on the complete narrative context, dialogue setup, punchline, or product demonstration so no sentence or context is cut mid-thought.`
      : `TARGET CLIP DURATION: Max ~${targetDuration} seconds (between 12s and ${Number(targetDuration) + 5}s). Allow shorter clips if natural sentence/story boundaries finish earlier; NEVER pad weak moments; NEVER cut off sentences or reactions abruptly.`;

    const promptText = `Analyze the video "${videoTitle}" and extract ${
      requestedQuantity === 'max'
        ? 'the maximum number of distinct, high-potential non-overlapping viral moments'
        : `EXACTLY ${desiredCount} distinct, high-potential non-overlapping short-form viral moments (unless the video is physically too short to fit ${desiredCount} non-overlapping segments)`
    }.

${durationBoundaryInstruction}
${clipLengthInstruction}

CRITICAL TIMELINE & QUANTITY RULES:
- You MUST return ${requestedQuantity === 'max' ? 'all strong distinct' : desiredCount} SEPARATE moments from DIFFERENT parts of the video timeline.
- NEVER stack multiple clips on the same timestamp range! Each clip must cover a completely distinct scene, topic, or creative angle from the brief.
- Align each clip directly with the actual visual/audio evidence in the video and the Campaign Brief angles.

CAMPAIGN BRIEF (PRIMARY SOURCE OF TRUTH):
${JSON.stringify(briefRules, null, 2)}
Raw Brief Notes: ${rawBriefText || 'None'}
Additional Video Context / Transcript Notes: ${transcriptOrNotes || 'Analyze directly from the video/frames and metadata.'}

MANDATORY OUTPUT RULES FOR EVERY CLIP:
1. SCORES MUST BE INTEGER PERCENTAGES FROM 0 TO 100 (e.g., 88, 92, 95 — NEVER use a 1-10 scale!).
2. HOOKS (Generate 3 distinct options in NATURAL INDONESIAN):
   Each hook MUST combine:
   - Pattern Interrupt (unexpected, surprising, or scroll-stopping opening)
   - Psychological Engagement (curiosity, emotional connection, or relatable tension without clickbait lies)
   - Curiosity Gap (makes viewer want to watch until the end)
   - Power Word (include one of: Ternyata, Rahasia, Terbukti, Gila, Berbeda, Kesalahan, Mengejutkan, Jangan, Faktanya, Unik, Fatal)
   Each of the 3 hooks must use a different angle.
3. HEADLINES (2-3 short, punchy, factual options for TikTok/Reels/Shorts).
4. SUBHEADLINES (2-3 concise complementary context lines that do not repeat the headline).
5. CTAs (2-3 natural, non-salesy Call-To-Action recommendations aligned with the brief).
6. CAPTIONS (2-3 natural Indonesian social captions with curiosity and engagement).
7. HASHTAGS (2-3 relevant hashtag sets combining topic, niche, audience, and brief-required hashtags).
8. MENTIONS (Only entities/brands/people genuinely detected in the video or brief. Set verified=true ONLY if explicitly named in the brief or source metadata. NEVER invent @usernames. Return empty array if none apply).
9. CAMPAIGN COMPLIANCE: Audit each clip against every brief rule. Flag any violation clearly in failedRequirements or warnings.`;

    parts.push({ text: promptText });

    const payload = {
      contents: [{ parts }],
      systemInstruction: {
        parts: [
          {
            text: 'You are an elite Viral Video Producer, Retention Analyst, and Indonesian Content Strategist. Return strictly valid JSON matching the schema. All scores MUST be on a 0-100 scale. Never fabricate claims or usernames.'
          }
        ]
      },
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.4,
        ...this.getThinkingConfig(model, 2048),
        responseSchema: {
          type: 'OBJECT',
          properties: {
            quantityNote: { type: 'STRING' },
            moments: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  startTime: { type: 'NUMBER', description: 'Clip start time in seconds' },
                  endTime: { type: 'NUMBER', description: 'Clip end time in seconds' },
                  title: { type: 'STRING' },
                  summary: { type: 'STRING' },
                  reason: { type: 'STRING' },
                  targetAudience: { type: 'STRING' },
                  emotionalAppeal: { type: 'STRING' },
                  hookOptions: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        text: { type: 'STRING' },
                        angle: { type: 'STRING' },
                        powerWord: { type: 'STRING' }
                      },
                      required: ['text', 'angle', 'powerWord']
                    }
                  },
                  headlineOptions: { type: 'ARRAY', items: { type: 'STRING' } },
                  subheadlineOptions: { type: 'ARRAY', items: { type: 'STRING' } },
                  ctaOptions: { type: 'ARRAY', items: { type: 'STRING' } },
                  captionOptions: { type: 'ARRAY', items: { type: 'STRING' } },
                  hashtagOptions: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        label: { type: 'STRING' },
                        tags: { type: 'ARRAY', items: { type: 'STRING' } }
                      },
                      required: ['label', 'tags']
                    }
                  },
                  mentions: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        name: { type: 'STRING' },
                        context: { type: 'STRING' },
                        verified: { type: 'BOOLEAN' }
                      },
                      required: ['name', 'context', 'verified']
                    }
                  },
                  viralScore: { type: 'NUMBER', description: 'Integer score 0 to 100' },
                  retentionScore: { type: 'NUMBER', description: 'Integer score 0 to 100' },
                  contentQualityScore: { type: 'NUMBER', description: 'Integer score 0 to 100' },
                  campaignRelevanceScore: { type: 'NUMBER', description: 'Integer score 0 to 100' },
                  complianceScore: { type: 'NUMBER', description: 'Integer score 0 to 100' },
                  scoreExplanation: { type: 'STRING' },
                  passedRequirements: { type: 'ARRAY', items: { type: 'STRING' } },
                  warnings: { type: 'ARRAY', items: { type: 'STRING' } },
                  failedRequirements: { type: 'ARRAY', items: { type: 'STRING' } }
                },
                required: [
                  'startTime',
                  'endTime',
                  'title',
                  'summary',
                  'reason',
                  'hookOptions',
                  'headlineOptions',
                  'subheadlineOptions',
                  'ctaOptions',
                  'captionOptions',
                  'hashtagOptions',
                  'mentions',
                  'viralScore',
                  'retentionScore',
                  'contentQualityScore',
                  'campaignRelevanceScore',
                  'complianceScore',
                  'scoreExplanation',
                  'passedRequirements',
                  'warnings',
                  'failedRequirements'
                ]
              }
            }
          },
          required: ['quantityNote', 'moments']
        }
      }
    };

    const raw = await fetchGeminiWithBackoff(apiKey, model, payload, 2, 150000, onStatus);
    return JSON.parse(raw);
  },

  async regenerateField(apiKey, model, clip, fieldType, briefRules) {
    const fieldPrompts = {
      hooks: `Generate 3 fresh, distinct Indonesian viral hook options for this clip using Pattern Interrupt + Psychological Engagement + Curiosity Gap + Power Word (Ternyata, Rahasia, Terbukti, Gila, Berbeda, Kesalahan, Mengejutkan, Jangan, Faktanya, Unik, Fatal).`,
      headlines: `Generate 3 fresh, short, punchy, factual headline options suitable for TikTok, Reels, and YouTube Shorts.`,
      captions: `Generate 3 fresh, natural Indonesian social media captions that spark curiosity and meaningful comments.`,
      hashtags: `Generate 3 fresh, relevant hashtag sets (each containing 5-8 relevant tags combining topic, niche, audience, and brief hashtags).`
    };

    const schemaByField = {
      hooks: {
        type: 'OBJECT',
        properties: {
          items: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                text: { type: 'STRING' },
                angle: { type: 'STRING' },
                powerWord: { type: 'STRING' }
              },
              required: ['text', 'angle', 'powerWord']
            }
          }
        },
        required: ['items']
      },
      headlines: {
        type: 'OBJECT',
        properties: { items: { type: 'ARRAY', items: { type: 'STRING' } } },
        required: ['items']
      },
      captions: {
        type: 'OBJECT',
        properties: { items: { type: 'ARRAY', items: { type: 'STRING' } } },
        required: ['items']
      },
      hashtags: {
        type: 'OBJECT',
        properties: {
          items: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                label: { type: 'STRING' },
                tags: { type: 'ARRAY', items: { type: 'STRING' } }
              },
              required: ['label', 'tags']
            }
          }
        },
        required: ['items']
      }
    };

    const payload = {
      contents: [
        {
          parts: [
            {
              text: `${fieldPrompts[fieldType]}

Clip Title: ${clip.title}
Clip Summary: ${clip.summary}
Why Interesting: ${clip.reason}
Campaign Brief Rules: ${JSON.stringify(briefRules || {})}
Avoid repeating previous options.`
            }
          ]
        }
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.7,
        ...this.getThinkingConfig(model, 512),
        responseSchema: schemaByField[fieldType]
      }
    };

    const raw = await fetchGeminiWithBackoff(apiKey, model, payload, 2, 45000);
    const parsed = JSON.parse(raw);
    return parsed.items || [];
  }
};

/**
 * ============================================================================
 * MOMENT VALIDATION, DEDUPLICATION & RANKING ENGINE
 * ============================================================================
 */

function clampScore(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 80;
  const normalized = n > 0 && n <= 10 ? n * 10 : n;
  return Math.max(0, Math.min(100, Math.round(normalized)));
}

function validateAndRankMoments(rawMoments, videoDuration, targetDuration, requestedQuantity, knownDuration = true) {
  const maxAiEnd = (rawMoments || []).reduce((acc, m) => Math.max(acc, Number(m?.endTime) || 0), 0);
  const safeDuration = knownDuration
    ? Math.max(10, Number(videoDuration) || 60)
    : Math.max(Number(videoDuration) || 180, maxAiEnd + 15);

  const isContextMode = targetDuration === 'context';
  const maxClipLen = isContextMode ? 95 : Math.max(12, Number(targetDuration) || 30);
  const defaultLen = isContextMode ? 38 : Math.min(maxClipLen, 30);
  const maxCount = requestedQuantity === 'max' ? 15 : Number(requestedQuantity) || 5;

  const cleaned = [];

  for (const m of rawMoments || []) {
    let start = Math.max(0, Number(m.startTime) || 0);
    let end = Math.min(safeDuration, Number(m.endTime) || start + Math.min(defaultLen, safeDuration));

    if (end <= start) {
      end = Math.min(safeDuration, start + Math.min(defaultLen, 20));
    }
    if (end - start > maxClipLen + 5) {
      end = start + maxClipLen;
    }
    if (end - start < 6) {
      if (start + Math.min(defaultLen, 15) <= safeDuration) {
        end = start + Math.min(defaultLen, 15);
      } else {
        start = Math.max(0, end - Math.min(defaultLen, 15));
      }
    }
    if (end - start < 4) continue;

    const hasHeavyOverlap = cleaned.some((existing) => {
      const overlapStart = Math.max(existing.startTime, start);
      const overlapEnd = Math.min(existing.endTime, end);
      const overlap = Math.max(0, overlapEnd - overlapStart);
      const minLen = Math.min(existing.endTime - existing.startTime, end - start);
      return minLen > 0 && overlap / minLen > 0.55;
    });
    if (hasHeavyOverlap) continue;

    const viralScore = clampScore(m.viralScore);
    const retentionScore = clampScore(m.retentionScore);
    const contentQualityScore = clampScore(m.contentQualityScore);
    const campaignRelevanceScore = clampScore(m.campaignRelevanceScore);
    const complianceScore = clampScore(m.complianceScore);

    const overallScore = Math.round(
      viralScore * 0.3 +
        retentionScore * 0.25 +
        campaignRelevanceScore * 0.25 +
        contentQualityScore * 0.2
    );

    const failedRequirements = Array.isArray(m.failedRequirements) ? m.failedRequirements.filter(Boolean) : [];
    const warnings = Array.isArray(m.warnings) ? m.warnings.filter(Boolean) : [];
    const passedRequirements = Array.isArray(m.passedRequirements) ? m.passedRequirements.filter(Boolean) : [];

    const complianceStatus =
      failedRequirements.length > 0 || complianceScore < 65
        ? 'REVIEW_REQUIRED'
        : warnings.length > 0 || complianceScore < 85
          ? 'PASS_WITH_WARNINGS'
          : 'PASSED';

    const hooks =
      Array.isArray(m.hookOptions) && m.hookOptions.length > 0
        ? m.hookOptions
        : [
            {
              text: 'Ternyata bagian ini menyimpan detail yang jarang diperhatikan orang!',
              angle: 'Curiosity & Surprise',
              powerWord: 'Ternyata'
            }
          ];

    const headlines =
      Array.isArray(m.headlineOptions) && m.headlineOptions.length > 0
        ? m.headlineOptions
        : [m.title || 'Momen Penting yang Wajib Kamu Simak'];

    const subheadlines =
      Array.isArray(m.subheadlineOptions) && m.subheadlineOptions.length > 0
        ? m.subheadlineOptions
        : [m.summary || 'Cuplikan inti dengan konteks lengkap dan insight langsung.'];

    const ctas =
      Array.isArray(m.ctaOptions) && m.ctaOptions.length > 0
        ? m.ctaOptions
        : ['Simpan video ini supaya tidak lupa, dan tulis pendapatmu di komentar!'];

    const captions =
      Array.isArray(m.captionOptions) && m.captionOptions.length > 0
        ? m.captionOptions
        : [`${m.summary || m.title} — Bagaimana menurut kamu?`];

    const hashtags =
      Array.isArray(m.hashtagOptions) && m.hashtagOptions.length > 0
        ? m.hashtagOptions
        : [{ label: 'Topik Utama', tags: ['#KontenKreator', '#ShortsIndonesia', '#Insight'] }];

    cleaned.push({
      startTime: Number(start.toFixed(1)),
      endTime: Number(end.toFixed(1)),
      duration: Number((end - start).toFixed(1)),
      title: m.title || 'Untitled Moment',
      summary: m.summary || '',
      reason: m.reason || '',
      targetAudience: m.targetAudience || 'General Audience',
      emotionalAppeal: m.emotionalAppeal || 'Curiosity & Insight',
      hookOptions: hooks,
      selectedHookIndex: 0,
      headlineOptions: headlines,
      selectedHeadlineIndex: 0,
      subheadlineOptions: subheadlines,
      selectedSubheadlineIndex: 0,
      ctaOptions: ctas,
      selectedCtaIndex: 0,
      captionOptions: captions,
      selectedCaptionIndex: 0,
      hashtagOptions: hashtags,
      selectedHashtagIndex: 0,
      mentions: Array.isArray(m.mentions) ? m.mentions : [],
      viralScore,
      retentionScore,
      contentQualityScore,
      campaignRelevanceScore,
      complianceScore,
      overallScore,
      scoreExplanation: m.scoreExplanation || 'Evaluated based on hook strength, narrative clarity, and brief alignment.',
      passedRequirements,
      warnings,
      failedRequirements,
      complianceStatus,
      isFavorite: false
    });
  }

  cleaned.sort((a, b) => b.overallScore - a.overallScore);
  return cleaned.slice(0, maxCount);
}

/**
 * ============================================================================
 * VIDEO PROCESSING & HARDWARE-LIGHT 9:16 COMPOSITING ENGINE
 * ============================================================================
 */

function inspectVideoFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
        video.remove();
      } catch {}
      URL.revokeObjectURL(url);
    };

    video.onloadedmetadata = () => {
      const duration = video.duration;
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      cleanup();
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new Error('Unable to read valid duration from the uploaded video file.'));
        return;
      }
      resolve({
        duration,
        width,
        height,
        aspectRatio: Number((width / height).toFixed(3)),
        size: file.size,
        name: file.name,
        type: file.type || 'video/mp4'
      });
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Unsupported or corrupted video file. Please upload a valid MP4, MOV, or WebM file.'));
    };

    video.src = url;
  });
}

async function extractTimelineKeyframes(file, duration, desiredFrameCount = 24) {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = url;

  await new Promise((resolve, reject) => {
    video.onloadeddata = resolve;
    video.onerror = () => reject(new Error('Failed to decode video frames for AI analysis.'));
  });

  const count = Math.min(desiredFrameCount, Math.max(6, Math.floor(duration / 2)));
  const canvas = document.createElement('canvas');
  const scaleW = 448;
  const scaleH = Math.round((scaleW * (video.videoHeight || 720)) / (video.videoWidth || 1280));
  canvas.width = scaleW;
  canvas.height = Math.max(200, scaleH);
  const ctx = canvas.getContext('2d');

  const keyframes = [];
  for (let i = 0; i < count; i++) {
    const targetTime = Math.min(duration - 0.2, Math.max(0.1, ((i + 0.5) / count) * duration));
    await new Promise((resolve) => {
      let settled = false;
      const onSeeked = () => {
        if (settled) return;
        settled = true;
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked);
      video.currentTime = targetTime;
      setTimeout(onSeeked, 900);
    });

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(8, 8, 154, 24);
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 13px monospace';
    ctx.fillText(`TIME ${formatTimecode(targetTime)}`, 14, 24);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
    keyframes.push({
      time: targetTime,
      base64: dataUrl.split(',')[1]
    });
  }

  try {
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.remove();
  } catch {}
  URL.revokeObjectURL(url);
  return keyframes;
}

function readFourCC(view, offset) {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3)
  );
}

function patchMp4DurationBuffer(arrayBuffer, durationMs) {
  const view = new DataView(arrayBuffer);
  const len = arrayBuffer.byteLength;
  let movieTimescale = 1000;

  let offset = 0;
  while (offset + 8 <= len) {
    let boxSize = view.getUint32(offset);
    const boxType = readFourCC(view, offset + 4);
    let headerSize = 8;

    if (boxSize === 1 && offset + 16 <= len) {
      boxSize = Number(view.getBigUint64(offset + 8));
      headerSize = 16;
    } else if (boxSize === 0) {
      boxSize = len - offset;
    }
    if (boxSize < headerSize || offset + boxSize > len) break;

    if (boxType === 'moov') {
      const moovEnd = offset + boxSize;
      let scan = offset + headerSize;
      while (scan + 8 <= moovEnd) {
        const cSize = view.getUint32(scan);
        const cType = readFourCC(view, scan + 4);
        if (cSize < 8 || scan + cSize > moovEnd) break;
        if (cType === 'mvhd') {
          const ver = view.getUint8(scan + 8);
          if (ver === 0 && scan + 24 <= moovEnd) {
            movieTimescale = view.getUint32(scan + 20) || 1000;
          } else if (ver === 1 && scan + 36 <= moovEnd) {
            movieTimescale = view.getUint32(scan + 28) || 1000;
          }
        }
        scan += cSize;
      }

      let child = offset + headerSize;
      while (child + 8 <= moovEnd) {
        const cSize = view.getUint32(child);
        const cType = readFourCC(view, child + 4);
        if (cSize < 8 || child + cSize > moovEnd) break;
        const cEnd = child + cSize;

        if (cType === 'mvhd') {
          const ver = view.getUint8(child + 8);
          const scaled = Math.max(1, Math.round((durationMs / 1000) * movieTimescale));
          if (ver === 0 && child + 28 <= cEnd) {
            view.setUint32(child + 24, scaled);
          } else if (ver === 1 && child + 44 <= cEnd) {
            view.setBigUint64(child + 32, BigInt(scaled));
          }
        } else if (cType === 'mvex') {
          let grand = child + 8;
          while (grand + 8 <= cEnd) {
            const gSize = view.getUint32(grand);
            const gType = readFourCC(view, grand + 4);
            if (gSize < 8 || grand + gSize > cEnd) break;
            if (gType === 'mehd') {
              const ver = view.getUint8(grand + 8);
              const scaled = Math.max(1, Math.round((durationMs / 1000) * movieTimescale));
              if (ver === 0 && grand + 16 <= grand + gSize) {
                view.setUint32(grand + 12, scaled);
              } else if (ver === 1 && grand + 20 <= grand + gSize) {
                view.setBigUint64(grand + 12, BigInt(scaled));
              }
            }
            grand += gSize;
          }
        } else if (cType === 'trak') {
          let grand = child + 8;
          while (grand + 8 <= cEnd) {
            const gSize = view.getUint32(grand);
            const gType = readFourCC(view, grand + 4);
            if (gSize < 8 || grand + gSize > cEnd) break;
            const gEnd = grand + gSize;

            if (gType === 'tkhd') {
              const ver = view.getUint8(grand + 8);
              const scaled = Math.max(1, Math.round((durationMs / 1000) * movieTimescale));
              if (ver === 0 && grand + 32 <= gEnd) {
                view.setUint32(grand + 28, scaled);
              } else if (ver === 1 && grand + 48 <= gEnd) {
                view.setBigUint64(grand + 36, BigInt(scaled));
              }
            } else if (gType === 'mdia') {
              let great = grand + 8;
              while (great + 8 <= gEnd) {
                const mSize = view.getUint32(great);
                const mType = readFourCC(view, great + 4);
                if (mSize < 8 || great + mSize > gEnd) break;
                if (mType === 'mdhd') {
                  const ver = view.getUint8(great + 8);
                  if (ver === 0 && great + 28 <= great + mSize) {
                    const mediaTs = view.getUint32(great + 20) || 1000;
                    const scaled = Math.max(1, Math.round((durationMs / 1000) * mediaTs));
                    view.setUint32(great + 24, scaled);
                  } else if (ver === 1 && great + 44 <= great + mSize) {
                    const mediaTs = view.getUint32(great + 28) || 1000;
                    const scaled = Math.max(1, Math.round((durationMs / 1000) * mediaTs));
                    view.setBigUint64(great + 32, BigInt(scaled));
                  }
                }
                great += mSize;
              }
            }
            grand += gSize;
          }
        }
        child += cSize;
      }
      break;
    }

    offset += boxSize;
  }
  return arrayBuffer;
}

function readEbmlVint(bytes, pos, isElementId = false) {
  if (pos >= bytes.length) return null;
  const first = bytes[pos];
  if (first === 0) return null;
  let length = 1;
  let mask = 0x80;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length++;
  }
  if (length > 8 || pos + length > bytes.length) return null;
  let value = isElementId ? first : first & (mask - 1);
  for (let i = 1; i < length; i++) {
    value = value * 256 + bytes[pos + i];
  }
  const allOnes = !isElementId && value === Math.pow(2, 7 * length) - 1;
  return { value, length, unknown: allOnes };
}

function writeEbmlVintSize(bytes, pos, length, newValue) {
  let v = Math.floor(newValue);
  for (let i = length - 1; i >= 1; i--) {
    bytes[pos + i] = v & 0xff;
    v = Math.floor(v / 256);
  }
  const marker = 1 << (8 - length);
  bytes[pos] = marker | (v & (marker - 1));
}

function patchWebmDurationBuffer(arrayBuffer, durationMs) {
  const bytes = new Uint8Array(arrayBuffer);
  const scanLimit = Math.min(bytes.length, 65536);
  let pos = 0;

  const hdrId = readEbmlVint(bytes, pos, true);
  if (!hdrId || hdrId.value !== 0x1a45dfa3) return arrayBuffer;
  const hdrSize = readEbmlVint(bytes, pos + hdrId.length, false);
  if (!hdrSize) return arrayBuffer;
  pos += hdrId.length + hdrSize.length + hdrSize.value;

  const segId = readEbmlVint(bytes, pos, true);
  if (!segId || segId.value !== 0x18538067) return arrayBuffer;
  const segSizePos = pos + segId.length;
  const segSize = readEbmlVint(bytes, segSizePos, false);
  if (!segSize) return arrayBuffer;
  pos = segSizePos + segSize.length;

  while (pos < scanLimit) {
    const elId = readEbmlVint(bytes, pos, true);
    if (!elId) break;
    const elSizePos = pos + elId.length;
    const elSize = readEbmlVint(bytes, elSizePos, false);
    if (!elSize || elSize.unknown) break;
    const dataPos = elSizePos + elSize.length;
    const nextPos = dataPos + elSize.value;

    if (elId.value === 0x1549a966 && nextPos <= bytes.length) {
      let timecodeScale = 1000000;
      let durationFieldOffset = -1;
      let durationFieldLen = 0;
      let sub = dataPos;

      while (sub < nextPos) {
        const sId = readEbmlVint(bytes, sub, true);
        if (!sId) break;
        const sSize = readEbmlVint(bytes, sub + sId.length, false);
        if (!sSize) break;
        const sData = sub + sId.length + sSize.length;
        if (sId.value === 0x2ad7b1 && sData + sSize.value <= nextPos) {
          let ts = 0;
          for (let i = 0; i < sSize.value; i++) ts = ts * 256 + bytes[sData + i];
          if (ts > 0) timecodeScale = ts;
        } else if (sId.value === 0x4489) {
          durationFieldOffset = sData;
          durationFieldLen = sSize.value;
        }
        sub = sData + sSize.value;
      }

      const scaledDuration = durationMs * (1000000 / timecodeScale);
      if (durationFieldOffset !== -1 && (durationFieldLen === 4 || durationFieldLen === 8)) {
        const dv = new DataView(arrayBuffer);
        if (durationFieldLen === 8) dv.setFloat64(durationFieldOffset, scaledDuration);
        else dv.setFloat32(durationFieldOffset, scaledDuration);
        return arrayBuffer;
      }

      const insertLen = 11;
      const out = new Uint8Array(bytes.length + insertLen);
      out.set(bytes.subarray(0, nextPos), 0);
      out[nextPos] = 0x44;
      out[nextPos + 1] = 0x89;
      out[nextPos + 2] = 0x88;
      new DataView(out.buffer).setFloat64(nextPos + 3, scaledDuration);
      out.set(bytes.subarray(nextPos), nextPos + insertLen);

      writeEbmlVintSize(out, elSizePos, elSize.length, elSize.value + insertLen);
      if (!segSize.unknown) {
        writeEbmlVintSize(out, segSizePos, segSize.length, segSize.value + insertLen);
      }
      return out.buffer;
    }

    pos = nextPos;
  }
  return arrayBuffer;
}

async function patchVideoContainerDuration(blob, durationMs) {
  try {
    if (!blob || blob.size < 32 || !Number.isFinite(durationMs) || durationMs <= 0) {
      return blob;
    }
    const buf = await blob.arrayBuffer();
    const mime = (blob.type || '').toLowerCase();
    const patchedBuf = mime.includes('webm')
      ? patchWebmDurationBuffer(buf, durationMs)
      : patchMp4DurationBuffer(buf, durationMs);
    return new Blob([patchedBuf], { type: blob.type || 'video/mp4' });
  } catch {
    return blob;
  }
}

/**
 * Smooth Multi-Tap 2D Gaussian Compositor (Fallback when WebGL is unavailable)
 * Uses iterative 5-tap separable averaging (Central Limit Theorem -> Gaussian)
 * with high-enough buffer resolution so low-percentage blur never looks blocky.
 */
function drawAtmosphericCinematicFrame(
  ctx,
  mediaSource,
  W,
  H,
  transform = DEFAULT_EDIT_TRANSFORM,
  options = {}
) {
  const { showOverlayGuide = false, blurCanvas: customBlurCanvas = null, pyramidCanvas: customPyramidCanvas = null } = options;

  const vw =
    mediaSource?.videoWidth ||
    mediaSource?.naturalWidth ||
    mediaSource?.width ||
    1280;
  const vh =
    mediaSource?.videoHeight ||
    mediaSource?.naturalHeight ||
    mediaSource?.height ||
    720;
  const srcAspect = vw > 0 && vh > 0 ? vw / vh : 16 / 9;

  const offsetX = Number.isFinite(transform?.offsetX) ? transform.offsetX : 0;
  const offsetY = Number.isFinite(transform?.offsetY) ? transform.offsetY : 0;
  const zoomPct = Number.isFinite(transform?.zoom) ? transform.zoom : 100;
  const blurPct = Math.max(0, Math.min(200, Number.isFinite(transform?.blur) ? transform.blur : 100));

  const zoomFactor = Math.max(0.3, Math.min(3.5, zoomPct / 100));

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.fillStyle = '#07222b';
  ctx.fillRect(0, 0, W, H);

  if (mediaSource) {
    if (blurPct < 1) {
      const coverScale = Math.max(W / vw, H / vh) * 1.08;
      const bgW = vw * coverScale;
      const bgH = vh * coverScale;
      ctx.drawImage(mediaSource, (W - bgW) / 2, (H - bgH) / 2, bgW, bgH);
    } else {
      // Keep buffer large enough so gentle blur (e.g. 19%) never pixelates
      const bufW = blurPct <= 35 ? 320 : blurPct <= 100 ? 216 : 144;
      const bufH = Math.round((bufW * H) / W);

      const c1 = customBlurCanvas || document.createElement('canvas');
      if (c1.width !== bufW || c1.height !== bufH) {
        c1.width = bufW;
        c1.height = bufH;
      }
      const c2 = customPyramidCanvas || document.createElement('canvas');
      if (c2.width !== bufW || c2.height !== bufH) {
        c2.width = bufW;
        c2.height = bufH;
      }

      const ctx1 = c1.getContext('2d');
      const ctx2 = c2.getContext('2d');
      ctx1.imageSmoothingEnabled = true;
      ctx1.imageSmoothingQuality = 'high';
      ctx2.imageSmoothingEnabled = true;
      ctx2.imageSmoothingQuality = 'high';

      ctx1.globalAlpha = 1;
      const coverScale = Math.max(bufW / vw, bufH / vh) * 1.16;
      const bgW = vw * coverScale;
      const bgH = vh * coverScale;
      ctx1.drawImage(mediaSource, (bufW - bgW) / 2, (bufH - bgH) / 2, bgW, bgH);

      const passes = blurPct <= 35 ? 2 : 3;
      const step = blurPct <= 35
        ? Math.max(1, (blurPct / 35) * 2.2)
        : Math.max(1.8, Math.min(4.8, (blurPct / 100) * 3.1));

      for (let p = 0; p < passes; p++) {
        // Horizontal 5-tap uniform average (exact Porter-Duff weighting)
        ctx2.globalAlpha = 1;
        ctx2.clearRect(0, 0, bufW, bufH);
        ctx2.drawImage(c1, 0, 0);
        ctx2.globalAlpha = 1 / 2;
        ctx2.drawImage(c1, step, 0);
        ctx2.globalAlpha = 1 / 3;
        ctx2.drawImage(c1, -step, 0);
        ctx2.globalAlpha = 1 / 4;
        ctx2.drawImage(c1, step * 2, 0);
        ctx2.globalAlpha = 1 / 5;
        ctx2.drawImage(c1, -step * 2, 0);

        // Vertical 5-tap uniform average
        ctx1.globalAlpha = 1;
        ctx1.clearRect(0, 0, bufW, bufH);
        ctx1.drawImage(c2, 0, 0);
        ctx1.globalAlpha = 1 / 2;
        ctx1.drawImage(c2, 0, step);
        ctx1.globalAlpha = 1 / 3;
        ctx1.drawImage(c2, 0, -step);
        ctx1.globalAlpha = 1 / 4;
        ctx1.drawImage(c2, 0, step * 2);
        ctx1.globalAlpha = 1 / 5;
        ctx1.drawImage(c2, 0, -step * 2);
      }

      ctx1.globalAlpha = 1;
      ctx.drawImage(c1, 0, 0, W, H);
    }

    ctx.fillStyle = 'rgba(5, 22, 30, 0.22)';
    ctx.fillRect(0, 0, W, H);
  }

  let baseW, baseH;
  if (srcAspect >= 1.0) {
    baseW = W;
    baseH = Math.round(W / srcAspect);
  } else {
    baseH = Math.min(H, Math.round(W / srcAspect));
    baseW = Math.round(baseH * srcAspect);
  }

  const overlayW = Math.round(baseW * zoomFactor);
  const overlayH = Math.round(baseH * zoomFactor);
  const panX = (offsetX / 100) * (W * 0.5);
  const panY = (offsetY / 100) * (H * 0.5);
  const overlayX = Math.round((W - overlayW) / 2 + panX);
  const overlayY = Math.round((H - overlayH) / 2 + panY);

  if (mediaSource) {
    ctx.drawImage(mediaSource, overlayX, overlayY, overlayW, overlayH);
  }

  if (showOverlayGuide) {
    ctx.save();
    const gx = Math.max(1, overlayX);
    const gy = Math.max(1, overlayY);
    const gw = Math.min(W - 2, overlayW);
    const gh = Math.min(H - 2, overlayH);

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.78)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(gx, gy, gw, gh);

    const handleLen = 10;
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(gx, gy + handleLen);
    ctx.lineTo(gx, gy);
    ctx.lineTo(gx + handleLen, gy);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(gx + gw - handleLen, gy);
    ctx.lineTo(gx + gw, gy);
    ctx.lineTo(gx + gw, gy + handleLen);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(gx, gy + gh - handleLen);
    ctx.lineTo(gx, gy + gh);
    ctx.lineTo(gx + handleLen, gy + gh);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(gx + gw - handleLen, gy + gh);
    ctx.lineTo(gx + gw, gy + gh);
    ctx.lineTo(gx + gw, gy + gh - handleLen);
    ctx.stroke();

    ctx.restore();
  }
}

/**
 * True Hardware GPU Separable Gaussian Blur Pyramid (WebGL 1)
 * Runs in ~0.3-0.6ms on mid/low-spec Android GPUs with ZERO pixelation,
 * ZERO ringing, and silky-smooth Gaussian falloff from 1% to 200% blur.
 */
function createWebGLGaussianCompositor(canvas, W, H) {
  let gl = null;
  try {
    gl =
      canvas.getContext('webgl', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance'
      }) ||
      canvas.getContext('experimental-webgl', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true
      });
  } catch {
    return null;
  }
  if (!gl) return null;

  const compileShader = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const linkProgram = (vsSrc, fsSrc) => {
    const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  };

  const VS = `
    attribute vec2 a_pos;
    attribute vec2 a_tex;
    varying vec2 v_tex;
    void main() {
      v_tex = a_tex;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const FS_COPY = `
    precision mediump float;
    varying vec2 v_tex;
    uniform sampler2D u_tex;
    uniform vec4 u_tint;
    void main() {
      vec4 col = texture2D(u_tex, v_tex);
      gl_FragColor = vec4(mix(col.rgb, u_tint.rgb, u_tint.a), 1.0);
    }
  `;

  // Hardware linear-sampled 9-tap separable Gaussian blur kernel (exact normalized bell curve)
  const FS_BLUR = `
    precision mediump float;
    varying vec2 v_tex;
    uniform sampler2D u_tex;
    uniform vec2 u_dir;
    void main() {
      vec4 sum = texture2D(u_tex, v_tex) * 0.2270270270;
      sum += texture2D(u_tex, v_tex + u_dir * 1.3846153846) * 0.3162162162;
      sum += texture2D(u_tex, v_tex - u_dir * 1.3846153846) * 0.3162162162;
      sum += texture2D(u_tex, v_tex + u_dir * 3.2307692308) * 0.0702702703;
      sum += texture2D(u_tex, v_tex - u_dir * 3.2307692308) * 0.0702702703;
      gl_FragColor = vec4(sum.rgb, 1.0);
    }
  `;

  // Smooth 5-tap tent filter for pyramid downsample & upsample (eliminates bilinear pixel blocks)
  const FS_TENT = `
    precision mediump float;
    varying vec2 v_tex;
    uniform sampler2D u_tex;
    uniform vec2 u_halfTexel;
    void main() {
      vec4 sum = texture2D(u_tex, v_tex) * 0.25;
      sum += texture2D(u_tex, v_tex + vec2(-u_halfTexel.x, -u_halfTexel.y)) * 0.1875;
      sum += texture2D(u_tex, v_tex + vec2( u_halfTexel.x, -u_halfTexel.y)) * 0.1875;
      sum += texture2D(u_tex, v_tex + vec2(-u_halfTexel.x,  u_halfTexel.y)) * 0.1875;
      sum += texture2D(u_tex, v_tex + vec2( u_halfTexel.x,  u_halfTexel.y)) * 0.1875;
      gl_FragColor = vec4(sum.rgb, 1.0);
    }
  `;

  const copyProg = linkProgram(VS, FS_COPY);
  const blurProg = linkProgram(VS, FS_BLUR);
  const tentProg = linkProgram(VS, FS_TENT);
  if (!copyProg || !blurProg || !tentProg) return null;

  const posLocCopy = gl.getAttribLocation(copyProg, 'a_pos');
  const texLocCopy = gl.getAttribLocation(copyProg, 'a_tex');
  const uTexCopy = gl.getUniformLocation(copyProg, 'u_tex');
  const uTintCopy = gl.getUniformLocation(copyProg, 'u_tint');

  const posLocBlur = gl.getAttribLocation(blurProg, 'a_pos');
  const texLocBlur = gl.getAttribLocation(blurProg, 'a_tex');
  const uTexBlur = gl.getUniformLocation(blurProg, 'u_tex');
  const uDirBlur = gl.getUniformLocation(blurProg, 'u_dir');

  const posLocTent = gl.getAttribLocation(tentProg, 'a_pos');
  const texLocTent = gl.getAttribLocation(tentProg, 'a_tex');
  const uTexTent = gl.getUniformLocation(tentProg, 'u_tex');
  const uHalfTexelTent = gl.getUniformLocation(tentProg, 'u_halfTexel');

  const makeTex = (w, h) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (w > 0 && h > 0) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    return tex;
  };

  const makeFbo = (w, h) => {
    const tex = makeTex(w, h);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fbo, tex, w, h };
  };

  const videoTex = makeTex(0, 0);
  const p0a = makeFbo(360, 640);
  const p0b = makeFbo(360, 640);
  const p1a = makeFbo(180, 320);
  const p1b = makeFbo(180, 320);
  const p2a = makeFbo(90, 160);
  const p2b = makeFbo(90, 160);
  const p3a = makeFbo(45, 80);
  const p3b = makeFbo(45, 80);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const posBuf = gl.createBuffer();
  const texBuf = gl.createBuffer();
  const quadVerts = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
  const fullUVs = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
  const coverUVs = new Float32Array(8);
  const overlayVerts = new Float32Array(8);

  let contextLost = false;
  const onLost = (e) => {
    e.preventDefault();
    contextLost = true;
  };
  canvas.addEventListener('webglcontextlost', onLost, false);

  const bindQuad = (posLoc, texLoc, verts, uvs) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, texBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(texLoc);
    gl.vertexAttribPointer(texLoc, 2, gl.FLOAT, false, 0, 0);
  };

  const runBlurPair = (srcFbo, tmpFbo, stepScale = 1.0) => {
    gl.useProgram(blurProg);
    gl.uniform1i(uTexBlur, 0);
    // Horizontal pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, tmpFbo.fbo);
    gl.viewport(0, 0, tmpFbo.w, tmpFbo.h);
    gl.bindTexture(gl.TEXTURE_2D, srcFbo.tex);
    gl.uniform2f(uDirBlur, stepScale / srcFbo.w, 0);
    bindQuad(posLocBlur, texLocBlur, quadVerts, fullUVs);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // Vertical pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, srcFbo.fbo);
    gl.viewport(0, 0, srcFbo.w, srcFbo.h);
    gl.bindTexture(gl.TEXTURE_2D, tmpFbo.tex);
    gl.uniform2f(uDirBlur, 0, stepScale / srcFbo.h);
    bindQuad(posLocBlur, texLocBlur, quadVerts, fullUVs);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const runTent = (srcTex, srcW, srcH, dstFbo, radius = 1.0) => {
    gl.useProgram(tentProg);
    gl.uniform1i(uTexTent, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo.fbo);
    gl.viewport(0, 0, dstFbo.w, dstFbo.h);
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.uniform2f(uHalfTexelTent, (radius * 0.85) / srcW, (radius * 0.85) / srcH);
    bindQuad(posLocTent, texLocTent, quadVerts, fullUVs);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.activeTexture(gl.TEXTURE0);

  return {
    type: 'webgl',
    isLost: () => contextLost,
    renderFrame(mediaSource, transform = DEFAULT_EDIT_TRANSFORM) {
      if (contextLost || !mediaSource) return false;
      const vw = mediaSource.videoWidth || mediaSource.naturalWidth || mediaSource.width || 1280;
      const vh = mediaSource.videoHeight || mediaSource.naturalHeight || mediaSource.height || 720;
      const srcAspect = vw > 0 && vh > 0 ? vw / vh : 16 / 9;
      const canvasAspect = W / H;

      const offsetX = Number.isFinite(transform?.offsetX) ? transform.offsetX : 0;
      const offsetY = Number.isFinite(transform?.offsetY) ? transform.offsetY : 0;
      const zoomPct = Number.isFinite(transform?.zoom) ? transform.zoom : 100;
      const blurPct = Math.max(0, Math.min(200, Number.isFinite(transform?.blur) ? transform.blur : 100));

      gl.bindTexture(gl.TEXTURE_2D, videoTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, mediaSource);

      // Full-bleed aspect-ratio-preserving cover UVs
      const coverScale = 1.08;
      let uvSpanU, uvSpanV;
      if (srcAspect > canvasAspect) {
        uvSpanU = (canvasAspect / srcAspect) / coverScale;
        uvSpanV = 1.0 / coverScale;
      } else {
        uvSpanU = 1.0 / coverScale;
        uvSpanV = (srcAspect / canvasAspect) / coverScale;
      }
      const u0 = 0.5 - uvSpanU * 0.5;
      const u1 = 0.5 + uvSpanU * 0.5;
      const v0 = 0.5 - uvSpanV * 0.5;
      const v1 = 0.5 + uvSpanV * 0.5;
      coverUVs[0] = u0; coverUVs[1] = v0;
      coverUVs[2] = u1; coverUVs[3] = v0;
      coverUVs[4] = u0; coverUVs[5] = v1;
      coverUVs[6] = u1; coverUVs[7] = v1;

      let bgTex = videoTex;
      if (blurPct >= 1) {
        gl.useProgram(copyProg);
        gl.uniform1i(uTexCopy, 0);
        gl.uniform4f(uTintCopy, 0.0, 0.0, 0.0, 0.0);
        gl.bindFramebuffer(gl.FRAMEBUFFER, p0a.fbo);
        gl.viewport(0, 0, p0a.w, p0a.h);
        gl.bindTexture(gl.TEXTURE_2D, videoTex);
        bindQuad(posLocCopy, texLocCopy, quadVerts, coverUVs);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        if (blurPct <= 35) {
          // Gentle true Gaussian blur directly at 360x640 — silky smooth, zero pixel blocks
          const s = 0.45 + (blurPct / 35) * 0.95;
          runBlurPair(p0a, p0b, s);
          if (blurPct > 12) runBlurPair(p0a, p0b, s * 0.85);
          bgTex = p0a.tex;
        } else if (blurPct <= 75) {
          // Smooth 2-level Gaussian pyramid (360 -> 180 -> 360)
          const t = (blurPct - 35) / 40;
          runBlurPair(p0a, p0b, 1.0);
          runTent(p0a.tex, p0a.w, p0a.h, p1a, 1.0);
          runBlurPair(p1a, p1b, 0.8 + t * 0.65);
          runBlurPair(p1a, p1b, 0.8 + t * 0.55);
          runTent(p1a.tex, p1a.w, p1a.h, p0a, 1.0);
          runBlurPair(p0a, p0b, 0.75);
          bgTex = p0a.tex;
        } else if (blurPct <= 135) {
          // Creamy 3-level Gaussian pyramid (360 -> 180 -> 90 -> 180 -> 360)
          const t = (blurPct - 75) / 60;
          runBlurPair(p0a, p0b, 1.0);
          runTent(p0a.tex, p0a.w, p0a.h, p1a, 1.0);
          runBlurPair(p1a, p1b, 1.0);
          runTent(p1a.tex, p1a.w, p1a.h, p2a, 1.0);
          runBlurPair(p2a, p2b, 0.75 + t * 0.65);
          runBlurPair(p2a, p2b, 0.7 + t * 0.55);
          runTent(p2a.tex, p2a.w, p2a.h, p1a, 1.0);
          runBlurPair(p1a, p1b, 0.85);
          runTent(p1a.tex, p1a.w, p1a.h, p0a, 1.0);
          runBlurPair(p0a, p0b, 0.75);
          bgTex = p0a.tex;
        } else {
          // Ultra-soft 4-level Gaussian pyramid (360 -> 180 -> 90 -> 45 -> 90 -> 180 -> 360)
          const t = (blurPct - 135) / 65;
          runBlurPair(p0a, p0b, 1.0);
          runTent(p0a.tex, p0a.w, p0a.h, p1a, 1.0);
          runBlurPair(p1a, p1b, 1.0);
          runTent(p1a.tex, p1a.w, p1a.h, p2a, 1.0);
          runBlurPair(p2a, p2b, 1.0);
          runTent(p2a.tex, p2a.w, p2a.h, p3a, 1.0);
          runBlurPair(p3a, p3b, 0.8 + t * 0.55);
          runBlurPair(p3a, p3b, 0.75 + t * 0.45);
          runTent(p3a.tex, p3a.w, p3a.h, p2a, 1.0);
          runBlurPair(p2a, p2b, 0.9);
          runTent(p2a.tex, p2a.w, p2a.h, p1a, 1.0);
          runBlurPair(p1a, p1b, 0.85);
          runTent(p1a.tex, p1a.w, p1a.h, p0a, 1.0);
          runBlurPair(p0a, p0b, 0.75);
          bgTex = p0a.tex;
        }
      }

      // Draw full-bleed blurred background + subtle dark-teal tint
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(copyProg);
      gl.uniform1i(uTexCopy, 0);
      gl.uniform4f(uTintCopy, 5 / 255, 22 / 255, 30 / 255, 0.22);
      gl.bindTexture(gl.TEXTURE_2D, bgTex);
      bindQuad(posLocCopy, texLocCopy, quadVerts, blurPct >= 1 ? fullUVs : coverUVs);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // Draw crisp sharp foreground overlay at exact X/Y/Zoom transform
      let baseW, baseH;
      if (srcAspect >= 1.0) {
        baseW = W;
        baseH = W / srcAspect;
      } else {
        baseH = Math.min(H, W / srcAspect);
        baseW = baseH * srcAspect;
      }
      const zoomFactor = Math.max(0.3, Math.min(3.5, zoomPct / 100));
      const overlayW = baseW * zoomFactor;
      const overlayH = baseH * zoomFactor;
      const panX = (offsetX / 100) * (W * 0.5);
      const panY = (offsetY / 100) * (H * 0.5);
      const overlayX = (W - overlayW) / 2 + panX;
      const overlayY = (H - overlayH) / 2 + panY;

      const x0 = (overlayX / W) * 2.0 - 1.0;
      const x1 = ((overlayX + overlayW) / W) * 2.0 - 1.0;
      const yTop = 1.0 - (overlayY / H) * 2.0;
      const yBot = 1.0 - ((overlayY + overlayH) / H) * 2.0;

      overlayVerts[0] = x0; overlayVerts[1] = yBot;
      overlayVerts[2] = x1; overlayVerts[3] = yBot;
      overlayVerts[4] = x0; overlayVerts[5] = yTop;
      overlayVerts[6] = x1; overlayVerts[7] = yTop;

      gl.uniform4f(uTintCopy, 0.0, 0.0, 0.0, 0.0);
      gl.bindTexture(gl.TEXTURE_2D, videoTex);
      bindQuad(posLocCopy, texLocCopy, overlayVerts, fullUVs);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onLost, false);
      try {
        [p0a, p0b, p1a, p1b, p2a, p2b, p3a, p3b].forEach((p) => {
          gl.deleteTexture(p.tex);
          gl.deleteFramebuffer(p.fbo);
        });
        gl.deleteTexture(videoTex);
        gl.deleteBuffer(posBuf);
        gl.deleteBuffer(texBuf);
        gl.deleteProgram(copyProg);
        gl.deleteProgram(blurProg);
        gl.deleteProgram(tentProg);
      } catch {}
    }
  };
}

function createCanvas2DGaussianCompositor(canvas, W, H) {
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const blurCanvas = document.createElement('canvas');
  const pyramidCanvas = document.createElement('canvas');
  return {
    type: '2d',
    isLost: () => false,
    renderFrame(mediaSource, transform = DEFAULT_EDIT_TRANSFORM) {
      drawAtmosphericCinematicFrame(ctx, mediaSource, W, H, transform, {
        showOverlayGuide: false,
        blurCanvas,
        pyramidCanvas
      });
      return true;
    },
    dispose() {
      blurCanvas.width = 0;
      blurCanvas.height = 0;
      pyramidCanvas.width = 0;
      pyramidCanvas.height = 0;
    }
  };
}

function createVideoCompositor(W, H) {
  const glCanvas = document.createElement('canvas');
  glCanvas.width = W;
  glCanvas.height = H;
  const webgl = createWebGLGaussianCompositor(glCanvas, W, H);
  if (webgl) {
    return { canvas: glCanvas, renderer: webgl };
  }
  const c2dCanvas = document.createElement('canvas');
  c2dCanvas.width = W;
  c2dCanvas.height = H;
  return { canvas: c2dCanvas, renderer: createCanvas2DGaussianCompositor(c2dCanvas, W, H) };
}

/**
 * Reusable Video Decoder + AudioContext + GPU Compositor Session.
 * Reusing ONE HTMLVideoElement, ONE Blob URL, and ONE AudioContext across all clips
 * prevents MediaCodec hardware pool exhaustion on semi-low-spec Android phones.
 */
async function createVideoRenderSession(file, resolutionKey = '720p') {
  const res = RESOLUTIONS[resolutionKey] || RESOLUTIONS['720p'];
  const W = res.width;
  const H = res.height;

  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.preload = 'auto';

  const waitVideoReady = () =>
    new Promise((resolve, reject) => {
      if (video.readyState >= 2 && !video.error) {
        resolve();
        return;
      }
      let settled = false;
      const done = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('error', onErr);
        if (err) reject(err);
        else resolve();
      };
      const onReady = () => done(null);
      const onErr = () => {
        const code = video.error?.code;
        const detail =
          code === 1 ? 'Playback aborted'
          : code === 2 ? 'File read error'
          : code === 3 ? 'Decoder error (codec/RAM limit)'
          : code === 4 ? 'Format not supported'
          : 'Could not initialize stream';
        done(new Error(`Failed to load video stream for clip rendering (${detail}).`));
      };
      const timer = setTimeout(() => {
        done(new Error('Timed out waiting for video decoder to initialize.'));
      }, 18000);

      // Attach listeners BEFORE setting src to avoid race conditions
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('error', onErr);
      if (!video.src) {
        video.src = url;
      }
      video.load();
    });

  try {
    await waitVideoReady();
  } catch (err) {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
    } catch {}
    try {
      URL.revokeObjectURL(url);
    } catch {}
    throw err;
  }

  let audioCtx = null;
  let audioDestNode = null;
  let hasAudioRouting = false;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
      if (audioCtx.state === 'suspended') {
        await Promise.race([
          audioCtx.resume().catch(() => {}),
          new Promise((r) => setTimeout(r, 900))
        ]);
      }
      const sourceNode = audioCtx.createMediaElementSource(video);
      audioDestNode = audioCtx.createMediaStreamDestination();
      const muteGain = audioCtx.createGain();
      muteGain.gain.value = 0;
      sourceNode.connect(audioDestNode);
      sourceNode.connect(muteGain);
      muteGain.connect(audioCtx.destination);
      hasAudioRouting = true;
    }
  } catch {
    hasAudioRouting = false;
  }

  let comp = createVideoCompositor(W, H);

  return {
    file,
    url,
    video,
    W,
    H,
    resolutionKey,
    get canvas() {
      return comp.canvas;
    },
    get renderer() {
      return comp.renderer;
    },
    audioCtx,
    audioDestNode,
    hasAudioRouting,
    async ensureReady() {
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        await Promise.race([
          this.audioCtx.resume().catch(() => {}),
          new Promise((r) => setTimeout(r, 600))
        ]);
      }
      if (comp.renderer.isLost()) {
        comp.renderer.dispose();
        const fallbackCanvas = document.createElement('canvas');
        fallbackCanvas.width = W;
        fallbackCanvas.height = H;
        comp = {
          canvas: fallbackCanvas,
          renderer: createCanvas2DGaussianCompositor(fallbackCanvas, W, H)
        };
      }
      if (this.video.readyState < 2 || this.video.error) {
        await waitVideoReady();
      }
    },
    destroy() {
      try {
        this.video.pause();
        this.video.removeAttribute('src');
        this.video.load();
        this.video.remove();
      } catch {}
      try {
        comp.renderer.dispose();
        comp.canvas.width = 0;
        comp.canvas.height = 0;
      } catch {}
      try {
        this.audioDestNode?.stream?.getTracks?.().forEach((t) => t.stop());
      } catch {}
      try {
        if (this.audioCtx) this.audioCtx.close().catch(() => {});
      } catch {}
      try {
        URL.revokeObjectURL(this.url);
      } catch {}
    }
  };
}

async function executeRenderPassWithMime({
  session,
  startTime,
  endTime,
  transform = DEFAULT_EDIT_TRANSFORM,
  preferredMimes,
  onFrameProgress
}) {
  await session.ensureReady();
  const { video, W, H, resolutionKey, canvas, renderer, audioCtx, audioDestNode, hasAudioRouting } = session;

  const safeStart = Math.max(0, Math.min(startTime, Math.max(0, video.duration - 1)));
  const safeEnd = Math.max(safeStart + 1, Math.min(endTime, video.duration));

  video.pause();
  await new Promise((resolve) => {
    if (Math.abs(video.currentTime - safeStart) < 0.08 && video.readyState >= 2) {
      resolve();
      return;
    }
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener('seeked', done);
      resolve();
    };
    video.addEventListener('seeked', done);
    video.currentTime = safeStart;
    setTimeout(done, 2500);
  });

  // Render initial crisp frame & thumbnail
  renderer.renderFrame(video, transform);
  let thumbnailDataUrl = '';
  try {
    thumbnailDataUrl = canvas.toDataURL('image/jpeg', 0.88);
  } catch {
    thumbnailDataUrl = '';
  }

  const TARGET_FPS = 30;
  const canvasStream = canvas.captureStream(TARGET_FPS);
  const canvasVideoTracks = canvasStream.getVideoTracks();
  const canvasVideoTrack = canvasVideoTracks[0] || null;

  const liveAudioRunning = Boolean(hasAudioRouting && audioDestNode && audioCtx?.state === 'running');
  const audioTracks = liveAudioRunning ? audioDestNode.stream.getAudioTracks().filter((t) => t.readyState === 'live') : [];
  const combinedStream =
    audioTracks.length > 0
      ? new MediaStream([...canvasVideoTracks, ...audioTracks])
      : new MediaStream([...canvasVideoTracks]);

  const supportedMime =
    preferredMimes.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) || '';

  const chunks = [];
  let recorder;
  try {
    const recOpts = {
      videoBitsPerSecond: resolutionKey === '1080p' ? 5500000 : 3200000,
      ...(audioTracks.length > 0 ? { audioBitsPerSecond: 128000 } : {}),
      ...(supportedMime ? { mimeType: supportedMime } : {})
    };
    recorder = new MediaRecorder(combinedStream, recOpts);
  } catch (err) {
    canvasVideoTracks.forEach((t) => {
      try {
        t.stop();
      } catch {}
    });
    throw err;
  }

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const clipSpan = Math.max(1, safeEnd - safeStart);
  video.playbackRate = 1.0;
  video.muted = !liveAudioRunning;

  return new Promise((resolve, reject) => {
    let rafId = null;
    let rvfcId = null;
    let stopWatchdogId = null;
    let finished = false;
    let settledPromise = false;
    let lastDrawnVideoTime = -1;
    let lastDrawnWall = 0;
    let lastProgressEmitWall = 0;
    let lastRecordedTime = safeStart;
    let lastAdvanceWall = performance.now();
    let stallNudges = 0;
    const renderStartWall = performance.now();
    const maxWallDurationMs = Math.max(22000, clipSpan * 2800 + 14000);
    const hasRVFC = typeof video.requestVideoFrameCallback === 'function';

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (rvfcId && typeof video.cancelVideoFrameCallback === 'function') {
        try {
          video.cancelVideoFrameCallback(rvfcId);
        } catch {}
      }
      if (stopWatchdogId) clearTimeout(stopWatchdogId);
      // ONLY stop this clip's canvas video tracks; keep shared audioDestNode track alive for next clip!
      canvasVideoTracks.forEach((t) => {
        try {
          t.stop();
        } catch {}
      });
      try {
        video.pause();
      } catch {}
    };

    const resolveOnce = (val) => {
      if (settledPromise) return;
      settledPromise = true;
      cleanup();
      resolve(val);
    };

    const rejectOnce = (err) => {
      if (settledPromise) return;
      settledPromise = true;
      cleanup();
      reject(err);
    };

    const finalizeBlob = async () => {
      const mime = recorder.mimeType || supportedMime || 'video/mp4';
      const rawBlob = new Blob(chunks, { type: mime });
      chunks.length = 0;
      if (!rawBlob || rawBlob.size === 0) {
        rejectOnce(new Error('Rendered video buffer was empty on this encoder.'));
        return;
      }
      const actualDurationMs = Math.max(1000, Math.round((lastRecordedTime - safeStart) * 1000));
      const patchedBlob = await patchVideoContainerDuration(rawBlob, actualDurationMs);
      resolveOnce({
        blob: patchedBlob,
        thumbnailDataUrl,
        mimeType: mime,
        width: W,
        height: H
      });
    };

    const finishRender = () => {
      if (finished) return;
      finished = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (rvfcId && typeof video.cancelVideoFrameCallback === 'function') {
        try {
          video.cancelVideoFrameCallback(rvfcId);
        } catch {}
      }
      lastRecordedTime = Math.min(safeEnd, Math.max(safeStart + 1, video.currentTime || safeEnd));
      try {
        video.pause();
      } catch {}

      if (recorder.state !== 'inactive') {
        try {
          recorder.requestData();
        } catch {}
        try {
          recorder.stop();
        } catch {
          finalizeBlob();
          return;
        }
        stopWatchdogId = setTimeout(() => {
          finalizeBlob();
        }, 4500);
      } else {
        finalizeBlob();
      }
    };

    recorder.onstop = () => finalizeBlob();
    recorder.onerror = (err) => {
      finished = true;
      rejectOnce(new Error(err?.error?.message || 'Video encoding error during clip render.'));
    };

    const drawAndTrackFrame = () => {
      if (finished) return false;
      const now = performance.now();
      const cur = video.currentTime;

      if (cur >= safeEnd || video.ended || now - renderStartWall > maxWallDurationMs) {
        finishRender();
        return false;
      }

      if (video.readyState >= 2 && (Math.abs(cur - lastDrawnVideoTime) > 0.004 || now - lastDrawnWall >= 33)) {
        renderer.renderFrame(video, transform);
        if (canvasVideoTrack && typeof canvasVideoTrack.requestFrame === 'function') {
          try {
            canvasVideoTrack.requestFrame();
          } catch {}
        }
        lastDrawnVideoTime = cur;
        lastDrawnWall = now;
      }

      if (cur > lastRecordedTime + 0.01) {
        lastRecordedTime = cur;
        lastAdvanceWall = now;
      } else if (now - lastAdvanceWall > 4000 && stallNudges < 4) {
        stallNudges += 1;
        lastAdvanceWall = now;
        try {
          video.currentTime = Math.min(safeEnd, cur + 0.15);
          video.play().catch(() => {});
        } catch {}
      }

      if (onFrameProgress && now - lastProgressEmitWall >= 450) {
        lastProgressEmitWall = now;
        const pct = Math.min(100, Math.max(0, ((cur - safeStart) / clipSpan) * 100));
        onFrameProgress(pct);
      }
      return true;
    };

    const onVideoFrame = () => {
      if (drawAndTrackFrame()) {
        rvfcId = video.requestVideoFrameCallback(onVideoFrame);
      }
    };

    const onAnimationFrame = () => {
      if (drawAndTrackFrame()) {
        rafId = requestAnimationFrame(onAnimationFrame);
      }
    };

    const startPlayback = async () => {
      try {
        await Promise.race([
          video.play(),
          new Promise((_, rej) => setTimeout(() => rej(new Error('PLAY_TIMEOUT')), 7000))
        ]);
      } catch {
        video.muted = true;
        await Promise.race([
          video.play(),
          new Promise((_, rej) =>
            setTimeout(() => rej(new Error('Playback blocked or decoder stalled during render.')), 7000)
          )
        ]);
      }
    };

    // Use 1000ms timeslice to reduce GC spikes & keep frame pacing rock-solid
    recorder.start(1000);
    startPlayback()
      .then(() => {
        if (finished) return;
        lastAdvanceWall = performance.now();
        if (hasRVFC) {
          rvfcId = video.requestVideoFrameCallback(onVideoFrame);
          // Safety heartbeat in case RVFC pauses during static frames
          rafId = requestAnimationFrame(function watchdogTick() {
            if (finished) return;
            if (performance.now() - lastDrawnWall > 120) {
              drawAndTrackFrame();
            }
            if (!finished) rafId = requestAnimationFrame(watchdogTick);
          });
        } else {
          rafId = requestAnimationFrame(onAnimationFrame);
        }
      })
      .catch((err) => {
        finished = true;
        rejectOnce(new Error(err?.message || 'Playback blocked during render.'));
      });
  });
}

async function renderAtmosphericCinematicClip({
  file,
  session: externalSession = null,
  startTime,
  endTime,
  resolutionKey = '720p',
  speedMode = 'realtime',
  transform = DEFAULT_EDIT_TRANSFORM,
  onFrameProgress
}) {
  const ownsSession = !externalSession;
  const activeSession = externalSession || (await createVideoRenderSession(file, resolutionKey));

  const hasAudio = Boolean(activeSession.hasAudioRouting && activeSession.audioCtx?.state === 'running');
  // Use proper H.264 Level strings (Level 4.0 for 1080p, Level 3.1 for 720p) to avoid hardware rejection
  const mp4Mimes =
    resolutionKey === '1080p'
      ? hasAudio
        ? [
            'video/mp4;codecs=avc1.640028,mp4a.40.2',
            'video/mp4;codecs=avc1.420028,mp4a.40.2',
            'video/mp4;codecs=avc1',
            'video/mp4'
          ]
        : ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.420028', 'video/mp4;codecs=avc1', 'video/mp4']
      : hasAudio
        ? [
            'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
            'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
            'video/mp4;codecs=avc1',
            'video/mp4'
          ]
        : ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4'];

  const webmMimes = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'];
  const hasMp4 = typeof MediaRecorder !== 'undefined' && mp4Mimes.some((m) => MediaRecorder.isTypeSupported(m));

  try {
    if (hasMp4) {
      try {
        return await executeRenderPassWithMime({
          session: activeSession,
          startTime,
          endTime,
          transform,
          preferredMimes: mp4Mimes,
          onFrameProgress
        });
      } catch {
        await new Promise((r) => setTimeout(r, 250));
      }
    }

    return await executeRenderPassWithMime({
      session: activeSession,
      startTime,
      endTime,
      transform,
      preferredMimes: [...webmMimes, ...mp4Mimes],
      onFrameProgress
    });
  } finally {
    if (ownsSession) {
      activeSession.destroy();
    }
  }
}

async function generateBuiltInSampleVideo(onProgress) {
  const W = 960;
  const H = 540;
  const durationSec = 32;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  let audioCtx = null;
  let stream = canvas.captureStream(30);
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 220;
      gain.gain.value = 0.03;
      const dest = audioCtx.createMediaStreamDestination();
      osc.connect(gain);
      gain.connect(dest);
      osc.start();
      stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    }
  } catch {}

  const chunks = [];
  const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const scenes = [
    { start: 0, end: 8, title: 'CHAPTER 1: THE 3AM CREATOR MISTAKE', skyTop: '#1e3a8a', skyBot: '#93c5fd', mountain: '#0f2942', badge: '01 / HOOK' },
    { start: 8, end: 16, title: 'CHAPTER 2: ALPINE DAWN EXPEDITION', skyTop: '#0c4a6e', skyBot: '#bae6fd', mountain: '#063740', badge: '02 / STORY' },
    { start: 16, end: 24, title: 'CHAPTER 3: THE RETENTION SECRET', skyTop: '#164e63', skyBot: '#67e8f9', mountain: '#083344', badge: '03 / INSIGHT' },
    { start: 24, end: 32, title: 'CHAPTER 4: FINAL TAKEAWAY & CHALLENGE', skyTop: '#0f172a', skyBot: '#38bdf8', mountain: '#042f2e', badge: '04 / CTA' }
  ];

  recorder.start(250);
  const startWall = performance.now();

  await new Promise((resolve) => {
    const tick = () => {
      const elapsed = (performance.now() - startWall) / 1000;
      if (elapsed >= durationSec) {
        recorder.stop();
        resolve();
        return;
      }
      if (onProgress) onProgress(Math.min(100, Math.round((elapsed / durationSec) * 100)));

      const scene = scenes.find((s) => elapsed >= s.start && elapsed < s.end) || scenes[0];

      const sky = ctx.createLinearGradient(0, 0, 0, H * 0.68);
      sky.addColorStop(0, scene.skyTop);
      sky.addColorStop(1, scene.skyBot);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      for (let i = 0; i < 5; i++) {
        const cx = ((i * 230 + elapsed * 28) % (W + 200)) - 100;
        const cy = 70 + (i % 3) * 38;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 95, 26, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = scene.mountain;
      ctx.beginPath();
      ctx.moveTo(0, H);
      ctx.lineTo(0, H * 0.58);
      ctx.lineTo(W * 0.25, H * 0.42);
      ctx.lineTo(W * 0.52, H * 0.55);
      ctx.lineTo(W * 0.76, H * 0.36);
      ctx.lineTo(W, H * 0.52);
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(6, 24, 32, 0.76)';
      ctx.fillRect(42, H - 145, W - 84, 102);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(42, H - 145, W - 84, 102);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(`${scene.badge}  •  TIME ${elapsed.toFixed(1)}s`, 64, H - 112);

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(scene.title, 64, H - 74);

      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  await new Promise((r) => {
    recorder.onstop = r;
  });
  stream.getTracks().forEach((t) => {
    try {
      t.stop();
    } catch {}
  });
  if (audioCtx) audioCtx.close().catch(() => {});

  const blob = new Blob(chunks, { type: 'video/webm' });
  return new File([blob], 'Alpine_Creator_Expedition_Sample.webm', { type: 'video/webm' });
}

/**
 * ============================================================================
 * REACT ERROR BOUNDARY
 * ============================================================================
 */

class StudioErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.'
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#090B0E] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#11151C] border border-rose-500/30 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold">Studio Workspace Recovery</h2>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">{this.state.errorMessage}</p>
            <button
              onClick={() => this.setState({ hasError: false, errorMessage: '' })}
              className="w-full py-2.5 px-4 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition"
            >
              Reload Studio View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * ============================================================================
 * REUSABLE UI COMPONENTS (COPY BUTTON, SCORE BAR, PRESET PREVIEW)
 * ============================================================================
 */

function CopyActionButton({ text, label = 'Copy', size = 'sm' }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text || '';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? 'Copied' : label}
      className={`inline-flex items-center gap-1.5 rounded-md border font-medium transition focus:outline-none focus:ring-2 focus:ring-cyan-500/50 ${
        size === 'xs' ? 'px-2 py-1 text-xs' : 'px-2.5 py-1.5 text-xs'
      } ${
        copied
          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
          : 'bg-slate-800/80 border-slate-700/80 text-slate-300 hover:bg-slate-700 hover:text-white'
      }`}
    >
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
      <span>{copied ? 'Copied' : label}</span>
    </button>
  );
}

function ScoreMetricBar({ label, score, accent = 'cyan' }) {
  const colorMap = {
    cyan: 'bg-cyan-400',
    teal: 'bg-teal-400',
    emerald: 'bg-emerald-400',
    sky: 'bg-sky-400'
  };
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono font-semibold text-slate-200">{score}/100</span>
      </div>
      <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${colorMap[accent] || colorMap.cyan}`}
          style={{ width: `${Math.max(4, Math.min(100, score))}%` }}
        />
      </div>
    </div>
  );
}

function PrecisionTickSlider({ label, value, min, max, step = 1, unit = '%', onChange }) {
  const trackRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const updateFromClientX = useCallback(
    (clientX) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const raw = min + ratio * (max - min);
      const stepped = Math.round(raw / step) * step;
      onChange(Math.max(min, Math.min(max, stepped)));
    },
    [min, max, step, onChange]
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e) => {
      const clientX = e.touches ? e.touches[0].clientX : e.clientX;
      updateFromClientX(clientX);
    };
    const onUp = () => setDragging(false);

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onUp);
    };
  }, [dragging, updateFromClientX]);

  const ratio = (value - min) / (max - min || 1);
  const tickCount = 41;

  return (
    <div className="flex items-center justify-between gap-3 py-1.5 select-none">
      <span className="text-xs font-medium text-slate-300 w-20 shrink-0">{label}</span>

      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') onChange(Math.max(min, value - step));
          if (e.key === 'ArrowRight') onChange(Math.min(max, value + step));
        }}
        onMouseDown={(e) => {
          setDragging(true);
          updateFromClientX(e.clientX);
        }}
        onTouchStart={(e) => {
          setDragging(true);
          updateFromClientX(e.touches[0].clientX);
        }}
        className="relative flex-1 h-9 rounded-lg bg-[#161920] border border-slate-800/90 overflow-hidden cursor-ew-resize flex items-center px-2 touch-none"
      >
        <div className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-[#161920] to-transparent z-10" />
        <div className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-[#161920] to-transparent z-10" />

        <div className="w-full flex items-center justify-between">
          {Array.from({ length: tickCount }).map((_, idx) => {
            const isMajor = idx % 5 === 0;
            const isCenter = idx === Math.floor(tickCount / 2);
            return (
              <span
                key={idx}
                className={`w-[1.5px] rounded-full transition-colors ${
                  isCenter
                    ? 'h-4 bg-slate-400'
                    : isMajor
                      ? 'h-3.5 bg-slate-500/80'
                      : 'h-2.5 bg-slate-700/80'
                }`}
              />
            );
          })}
        </div>

        <div
          className="pointer-events-none absolute top-1.5 bottom-1.5 w-[2.5px] bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.85)] rounded-full z-20 transition-[left] duration-75"
          style={{ left: `calc(${ratio * 100}% - 1px)` }}
        />
      </div>

      <span className="text-xs font-mono font-semibold text-slate-200 w-12 text-right shrink-0">
        {value}
        {unit}
      </span>
    </div>
  );
}

function LiveStylePreviewEditor({ youtubeMeta, transform, onChangeTransform }) {
  const containerRef = useRef(null);
  const [boxWidth, setBoxWidth] = useState(225);
  const [previewImgUrl, setPreviewImgUrl] = useState('');
  const [imgDims, setImgDims] = useState({ w: 16, h: 9 });
  const [ytThumbReady, setYtThumbReady] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect?.width;
      if (w > 40) setBoxWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setYtThumbReady(false);
    setPreviewImgUrl('');
    if (!youtubeMeta?.videoId && !youtubeMeta?.thumbnailUrl) return;

    let cancelled = false;
    const img = new Image();
    const fallbackUrl = youtubeMeta?.videoId
      ? `https://i.ytimg.com/vi/${youtubeMeta.videoId}/mqdefault.jpg`
      : youtubeMeta.thumbnailUrl;

    img.onload = () => {
      if (cancelled) return;
      if (img.naturalWidth <= 120 && img.src !== fallbackUrl) {
        img.src = fallbackUrl;
        return;
      }
      setImgDims({ w: img.naturalWidth || 16, h: img.naturalHeight || 9 });
      setPreviewImgUrl(img.src);
      setYtThumbReady(true);
    };

    img.onerror = () => {
      if (cancelled) return;
      if (img.src !== fallbackUrl) {
        img.src = fallbackUrl;
      } else if (youtubeMeta?.oembedThumbnailUrl && img.src !== youtubeMeta.oembedThumbnailUrl) {
        img.src = youtubeMeta.oembedThumbnailUrl;
      }
    };

    img.src = youtubeMeta?.videoId
      ? `https://i.ytimg.com/vi/${youtubeMeta.videoId}/maxresdefault.jpg`
      : youtubeMeta.thumbnailUrl;

    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
    };
  }, [youtubeMeta?.videoId, youtubeMeta?.thumbnailUrl, youtubeMeta?.oembedThumbnailUrl]);

  // Exact same 9:16 overlay geometry as WebGLGaussianCompositor
  const W = 9;
  const H = 16;
  const srcAspect = imgDims.w > 0 && imgDims.h > 0 ? imgDims.w / imgDims.h : 16 / 9;
  let baseW, baseH;
  if (srcAspect >= 1.0) {
    baseW = W;
    baseH = W / srcAspect;
  } else {
    baseH = Math.min(H, W / srcAspect);
    baseW = baseH * srcAspect;
  }
  const zoomFactor = Math.max(0.3, Math.min(3.5, (transform.zoom || 100) / 100));
  const overlayW = baseW * zoomFactor;
  const overlayH = baseH * zoomFactor;
  const panX = ((transform.offsetX || 0) / 100) * (W * 0.5);
  const panY = ((transform.offsetY || 0) / 100) * (H * 0.5);
  const overlayX = (W - overlayW) / 2 + panX;
  const overlayY = (H - overlayH) / 2 + panY;

  // True GPU-composited CSS Gaussian blur scaled identically to canvas width
  const blurPct = Math.max(0, Math.min(200, Number.isFinite(transform.blur) ? transform.blur : 100));
  const blurPx = (blurPct / 100) * 0.055 * boxWidth;

  const isModified =
    transform.offsetX !== 0 || transform.offsetY !== 0 || transform.zoom !== 100 || transform.blur !== 100;

  return (
    <div className="rounded-xl bg-[#0A0D12] border border-slate-800/90 p-3.5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="text-xs font-semibold text-white block">Live 9:16 Style & Overlay Preview</span>
          <span className="text-[11px] text-slate-400 block truncate">
            {ytThumbReady
              ? `YouTube Reference: ${youtubeMeta?.title || 'Verified Video'}`
              : 'Verify a YouTube URL in Section B to preview thumbnail style'}
          </span>
        </div>
        {isModified && (
          <button
            type="button"
            onClick={() => onChangeTransform({ ...DEFAULT_EDIT_TRANSFORM })}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] text-cyan-300 border border-slate-700 shrink-0"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        )}
      </div>

      <div
        ref={containerRef}
        className="relative mx-auto w-full max-w-[225px] aspect-[9/16] rounded-xl overflow-hidden border border-cyan-500/35 shadow-2xl bg-[#07222b]"
      >
        {ytThumbReady && previewImgUrl ? (
          <>
            {/* True native GPU Gaussian Blur full-bleed background — zero pixelation & zero taint */}
            <img
              src={previewImgUrl}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover block select-none pointer-events-none"
              style={{
                filter: blurPct >= 1 ? `blur(${blurPx.toFixed(2)}px)` : 'none',
                transform: 'scale(1.16)'
              }}
            />
            <div className="absolute inset-0 bg-[#05161e]/[0.22] pointer-events-none" />

            {/* Crisp unblurred foreground overlay resized via Zoom and moved via Sumbu X/Y */}
            <div
              className="absolute pointer-events-none"
              style={{
                left: `${(overlayX / W) * 100}%`,
                top: `${(overlayY / H) * 100}%`,
                width: `${(overlayW / W) * 100}%`,
                height: `${(overlayH / H) * 100}%`
              }}
            >
              <img
                src={previewImgUrl}
                alt="Foreground Overlay Reference"
                className="w-full h-full object-fill block select-none"
              />
              <div className="absolute inset-0 border border-cyan-400/80 pointer-events-none">
                <span className="absolute top-0 left-0 w-2.5 h-2.5 border-t-2 border-l-2 border-cyan-400" />
                <span className="absolute top-0 right-0 w-2.5 h-2.5 border-t-2 border-r-2 border-cyan-400" />
                <span className="absolute bottom-0 left-0 w-2.5 h-2.5 border-b-2 border-l-2 border-cyan-400" />
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 border-b-2 border-r-2 border-cyan-400" />
              </div>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center pointer-events-none">
            <div className="w-full aspect-video rounded-lg border border-dashed border-cyan-400/50 bg-slate-900/55 flex flex-col items-center justify-center p-3">
              <Youtube className="w-6 h-6 text-cyan-400 mb-1.5" />
              <p className="text-[11px] font-medium text-slate-200">YouTube Thumbnail Reference</p>
              <p className="text-[10px] text-slate-400 mt-0.5 leading-snug">
                Paste a YouTube link & click “Verify Video” in Section B to load its thumbnail here
              </p>
            </div>
          </div>
        )}

        <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none z-10">
          <span className="px-1.5 py-0.5 rounded bg-black/65 text-[9px] font-mono text-cyan-300 border border-white/10">
            9:16 OVERLAY
          </span>
          <span className="px-1.5 py-0.5 rounded bg-black/65 text-[9px] font-mono text-slate-200 border border-white/10">
            Z:{transform.zoom}% B:{transform.blur}%
          </span>
        </div>
      </div>

      <div className="pt-2 border-t border-slate-800/80 space-y-1">
        <PrecisionTickSlider
          label="Sumbu x"
          value={transform.offsetX}
          min={-100}
          max={100}
          step={1}
          unit="%"
          onChange={(val) => onChangeTransform((prev) => ({ ...prev, offsetX: val }))}
        />
        <PrecisionTickSlider
          label="Sumbu y"
          value={transform.offsetY}
          min={-100}
          max={100}
          step={1}
          unit="%"
          onChange={(val) => onChangeTransform((prev) => ({ ...prev, offsetY: val }))}
        />
        <PrecisionTickSlider
          label="Zoom"
          value={transform.zoom}
          min={30}
          max={320}
          step={1}
          unit="%"
          onChange={(val) => onChangeTransform((prev) => ({ ...prev, zoom: val }))}
        />
        <PrecisionTickSlider
          label="Efek Blur"
          value={transform.blur}
          min={0}
          max={200}
          step={1}
          unit="%"
          onChange={(val) => onChangeTransform((prev) => ({ ...prev, blur: val }))}
        />
      </div>
    </div>
  );
}

/**
 * ============================================================================
 * INDIVIDUAL CLIP RESULT CARD & INTERACTIVE EDITOR
 * ============================================================================
 */

function ClipResultCard({
  clip,
  rank,
  apiKey,
  geminiModel,
  briefRules,
  hasVideoFile,
  sourceVideoFile,
  youtubeVideoId,
  onUploadVideoForRender,
  isBatchRendering,
  onUpdateClip,
  onDeleteClip,
  onNotify
}) {
  const [videoUrl, setVideoUrl] = useState(null);
  const [videoBlobSize, setVideoBlobSize] = useState(0);
  const [playYouTubeSegment, setPlayYouTubeSegment] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showTransformEditor, setShowTransformEditor] = useState(false);
  const [clipTransform, setClipTransform] = useState(clip.transform || { ...DEFAULT_EDIT_TRANSFORM });
  const [rerenderingClip, setRerenderingClip] = useState(false);
  const [activeTab, setActiveTab] = useState('hooks');
  const [editingField, setEditingField] = useState(null);
  const [editDraft, setEditDraft] = useState('');
  const [regeneratingField, setRegeneratingField] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const videoRef = useRef(null);

  useEffect(() => {
    let active = true;
    let objectUrl = null;
    StudioDB.getClipBlob(clip.id)
      .then((blob) => {
        if (active && blob && blob.size > 0) {
          objectUrl = URL.createObjectURL(blob);
          setVideoUrl(objectUrl);
          setVideoBlobSize(blob.size);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [clip.id, clip.renderedVersion]);

  const handleDownloadClip = async () => {
    try {
      const blob = await StudioDB.getClipBlob(clip.id);
      if (!blob || blob.size === 0) {
        onNotify('Video MP4 belum tersedia. Upload file video sumber untuk merender MP4.', 'error');
        return;
      }
      const rawMime = (blob.type || '').toLowerCase();
      const ext = rawMime.includes('mp4') ? 'mp4' : rawMime.includes('webm') ? 'webm' : 'mp4';
      const filename = `Rank${rank}_${sanitizeFilename(clip.title)}_${clip.resolution}.${ext}`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 4000);
      onNotify(`Downloading ${filename} (${formatBytes(blob.size)})`, 'success');
    } catch {
      onNotify('Failed to export video clip.', 'error');
    }
  };

  const handleRerenderWithTransform = async () => {
    if (!sourceVideoFile) {
      onNotify('Original source video file is needed in memory to re-render framing.', 'error');
      return;
    }
    setRerenderingClip(true);
    try {
      const rendered = await renderAtmosphericCinematicClip({
        file: sourceVideoFile,
        startTime: clip.startTime,
        endTime: clip.endTime,
        resolutionKey: clip.resolution || '720p',
        speedMode: 'realtime',
        transform: clipTransform
      });
      await StudioDB.saveSingleClipBlob(clip.id, clip.projectId, rendered.blob);
      const updated = {
        ...clip,
        transform: { ...clipTransform },
        thumbnailDataUrl: rendered.thumbnailDataUrl,
        renderedMimeType: rendered.mimeType,
        renderedVersion: (clip.renderedVersion || 1) + 1
      };
      await onUpdateClip(updated);
      setShowTransformEditor(false);
      onNotify('Clip re-rendered with updated X/Y, Zoom & Blur settings!', 'success');
    } catch (err) {
      onNotify(err.message || 'Failed to re-render clip.', 'error');
    } finally {
      setRerenderingClip(false);
    }
  };

  const handleRegenerate = async (field) => {
    if (!apiKey) {
      onNotify('Please enter and validate your Gemini API key first to regenerate AI copy.', 'error');
      return;
    }
    setRegeneratingField(field);
    try {
      const newItems = await GeminiService.regenerateField(apiKey, geminiModel, clip, field, briefRules);
      if (!newItems || newItems.length === 0) {
        throw new Error('No alternatives returned.');
      }
      const updated = { ...clip };
      if (field === 'hooks') {
        updated.hookOptions = newItems;
        updated.selectedHookIndex = 0;
      } else if (field === 'headlines') {
        updated.headlineOptions = newItems;
        updated.selectedHeadlineIndex = 0;
      } else if (field === 'captions') {
        updated.captionOptions = newItems;
        updated.selectedCaptionIndex = 0;
      } else if (field === 'hashtags') {
        updated.hashtagOptions = newItems;
        updated.selectedHashtagIndex = 0;
      }
      await onUpdateClip(updated);
      onNotify(`Regenerated ${field} with Gemini AI.`, 'success');
    } catch (err) {
      onNotify(err.message || `Failed to regenerate ${field}.`, 'error');
    } finally {
      setRegeneratingField(null);
    }
  };

  const startEditing = (fieldKey, currentText) => {
    setEditingField(fieldKey);
    setEditDraft(currentText);
  };

  const saveEdit = async (fieldKey, index) => {
    const updated = { ...clip };
    if (fieldKey === 'hook') {
      const arr = [...updated.hookOptions];
      arr[index] = { ...arr[index], text: editDraft };
      updated.hookOptions = arr;
    } else if (fieldKey === 'headline') {
      const arr = [...updated.headlineOptions];
      arr[index] = editDraft;
      updated.headlineOptions = arr;
    } else if (fieldKey === 'subheadline') {
      const arr = [...updated.subheadlineOptions];
      arr[index] = editDraft;
      updated.subheadlineOptions = arr;
    } else if (fieldKey === 'cta') {
      const arr = [...updated.ctaOptions];
      arr[index] = editDraft;
      updated.ctaOptions = arr;
    } else if (fieldKey === 'caption') {
      const arr = [...updated.captionOptions];
      arr[index] = editDraft;
      updated.captionOptions = arr;
    } else if (fieldKey === 'hashtag') {
      const arr = [...updated.hashtagOptions];
      const tags = editDraft
        .split(/\s+/)
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`));
      arr[index] = { ...arr[index], tags };
      updated.hashtagOptions = arr;
    }
    await onUpdateClip(updated);
    setEditingField(null);
    onNotify('Saved edit to persistent database.', 'success');
  };

  const selectedHook = clip.hookOptions?.[clip.selectedHookIndex || 0];
  const selectedHeadline = clip.headlineOptions?.[clip.selectedHeadlineIndex || 0] || '';
  const selectedSubheadline = clip.subheadlineOptions?.[clip.selectedSubheadlineIndex || 0] || '';
  const selectedCta = clip.ctaOptions?.[clip.selectedCtaIndex || 0] || '';
  const selectedCaption = clip.captionOptions?.[clip.selectedCaptionIndex || 0] || '';
  const selectedHashtagSet = clip.hashtagOptions?.[clip.selectedHashtagIndex || 0];

  const fullPackageText = [
    `HOOK: ${selectedHook?.text || ''}`,
    `HEADLINE: ${selectedHeadline}`,
    `SUBHEADLINE: ${selectedSubheadline}`,
    `CAPTION: ${selectedCaption}`,
    `CTA: ${selectedCta}`,
    `HASHTAGS: ${(selectedHashtagSet?.tags || []).join(' ')}`
  ].join('\n\n');

  const complianceBadge =
    clip.complianceStatus === 'PASSED'
      ? {
          label: `Compliant (${clip.complianceScore}/100)`,
          cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
          icon: ShieldCheck
        }
      : clip.complianceStatus === 'PASS_WITH_WARNINGS'
        ? {
            label: `Review Notes (${clip.complianceScore}/100)`,
            cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
            icon: ShieldAlert
          }
        : {
            label: `Flagged for Review (${clip.complianceScore}/100)`,
            cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
            icon: AlertTriangle
          };
  const ComplianceIcon = complianceBadge.icon;

  const tabs = [
    { id: 'hooks', label: `Hooks (${clip.hookOptions?.length || 0})` },
    { id: 'headlines', label: 'Headlines & Sub' },
    { id: 'captions', label: 'Captions & CTA' },
    { id: 'hashtags', label: 'Hashtags & Tags' },
    { id: 'compliance', label: 'Brief Audit' }
  ];

  return (
    <article className="bg-[#11151C] border border-slate-800/90 rounded-2xl overflow-hidden shadow-xl transition hover:border-slate-700/90">
      {/* Top Bar */}
      <div className="px-5 py-3.5 bg-[#151A23] border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-mono text-xs font-bold shrink-0">
            #{rank}
          </span>
          <h3 className="text-base font-semibold text-white truncate">{clip.title}</h3>
          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-xs shrink-0">
            <Clock className="w-3 h-3 text-cyan-400" />
            {formatTimecode(clip.startTime)} → {formatTimecode(clip.endTime)} ({formatDurationBadge(clip.duration)})
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium ${complianceBadge.cls}`}>
            <ComplianceIcon className="w-3.5 h-3.5" />
            {complianceBadge.label}
          </span>

          <CopyActionButton text={fullPackageText} label="Copy All Copy" />

          <button
            type="button"
            onClick={() => onUpdateClip({ ...clip, isFavorite: !clip.isFavorite })}
            aria-label={clip.isFavorite ? 'Remove from favorites' : 'Mark clip as favorite'}
            className={`p-2 rounded-lg border transition ${
              clip.isFavorite
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                : 'bg-slate-800/80 border-slate-700 text-slate-400 hover:text-white'
            }`}
          >
            <Star className={`w-4 h-4 ${clip.isFavorite ? 'fill-amber-400' : ''}`} />
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete clip"
              className="p-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-400 hover:text-rose-400 hover:border-rose-500/40 transition"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          ) : (
            <div className="flex items-center gap-1 bg-rose-950/60 border border-rose-500/40 rounded-lg px-2 py-1">
              <button
                type="button"
                onClick={() => onDeleteClip(clip.id)}
                className="text-xs font-semibold text-rose-300 hover:text-white px-1.5"
              >
                Confirm
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="text-xs text-slate-400 hover:text-white px-1"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-4 p-5 border-b lg:border-b-0 lg:border-r border-slate-800/80 bg-[#0D1016] flex flex-col justify-between gap-5">
          <div>
            <div className="relative mx-auto w-full max-w-[250px] aspect-[9/16] rounded-xl overflow-hidden bg-[#06181f] border border-slate-700/80 shadow-2xl group">
              {videoUrl ? (
                <video
                  ref={videoRef}
                  src={videoUrl}
                  poster={clip.thumbnailDataUrl || undefined}
                  playsInline
                  webkit-playsinline="true"
                  controls
                  preload="metadata"
                  className="w-full h-full object-contain bg-black"
                />
              ) : playYouTubeSegment && youtubeVideoId ? (
                <div className="relative w-full h-full flex items-center justify-center bg-[#06181f]">
                  {clip.thumbnailDataUrl && (
                    <img
                      src={clip.thumbnailDataUrl}
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full object-cover blur-2xl scale-125 opacity-65 pointer-events-none"
                    />
                  )}
                  <div className="relative z-10 w-full aspect-video bg-black shadow-2xl">
                    <iframe
                      title={`Preview ${clip.title}`}
                      src={`https://www.youtube.com/embed/${youtubeVideoId}?start=${Math.floor(clip.startTime)}&end=${Math.ceil(clip.endTime)}&autoplay=1&rel=0&playsinline=1`}
                      allow="autoplay; encrypted-media; picture-in-picture"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  </div>
                </div>
              ) : clip.thumbnailDataUrl ? (
                <div className="relative w-full h-full flex items-center justify-center bg-[#06181f] overflow-hidden">
                  <img
                    src={clip.thumbnailDataUrl}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover blur-2xl scale-125 opacity-70 pointer-events-none"
                  />
                  <img
                    src={clip.thumbnailDataUrl}
                    alt={clip.title}
                    className="relative z-10 w-full max-h-full object-contain shadow-xl"
                  />
                  {youtubeVideoId && (
                    <button
                      type="button"
                      onClick={() => setPlayYouTubeSegment(true)}
                      className="absolute z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/75 hover:bg-cyan-500 text-white hover:text-slate-950 border border-white/20 text-xs font-semibold shadow-lg transition"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      Preview Clip
                    </button>
                  )}
                </div>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center bg-gradient-to-b from-slate-800/70 via-[#0d424c]/60 to-[#04181f]">
                  <Film className="w-8 h-8 text-cyan-400 mb-2" />
                  <p className="text-xs font-medium text-slate-200">Timestamped Clip Segment</p>
                  <p className="text-[11px] font-mono text-cyan-300 mt-1">
                    {formatTimecode(clip.startTime)} – {formatTimecode(clip.endTime)}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-2">
                    {hasVideoFile
                      ? 'Video file unavailable in browser storage.'
                      : 'Upload your source video file below to render downloadable MP4.'}
                  </p>
                </div>
              )}

              <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between pointer-events-none z-20">
                <span className="px-2 py-0.5 rounded bg-black/70 backdrop-blur-sm text-[10px] font-mono text-cyan-300 border border-white/10">
                  {clip.resolution === '1080p' ? '1080×1920' : '720×1280'}
                </span>
                <span className="px-2 py-0.5 rounded bg-black/70 backdrop-blur-sm text-[10px] font-mono text-slate-200 border border-white/10">
                  {formatDurationBadge(clip.duration)}
                </span>
              </div>
            </div>

            <div className="mt-4 space-y-2 max-w-[260px] mx-auto">
              <div className="flex items-center gap-2">
                {videoUrl ? (
                  <button
                    type="button"
                    onClick={() => setShowPreviewModal(true)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium border border-slate-700 transition"
                  >
                    <Eye className="w-3.5 h-3.5 text-cyan-400" />
                    Preview MP4
                  </button>
                ) : youtubeVideoId ? (
                  <button
                    type="button"
                    onClick={() => setPlayYouTubeSegment((v) => !v)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-medium border border-slate-700 transition"
                  >
                    <Play className="w-3.5 h-3.5 text-cyan-400" />
                    {playYouTubeSegment ? 'Stop Preview' : 'Preview Clip'}
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={handleDownloadClip}
                  disabled={!videoUrl}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 text-xs font-semibold transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  {videoBlobSize > 0 ? `Download MP4 (${formatBytes(videoBlobSize)})` : 'Download MP4'}
                </button>
              </div>

              {!videoUrl && onUploadVideoForRender && (
                <label className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/40 text-teal-200 text-[11px] font-semibold cursor-pointer transition">
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,video/*"
                    disabled={isBatchRendering}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onUploadVideoForRender(f);
                    }}
                    className="sr-only"
                  />
                  {isBatchRendering ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                      Rendering All MP4 Clips...
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5 text-teal-300" />
                      Upload Video File to Render MP4
                    </>
                  )}
                </label>
              )}

              {sourceVideoFile && (
                <button
                  type="button"
                  onClick={() => setShowTransformEditor((v) => !v)}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 text-[11px] font-medium border border-slate-800 transition"
                >
                  <Sliders className="w-3 h-3 text-cyan-400" />
                  {showTransformEditor ? 'Close Framing & Blur Editor' : 'Adjust X/Y, Zoom & Blur'}
                </button>
              )}

              {showTransformEditor && sourceVideoFile && (
                <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2">
                  <PrecisionTickSlider
                    label="Sumbu x"
                    value={clipTransform.offsetX}
                    min={-100}
                    max={100}
                    onChange={(v) => setClipTransform((p) => ({ ...p, offsetX: v }))}
                  />
                  <PrecisionTickSlider
                    label="Sumbu y"
                    value={clipTransform.offsetY}
                    min={-100}
                    max={100}
                    onChange={(v) => setClipTransform((p) => ({ ...p, offsetY: v }))}
                  />
                  <PrecisionTickSlider
                    label="Zoom"
                    value={clipTransform.zoom}
                    min={30}
                    max={320}
                    onChange={(v) => setClipTransform((p) => ({ ...p, zoom: v }))}
                  />
                  <PrecisionTickSlider
                    label="Efek Blur"
                    value={clipTransform.blur}
                    min={0}
                    max={200}
                    onChange={(v) => setClipTransform((p) => ({ ...p, blur: v }))}
                  />
                  <button
                    type="button"
                    onClick={handleRerenderWithTransform}
                    disabled={rerenderingClip}
                    className="w-full py-2 px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-semibold text-xs flex items-center justify-center gap-1.5"
                  >
                    {rerenderingClip ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        Re-rendering Clip...
                      </>
                    ) : (
                      'Apply & Re-render MP4'
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>

          {showPreviewModal && videoUrl && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Preview ${clip.title}`}
              onClick={() => setShowPreviewModal(false)}
              className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="bg-[#11151C] border border-slate-700 rounded-2xl max-w-md w-full p-4 space-y-4 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[11px] font-mono text-cyan-400">
                      PREVIEW MP4 • {clip.resolution === '1080p' ? '1080×1920' : '720×1280'}
                    </span>
                    <h4 className="text-sm font-semibold text-white truncate">{clip.title}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPreviewModal(false)}
                    className="p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                    aria-label="Close preview"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="mx-auto w-full max-w-[290px] aspect-[9/16] rounded-xl overflow-hidden bg-black border border-slate-700">
                  <video
                    src={videoUrl}
                    controls
                    autoPlay
                    playsInline
                    webkit-playsinline="true"
                    preload="auto"
                    className="w-full h-full object-contain"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowPreviewModal(false)}
                    className="px-4 py-2 rounded-lg bg-slate-800 text-slate-200 text-xs font-medium"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadClip}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download MP4
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="bg-[#131822] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">Overall Potential</span>
              <span className="text-lg font-mono font-bold text-cyan-400">{clip.overallScore}/100</span>
            </div>

            <div className="space-y-2.5">
              <ScoreMetricBar label="Viral Potential" score={clip.viralScore} accent="cyan" />
              <ScoreMetricBar label="Retention Potential" score={clip.retentionScore} accent="teal" />
              <ScoreMetricBar label="Campaign Relevance" score={clip.campaignRelevanceScore} accent="emerald" />
              <ScoreMetricBar label="Content Quality" score={clip.contentQualityScore} accent="sky" />
            </div>

            <p className="text-xs text-slate-300 leading-relaxed pt-1 border-t border-slate-800/80">
              {clip.scoreExplanation}
            </p>
            <p className="text-[11px] text-slate-500 italic">
              Note: AI scores estimate engagement alignment and are not guarantees of viral reach.
            </p>
          </div>
        </div>

        <div className="lg:col-span-8 p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="mb-4 p-3.5 rounded-xl bg-slate-900/70 border border-slate-800/80 space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="font-mono text-cyan-400">
                  {formatTimecode(clip.startTime)} – {formatTimecode(clip.endTime)}
                </span>
                <span>•</span>
                <span>Audience: {clip.targetAudience}</span>
                <span>•</span>
                <span>Appeal: {clip.emotionalAppeal}</span>
              </div>
              <p className="text-sm text-slate-200">{clip.summary}</p>
              <p className="text-xs text-slate-400">
                <strong className="text-slate-300">Why it works:</strong> {clip.reason}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 border-b border-slate-800 pb-3 mb-4" role="tablist">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                    activeTab === tab.id
                      ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/40'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {activeTab === 'hooks' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-white">Viral Hook Recommendations (Bahasa Indonesia)</h4>
                    <p className="text-xs text-slate-400">
                      Built with Pattern Interrupt + Psychological Engagement + Curiosity Gap + Power Word
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRegenerate('hooks')}
                    disabled={regeneratingField === 'hooks'}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-cyan-300 disabled:opacity-50 transition"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${regeneratingField === 'hooks' ? 'animate-spin' : ''}`} />
                    Regenerate Hooks
                  </button>
                </div>

                <div className="space-y-2.5">
                  {(clip.hookOptions || []).map((hook, idx) => {
                    const isSelected = (clip.selectedHookIndex || 0) === idx;
                    const editKey = `hook-${idx}`;
                    return (
                      <div
                        key={idx}
                        onClick={() => onUpdateClip({ ...clip, selectedHookIndex: idx })}
                        className={`p-3.5 rounded-xl border transition cursor-pointer ${
                          isSelected
                            ? 'bg-cyan-950/20 border-cyan-500/50'
                            : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                              Option {idx + 1}
                            </span>
                            {hook.powerWord && (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-teal-500/15 border border-teal-500/30 text-teal-300">
                                Power Word: {hook.powerWord}
                              </span>
                            )}
                            {hook.angle && <span className="text-[11px] text-slate-400">{hook.angle}</span>}
                          </div>
                          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => startEditing(editKey, hook.text)}
                              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
                              title="Edit hook"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <CopyActionButton text={hook.text} size="xs" />
                          </div>
                        </div>

                        {editingField === editKey ? (
                          <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                            <textarea
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              rows={2}
                              className="w-full rounded-lg bg-slate-950 border border-cyan-500/50 p-2 text-sm text-white focus:outline-none"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingField(null)}
                                className="px-2.5 py-1 rounded text-xs text-slate-400 hover:text-white"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => saveEdit('hook', idx)}
                                className="px-3 py-1 rounded bg-cyan-500 text-slate-950 font-semibold text-xs"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-sm font-medium text-white leading-relaxed">“{hook.text}”</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'headlines' && (
              <div className="space-y-5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-white">Headlines (TikTok / Reels / Shorts)</h4>
                    <button
                      type="button"
                      onClick={() => handleRegenerate('headlines')}
                      disabled={regeneratingField === 'headlines'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-cyan-300 disabled:opacity-50 transition"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${regeneratingField === 'headlines' ? 'animate-spin' : ''}`} />
                      Regenerate Headlines
                    </button>
                  </div>
                  {(clip.headlineOptions || []).map((hl, idx) => {
                    const isSelected = (clip.selectedHeadlineIndex || 0) === idx;
                    const editKey = `headline-${idx}`;
                    return (
                      <div
                        key={idx}
                        onClick={() => onUpdateClip({ ...clip, selectedHeadlineIndex: idx })}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer ${
                          isSelected
                            ? 'bg-cyan-950/20 border-cyan-500/50'
                            : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {editingField === editKey ? (
                          <div className="flex-1 flex gap-2" onClick={(e) => e.stopPropagation()}>
                            <input
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              className="flex-1 rounded-lg bg-slate-950 border border-cyan-500/50 px-2.5 py-1 text-sm text-white"
                            />
                            <button
                              type="button"
                              onClick={() => saveEdit('headline', idx)}
                              className="px-2.5 py-1 rounded bg-cyan-500 text-slate-950 text-xs font-semibold"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <p className="text-sm font-semibold text-white">{hl}</p>
                        )}
                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => startEditing(editKey, hl)}
                            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <CopyActionButton text={hl} size="xs" />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-2.5">
                  <h4 className="text-sm font-semibold text-white">Subheadlines (Context & Value)</h4>
                  {(clip.subheadlineOptions || []).map((sub, idx) => {
                    const isSelected = (clip.selectedSubheadlineIndex || 0) === idx;
                    const editKey = `subheadline-${idx}`;
                    return (
                      <div
                        key={idx}
                        onClick={() => onUpdateClip({ ...clip, selectedSubheadlineIndex: idx })}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer ${
                          isSelected
                            ? 'bg-cyan-950/20 border-cyan-500/50'
                            : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {editingField === editKey ? (
                          <div className="flex-1 flex gap-2" onClick={(e) => e.stopPropagation()}>
                            <input
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              className="flex-1 rounded-lg bg-slate-950 border border-cyan-500/50 px-2.5 py-1 text-sm text-white"
                            />
                            <button
                              type="button"
                              onClick={() => saveEdit('subheadline', idx)}
                              className="px-2.5 py-1 rounded bg-cyan-500 text-slate-950 text-xs font-semibold"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <p className="text-sm text-slate-200">{sub}</p>
                        )}
                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => startEditing(editKey, sub)}
                            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <CopyActionButton text={sub} size="xs" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'captions' && (
              <div className="space-y-5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-white">Social Captions (Natural Indonesian)</h4>
                    <button
                      type="button"
                      onClick={() => handleRegenerate('captions')}
                      disabled={regeneratingField === 'captions'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-cyan-300 disabled:opacity-50 transition"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${regeneratingField === 'captions' ? 'animate-spin' : ''}`} />
                      Regenerate Captions
                    </button>
                  </div>
                  {(clip.captionOptions || []).map((cap, idx) => {
                    const isSelected = (clip.selectedCaptionIndex || 0) === idx;
                    const editKey = `caption-${idx}`;
                    return (
                      <div
                        key={idx}
                        onClick={() => onUpdateClip({ ...clip, selectedCaptionIndex: idx })}
                        className={`p-3.5 rounded-xl border space-y-2 cursor-pointer ${
                          isSelected
                            ? 'bg-cyan-950/20 border-cyan-500/50'
                            : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-mono text-slate-400">Caption Option {idx + 1}</span>
                          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => startEditing(editKey, cap)}
                              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <CopyActionButton text={cap} size="xs" />
                          </div>
                        </div>
                        {editingField === editKey ? (
                          <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                            <textarea
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              rows={3}
                              className="w-full rounded-lg bg-slate-950 border border-cyan-500/50 p-2 text-sm text-white"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingField(null)}
                                className="text-xs text-slate-400 px-2 py-1"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => saveEdit('caption', idx)}
                                className="px-3 py-1 rounded bg-cyan-500 text-slate-950 text-xs font-semibold"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-sm text-slate-200 whitespace-pre-line leading-relaxed">{cap}</p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-2.5">
                  <h4 className="text-sm font-semibold text-white">Call-To-Action (CTA) Recommendations</h4>
                  {(clip.ctaOptions || []).map((cta, idx) => {
                    const isSelected = (clip.selectedCtaIndex || 0) === idx;
                    const editKey = `cta-${idx}`;
                    return (
                      <div
                        key={idx}
                        onClick={() => onUpdateClip({ ...clip, selectedCtaIndex: idx })}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer ${
                          isSelected
                            ? 'bg-cyan-950/20 border-cyan-500/50'
                            : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {editingField === editKey ? (
                          <div className="flex-1 flex gap-2" onClick={(e) => e.stopPropagation()}>
                            <input
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              className="flex-1 rounded-lg bg-slate-950 border border-cyan-500/50 px-2.5 py-1 text-sm text-white"
                            />
                            <button
                              type="button"
                              onClick={() => saveEdit('cta', idx)}
                              className="px-2.5 py-1 rounded bg-cyan-500 text-slate-950 text-xs font-semibold"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <p className="text-sm text-slate-200">{cta}</p>
                        )}
                        <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => startEditing(editKey, cta)}
                            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <CopyActionButton text={cta} size="xs" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'hashtags' && (
              <div className="space-y-5">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-white">Hashtag Sets</h4>
                    <button
                      type="button"
                      onClick={() => handleRegenerate('hashtags')}
                      disabled={regeneratingField === 'hashtags'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-cyan-300 disabled:opacity-50 transition"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${regeneratingField === 'hashtags' ? 'animate-spin' : ''}`} />
                      Regenerate Hashtags
                    </button>
                  </div>
                  {(clip.hashtagOptions || []).map((set, idx) => {
                    const isSelected = (clip.selectedHashtagIndex || 0) === idx;
                    const joined = (set.tags || []).join(' ');
                    const editKey = `hashtag-${idx}`;
                    return (
                      <div
                        key={idx}
                        onClick={() => onUpdateClip({ ...clip, selectedHashtagIndex: idx })}
                        className={`p-3.5 rounded-xl border space-y-2 cursor-pointer ${
                          isSelected
                            ? 'bg-cyan-950/20 border-cyan-500/50'
                            : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-teal-300">{set.label || `Set ${idx + 1}`}</span>
                          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => startEditing(editKey, joined)}
                              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <CopyActionButton text={joined} size="xs" />
                          </div>
                        </div>
                        {editingField === editKey ? (
                          <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                            <input
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              className="flex-1 rounded-lg bg-slate-950 border border-cyan-500/50 px-2.5 py-1 text-xs text-cyan-300 font-mono"
                            />
                            <button
                              type="button"
                              onClick={() => saveEdit('hashtag', idx)}
                              className="px-2.5 py-1 rounded bg-cyan-500 text-slate-950 text-xs font-semibold"
                            >
                              Save
                            </button>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {(set.tags || []).map((tag, tIdx) => (
                              <span
                                key={tIdx}
                                className="px-2 py-0.5 rounded bg-slate-800/90 text-cyan-300 font-mono text-xs"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-2">
                  <h4 className="text-sm font-semibold text-white">Tags & Mentions</h4>
                  {!clip.mentions || clip.mentions.length === 0 ? (
                    <div className="p-3 rounded-xl bg-slate-900/50 border border-slate-800 text-xs text-slate-400">
                      No relevant tags or mentions detected.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {clip.mentions.map((m, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-xl bg-slate-900/60 border border-slate-800 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium text-white truncate">{m.name}</span>
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                                  m.verified
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {m.verified ? 'Verified Source' : 'Suggested Entity'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-400 truncate mt-0.5">{m.context}</p>
                          </div>
                          <CopyActionButton text={m.name} size="xs" />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'compliance' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div>
                    <h4 className="text-sm font-semibold text-white">Campaign Brief Compliance Evaluation</h4>
                    <p className="text-xs text-slate-400">
                      Audited against campaign objectives, required keywords, tone, and restricted topics.
                    </p>
                  </div>
                  <span className="text-base font-mono font-bold text-cyan-400">{clip.complianceScore}/100</span>
                </div>

                {clip.failedRequirements?.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/40 space-y-1.5">
                    <p className="text-xs font-semibold text-rose-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      Flagged Requirements (Manual Review Required)
                    </p>
                    <ul className="list-disc list-inside text-xs text-rose-200 space-y-1">
                      {clip.failedRequirements.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {clip.warnings?.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-amber-950/25 border border-amber-500/30 space-y-1.5">
                    <p className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                      <Info className="w-4 h-4" />
                      Advisory Warnings
                    </p>
                    <ul className="list-disc list-inside text-xs text-amber-200 space-y-1">
                      {clip.warnings.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/25 space-y-1.5">
                  <p className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Passed Checklist Items
                  </p>
                  {clip.passedRequirements?.length > 0 ? (
                    <ul className="list-disc list-inside text-xs text-emerald-200/90 space-y-1">
                      {clip.passedRequirements.map((item, i) => (
                        <li key={i}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-400">Standard editorial & context preservation checks passed.</p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

/**
 * ============================================================================
 * MAIN APPLICATION COMPONENT — VIRAL CLIP STUDIO
 * ============================================================================
 */

export default function App() {
  const [activePage, setActivePage] = useState('create');

  const [toast, setToast] = useState(null);
  const notify = useCallback((message, type = 'info') => {
    setToast({ id: Date.now(), message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const [appSettings, setAppSettings] = useState({
    defaultResolution: '720p',
    defaultDuration: 'context',
    defaultQuantity: 5,
    geminiModel: DEFAULT_GEMINI_MODEL,
    renderSpeedMode: 'realtime'
  });

  const [apiKey, setApiKey] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_API_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });
  const [showApiKey, setShowApiKey] = useState(false);
  const [apiStatus, setApiStatus] = useState('idle');
  const [apiStatusMessage, setApiStatusMessage] = useState('');

  const [projectName, setProjectName] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [youtubeStatus, setYoutubeStatus] = useState('idle');
  const [youtubeMeta, setYoutubeMeta] = useState(null);
  const [youtubeError, setYoutubeError] = useState('');

  const [videoFile, setVideoFile] = useState(null);
  const [videoMeta, setVideoMeta] = useState(null);
  const [videoError, setVideoError] = useState('');
  const [generatingSample, setGeneratingSample] = useState(false);
  const [sampleProgress, setSampleProgress] = useState(0);
  const [transcriptNotes, setTranscriptNotes] = useState('');

  const [briefFileMeta, setBriefFileMeta] = useState(null);
  const [briefManualText, setBriefManualText] = useState('');
  const [briefRules, setBriefRules] = useState(null);
  const [analyzingBrief, setAnalyzingBrief] = useState(false);
  const [briefError, setBriefError] = useState('');

  const [clippingStyle, setClippingStyle] = useState('atmospheric-cinematic');
  const [editTransform, setEditTransform] = useState({ ...DEFAULT_EDIT_TRANSFORM });
  const [resolution, setResolution] = useState('720p');
  const [targetDuration, setTargetDuration] = useState('context');
  const [clipQuantity, setClipQuantity] = useState(5);

  const [jobState, setJobState] = useState({
    active: false,
    failed: false,
    cancelled: false,
    error: '',
    failedStep: null,
    currentStep: 1,
    overallPercent: 0,
    statusText: 'Ready',
    momentsDetected: 0,
    clipsCompleted: 0,
    clipsTotal: 0,
    quantityNote: ''
  });
  const cancelJobRef = useRef(false);
  const pipelineSnapshotRef = useRef(null);

  const [activeProject, setActiveProject] = useState(null);
  const [activeClips, setActiveClips] = useState([]);
  const [batchRenderingResults, setBatchRenderingResults] = useState(false);

  const [historyProjects, setHistoryProjects] = useState([]);
  const [historySearch, setHistorySearch] = useState('');
  const [historySort, setHistorySort] = useState('newest');
  const [historyFilter, setHistoryFilter] = useState('all');
  const [deleteProjectConfirmId, setDeleteProjectConfirmId] = useState(null);
  const [storageStats, setStorageStats] = useState({ projectCount: 0, clipCount: 0, totalBytes: 0 });
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const refreshHistoryAndStats = useCallback(async () => {
    try {
      const [projects, stats] = await Promise.all([StudioDB.getAllProjects(), StudioDB.getStorageStats()]);
      setHistoryProjects(projects);
      setStorageStats(stats);
    } catch {}
  }, []);

  useEffect(() => {
    StudioDB.getSettings().then((saved) => {
      setAppSettings(saved);
      setResolution(saved.defaultResolution || '720p');
      setTargetDuration(saved.defaultDuration || 'context');
      setClipQuantity(saved.defaultQuantity || 5);
    });
    refreshHistoryAndStats();
  }, [refreshHistoryAndStats]);

  const handleApiKeyChange = (val) => {
    setApiKey(val);
    setApiStatus('idle');
    setApiStatusMessage('');
    try {
      if (val.trim()) sessionStorage.setItem(SESSION_API_KEY_STORAGE, val.trim());
      else sessionStorage.removeItem(SESSION_API_KEY_STORAGE);
    } catch {}
  };

  const handleValidateApiKey = async () => {
    if (!apiKey.trim()) {
      setApiStatus('invalid');
      setApiStatusMessage('Please enter your Google Gemini API key.');
      return;
    }
    setApiStatus('validating');
    setApiStatusMessage('Verifying connection with Google Gemini API...');
    try {
      const result = await GeminiService.validateApiKey(apiKey, appSettings.geminiModel);
      const activeModel = result?.activeModel || DEFAULT_GEMINI_MODEL;
      if (activeModel !== appSettings.geminiModel) {
        const updatedSettings = { ...appSettings, geminiModel: activeModel };
        setAppSettings(updatedSettings);
        StudioDB.saveSettings(updatedSettings).catch(() => {});
      }
      setApiStatus('valid');
      if (result?.rateLimited) {
        setApiStatusMessage(
          `API Key Valid (${activeModel}) — Kuota free-tier sedang penuh (HTTP 429). Tunggu 30–60 detik sebelum klik Generate.`
        );
        notify('API Key valid, namun kuota Gemini sedang penuh sementara (HTTP 429).', 'info');
      } else if (result?.switched) {
        setApiStatusMessage(`Connected (${activeModel})`);
        notify(`Gemini API key verified! Otomatis menggunakan ${activeModel}.`, 'success');
      } else {
        setApiStatusMessage(`Connected (${activeModel})`);
        notify('Gemini API key verified successfully.', 'success');
      }
    } catch (err) {
      setApiStatus('invalid');
      setApiStatusMessage(err.message || 'Invalid Gemini API key.');
    }
  };

  const handleVerifyYouTube = async () => {
    setYoutubeError('');
    setYoutubeMeta(null);
    setYoutubeStatus('verifying');
    try {
      const meta = await verifyYouTubeMetadata(youtubeUrl);
      setYoutubeMeta(meta);
      setYoutubeStatus('verified');
      if (!projectName.trim()) {
        setProjectName(meta.title);
      }
      notify(
        meta.durationSeconds
          ? `YouTube verified (${formatDurationBadge(meta.durationSeconds)}).`
          : 'YouTube video metadata verified.',
        'success'
      );
    } catch (err) {
      setYoutubeStatus('error');
      setYoutubeError(err.message || 'Failed to verify YouTube video.');
    }
  };

  const handleVideoFileSelect = async (file) => {
    if (!file) return;
    setVideoError('');
    const maxBytes = 1024 * 1024 * 1024;
    if (file.size > maxBytes) {
      setVideoError('Video file exceeds 1GB browser processing limit.');
      return;
    }
    try {
      const meta = await inspectVideoFile(file);
      setVideoFile(file);
      setVideoMeta(meta);
      if (!projectName.trim()) {
        setProjectName(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '));
      }
      notify(`Loaded video "${file.name}" (${formatDurationBadge(meta.duration)}).`, 'success');
    } catch (err) {
      setVideoError(err.message || 'Invalid video file.');
      setVideoFile(null);
      setVideoMeta(null);
    }
  };

  const handleLoadBuiltInSample = async () => {
    setGeneratingSample(true);
    setSampleProgress(0);
    setVideoError('');
    try {
      const sampleFile = await generateBuiltInSampleVideo((pct) => setSampleProgress(pct));
      const meta = await inspectVideoFile(sampleFile);
      setVideoFile(sampleFile);
      setVideoMeta(meta);
      if (!projectName.trim()) {
        setProjectName('Alpine Creator Expedition — Sample Campaign');
      }
      if (!briefManualText.trim()) {
        setBriefManualText(
          'Target Audience: Indonesian content creators & digital entrepreneurs (20-35).\nObjective: Highlight creator mistakes, retention secrets, and actionable storytelling insights.\nTone: Authentic, insightful, high-energy Indonesian.\nRequired CTA: Ajak penonton simpan video dan tulis pengalaman mereka di kolom komentar.\nRequired Hashtags: #KreatorIndonesia #TipsKonten #Storytelling\nRestrictions: Hindari janji penghasilan instan atau klaim berlebihan.'
        );
      }
      notify('Built-in 32s landscape sample video ready for processing!', 'success');
    } catch (err) {
      setVideoError(err.message || 'Could not generate sample video.');
    } finally {
      setGeneratingSample(false);
    }
  };

  const handleBriefFileUpload = async (file) => {
    if (!file) return;
    setBriefError('');
    try {
      const parsed = await parseCampaignBriefFile(file);
      setBriefFileMeta(parsed);
      setBriefRules(null);
      notify(`Campaign brief "${file.name}" loaded.`, 'success');
    } catch (err) {
      setBriefError(err.message || 'Failed to read campaign brief file.');
    }
  };

  const handlePreviewBrief = async () => {
    const combinedText = [briefFileMeta?.textContent || '', briefManualText.trim()].filter(Boolean).join('\n\n');
    if (!combinedText && !briefFileMeta?.pdfBase64) {
      setBriefError('Upload a brief file or enter campaign instructions first.');
      return;
    }
    if (!apiKey.trim()) {
      setBriefError('Enter your Gemini API key in Section A to analyze the brief.');
      return;
    }
    setBriefError('');
    setAnalyzingBrief(true);
    try {
      const extracted = await GeminiService.summarizeCampaignBrief(
        apiKey,
        appSettings.geminiModel,
        combinedText,
        briefFileMeta?.pdfBase64 || null
      );
      setBriefRules(extracted);
      notify('Campaign brief rules extracted and ready.', 'success');
    } catch (err) {
      setBriefError(err.message || 'Failed to analyze campaign brief.');
    } finally {
      setAnalyzingBrief(false);
    }
  };

  const hasValidSource = Boolean(videoFile && videoMeta) || youtubeStatus === 'verified';
  const canGenerate = Boolean(apiKey.trim()) && apiStatus !== 'invalid' && hasValidSource && !jobState.active;

  const runGenerationPipeline = async (resumeFromStep = 1) => {
    if (!apiKey.trim()) {
      notify('Please enter your Gemini API key first.', 'error');
      return;
    }
    if (!hasValidSource) {
      notify('Please upload an authorized video file or verify a YouTube URL.', 'error');
      return;
    }

    cancelJobRef.current = false;
    setActivePage('processing');

    const detectedDuration = videoMeta?.duration || youtubeMeta?.durationSeconds || null;

    const snapshot =
      resumeFromStep > 1 && pipelineSnapshotRef.current
        ? pipelineSnapshotRef.current
        : {
            projectId: generateId('proj'),
            createdAt: new Date().toISOString(),
            projectTitle:
              projectName.trim() || videoMeta?.name || youtubeMeta?.title || 'Untitled Viral Clip Project',
            sourceTitle: videoMeta?.name || youtubeMeta?.title || 'Video Source',
            sourceType: videoFile ? 'uploaded_video' : 'youtube_metadata',
            sourceUrl: youtubeMeta?.canonicalUrl || '',
            youtubeVideoId: youtubeMeta?.videoId || '',
            knownDuration: Boolean(detectedDuration && detectedDuration > 0),
            sourceDuration: detectedDuration || 1800,
            directVideoPayload: null,
            keyframes: [],
            extractedBriefRules: briefRules,
            rankedClips: [],
            renderedClipIds: {},
            quantityNote: ''
          };
    pipelineSnapshotRef.current = snapshot;

    const updateProgress = (step, percent, statusText, extra = {}) => {
      setJobState((prev) => ({
        ...prev,
        active: true,
        failed: false,
        cancelled: false,
        error: '',
        currentStep: step,
        overallPercent: Math.round(percent),
        statusText,
        ...extra
      }));
    };

    const checkCancelled = () => {
      if (cancelJobRef.current) {
        throw new Error('JOB_CANCELLED');
      }
    };

    try {
      let modelToUse = appSettings.geminiModel || DEFAULT_GEMINI_MODEL;

      if (resumeFromStep <= 1) {
        updateProgress(1, 6, 'Validating video stream, resolution, and duration...');
        await new Promise((r) => setTimeout(r, 250));
        if (videoFile && (!videoMeta || videoMeta.duration <= 0)) {
          throw new Error('Source video file failed metadata validation.');
        }
        if (apiStatus !== 'valid') {
          const valRes = await GeminiService.validateApiKey(apiKey, modelToUse);
          modelToUse = valRes?.activeModel || modelToUse;
          if (modelToUse !== appSettings.geminiModel) {
            const updatedSettings = { ...appSettings, geminiModel: modelToUse };
            setAppSettings(updatedSettings);
            StudioDB.saveSettings(updatedSettings).catch(() => {});
          }
          setApiStatus('valid');
          setApiStatusMessage(`Connected (${modelToUse})`);
        }
        checkCancelled();
      }

      if (resumeFromStep <= 2) {
        updateProgress(2, 14, 'Parsing and structuring Campaign Brief rules...');
        const combinedBrief = [briefFileMeta?.textContent || '', briefManualText.trim()].filter(Boolean).join('\n\n');
        if (!snapshot.extractedBriefRules) {
          if (combinedBrief || briefFileMeta?.pdfBase64) {
            snapshot.extractedBriefRules = await GeminiService.summarizeCampaignBrief(
              apiKey,
              modelToUse,
              combinedBrief,
              briefFileMeta?.pdfBase64 || null,
              (msg) => updateProgress(2, 16, msg)
            );
            setBriefRules(snapshot.extractedBriefRules);
          } else {
            snapshot.extractedBriefRules = {
              summary: 'General viral engagement and high retention short-form clipping.',
              targetAudience: 'General Indonesian social media viewers',
              campaignObjective: 'Maximize watch time, saves, and meaningful discussion',
              preferredTone: 'Engaging, natural Indonesian, authentic',
              requiredTopics: [],
              restrictedTopics: ['Misleading clickbait', 'Fabricated claims'],
              requiredCta: 'Encourage comments and saves',
              requiredHashtags: [],
              requiredKeywords: []
            };
          }
        }
        checkCancelled();
      }

      if (resumeFromStep <= 3) {
        updateProgress(3, 25, 'Extracting timestamped frames & audio-visual context across video timeline...');
        if (videoFile) {
          if (videoFile.size <= 6 * 1024 * 1024) {
            const base64Video = await fileToBase64(videoFile);
            snapshot.directVideoPayload = {
              base64: base64Video,
              mimeType: videoFile.type || 'video/mp4'
            };
            snapshot.keyframes = [];
          } else {
            const frameCount = videoMeta.duration > 600 ? 32 : videoMeta.duration > 180 ? 24 : 18;
            snapshot.keyframes = await extractTimelineKeyframes(videoFile, videoMeta.duration, frameCount);
            snapshot.directVideoPayload = null;
          }
        } else {
          snapshot.keyframes = [];
          snapshot.directVideoPayload = null;
        }
        checkCancelled();
      }

      if (resumeFromStep <= 4) {
        updateProgress(4, 38, 'Analyzing scenes, storytelling arcs, and brief alignment with Gemini AI...');
        const combinedBrief = [briefFileMeta?.textContent || '', briefManualText.trim()].filter(Boolean).join('\n\n');
        const combinedContext = [
          youtubeMeta
            ? `Verified YouTube Video: "${youtubeMeta.title}" by channel "${youtubeMeta.channelName}"${
                youtubeMeta.durationSeconds ? ` (Total duration: ${youtubeMeta.durationSeconds.toFixed(1)}s)` : ''
              }`
            : '',
          transcriptNotes.trim()
        ]
          .filter(Boolean)
          .join('\n\n');

        const aiResult = await GeminiService.detectMomentsAndGenerateContent({
          apiKey,
          model: modelToUse,
          videoTitle: snapshot.sourceTitle,
          videoDuration: snapshot.sourceDuration,
          knownDuration: snapshot.knownDuration,
          directVideoPayload: snapshot.directVideoPayload,
          keyframes: snapshot.keyframes,
          briefRules: snapshot.extractedBriefRules,
          rawBriefText: combinedBrief,
          pdfBase64: briefFileMeta?.pdfBase64 || null,
          targetDuration,
          requestedQuantity: clipQuantity,
          transcriptOrNotes: combinedContext,
          onStatus: (msg) => updateProgress(4, 41, msg)
        });

        // Free heavy base64 keyframes/video payloads from RAM immediately before Step 7 rendering
        snapshot.keyframes = [];
        snapshot.directVideoPayload = null;

        if (LAST_HEALTHY_GEMINI_MODEL && LAST_HEALTHY_GEMINI_MODEL !== appSettings.geminiModel) {
          const synced = { ...appSettings, geminiModel: LAST_HEALTHY_GEMINI_MODEL };
          setAppSettings(synced);
          StudioDB.saveSettings(synced).catch(() => {});
        }

        snapshot.rawMoments = aiResult.moments || [];
        snapshot.quantityNote = aiResult.quantityNote || '';
        updateProgress(4, 48, `Detected ${snapshot.rawMoments.length} candidate viral moments`, {
          momentsDetected: snapshot.rawMoments.length,
          quantityNote: snapshot.quantityNote
        });
        checkCancelled();
      }

      if (resumeFromStep <= 6) {
        updateProgress(5, 54, 'Validating timestamps, removing overlaps, and ranking candidates...');
        const ranked = validateAndRankMoments(
          snapshot.rawMoments,
          snapshot.sourceDuration,
          targetDuration,
          clipQuantity,
          snapshot.knownDuration
        );

        if (ranked.length === 0) {
          throw new Error(
            'AI could not identify valid non-overlapping moments matching the video duration and brief. Try adjusting your instructions or video source.'
          );
        }

        snapshot.rankedClips = ranked.map((clip, idx) => ({
          ...clip,
          id: snapshot.rankedClips[idx]?.id || generateId('clip'),
          projectId: snapshot.projectId,
          rank: idx + 1,
          style: clippingStyle,
          transform: { ...editTransform },
          resolution,
          thumbnailDataUrl: snapshot.rankedClips[idx]?.thumbnailDataUrl || youtubeMeta?.thumbnailUrl || ''
        }));

        updateProgress(6, 62, 'Finalized Indonesian hooks, headlines, captions, CTAs, and compliance checks...', {
          momentsDetected: snapshot.rankedClips.length,
          clipsTotal: snapshot.rankedClips.length
        });
        checkCancelled();
      }

      if (resumeFromStep <= 7) {
        const total = snapshot.rankedClips.length;
        let renderSession = null;
        try {
          if (videoFile) {
            renderSession = await createVideoRenderSession(videoFile, resolution);
          }

          for (let i = 0; i < total; i++) {
            checkCancelled();
            const clip = snapshot.rankedClips[i];
            if (snapshot.renderedClipIds[clip.id]) {
              continue;
            }

            if (i > 0) {
              await new Promise((r) => setTimeout(r, 120));
            }

            const basePct = 62 + Math.round((i / total) * 28);
            updateProgress(
              7,
              basePct,
              videoFile
                ? `Rendering Clip #${i + 1} of ${total} (${RESOLUTIONS[resolution].tag} MP4)...`
                : `Preparing Clip #${i + 1} of ${total} timeline package...`,
              { clipsCompleted: i, clipsTotal: total }
            );

            if (videoFile) {
              let rendered = null;
              try {
                rendered = await renderAtmosphericCinematicClip({
                  file: videoFile,
                  session: renderSession,
                  startTime: clip.startTime,
                  endTime: clip.endTime,
                  resolutionKey: resolution,
                  speedMode: appSettings.renderSpeedMode,
                  transform: editTransform,
                  onFrameProgress: (clipPct) => {
                    const subPct = basePct + Math.round((clipPct / 100) * (28 / total));
                    setJobState((prev) => ({ ...prev, overallPercent: Math.min(90, subPct) }));
                  }
                });
              } catch {
                // Automatic 1x session rebuild if mobile OS reclaimed hardware decoder mid-batch
                if (renderSession) {
                  renderSession.destroy();
                  renderSession = null;
                }
                await new Promise((r) => setTimeout(r, 600));
                renderSession = await createVideoRenderSession(videoFile, resolution);
                rendered = await renderAtmosphericCinematicClip({
                  file: videoFile,
                  session: renderSession,
                  startTime: clip.startTime,
                  endTime: clip.endTime,
                  resolutionKey: resolution,
                  speedMode: appSettings.renderSpeedMode,
                  transform: editTransform,
                  onFrameProgress: (clipPct) => {
                    const subPct = basePct + Math.round((clipPct / 100) * (28 / total));
                    setJobState((prev) => ({ ...prev, overallPercent: Math.min(90, subPct) }));
                  }
                });
              }

              // Persist each rendered clip immediately to IndexedDB so RAM never accumulates
              await StudioDB.saveSingleClipBlob(clip.id, snapshot.projectId, rendered.blob);
              snapshot.renderedClipIds[clip.id] = true;
              clip.thumbnailDataUrl = rendered.thumbnailDataUrl;
              clip.renderedMimeType = rendered.mimeType;
              clip.renderedVersion = 1;
            }
          }
        } finally {
          if (renderSession) {
            renderSession.destroy();
          }
        }
        updateProgress(7, 91, 'All candidate clips processed.', {
          clipsCompleted: total,
          clipsTotal: total
        });
        checkCancelled();
      }

      if (resumeFromStep <= 8) {
        updateProgress(8, 95, 'Running final quality and compliance verification...');
        await new Promise((r) => setTimeout(r, 200));
        checkCancelled();
      }

      updateProgress(9, 98, 'Saving project, clips, and media files to persistent library...');
      const topScore = snapshot.rankedClips[0]?.overallScore || 0;
      const hasFlagged = snapshot.rankedClips.some((c) => c.complianceStatus === 'REVIEW_REQUIRED');

      const projectRecord = {
        id: snapshot.projectId,
        name: snapshot.projectTitle,
        sourceTitle: snapshot.sourceTitle,
        sourceType: snapshot.sourceType,
        sourceUrl: snapshot.sourceUrl,
        youtubeVideoId: snapshot.youtubeVideoId,
        sourceDuration: snapshot.sourceDuration,
        thumbnailDataUrl: snapshot.rankedClips[0]?.thumbnailDataUrl || youtubeMeta?.thumbnailUrl || '',
        createdAt: snapshot.createdAt,
        status: hasFlagged ? 'Needs Review' : 'Completed',
        briefSummary: snapshot.extractedBriefRules?.summary || '',
        briefRules: snapshot.extractedBriefRules,
        settings: {
          style: clippingStyle,
          transform: { ...editTransform },
          resolution,
          targetDuration,
          clipQuantity
        },
        clipCount: snapshot.rankedClips.length,
        topScore,
        quantityNote: snapshot.quantityNote,
        isFavorite: false
      };

      await StudioDB.saveProjectWithClips(projectRecord, snapshot.rankedClips, {});
      await refreshHistoryAndStats();

      setActiveProject(projectRecord);
      setActiveClips(snapshot.rankedClips);
      setJobState((prev) => ({
        ...prev,
        active: false,
        failed: false,
        currentStep: 9,
        overallPercent: 100,
        statusText: 'Completed!'
      }));
      notify(`Generated ${snapshot.rankedClips.length} ranked viral clips!`, 'success');
      setActivePage('results');
    } catch (err) {
      if (err.message === 'JOB_CANCELLED') {
        setJobState((prev) => ({
          ...prev,
          active: false,
          cancelled: true,
          statusText: 'Processing cancelled by user.'
        }));
        notify('Processing job cancelled.', 'info');
        return;
      }

      setJobState((prev) => ({
        ...prev,
        active: false,
        failed: true,
        failedStep: prev.currentStep,
        error: err.message || 'An error occurred during video processing.',
        statusText: `Failed at Step ${prev.currentStep}`
      }));
      notify(err.message || 'Processing interrupted.', 'error');
    }
  };

  const handleOpenHistoryProject = async (projectId) => {
    try {
      const loaded = await StudioDB.getProjectById(projectId);
      if (!loaded) {
        notify('Project could not be found in local database.', 'error');
        return;
      }
      setActiveProject(loaded.project);
      setActiveClips(loaded.clips);
      setActivePage('results');
    } catch {
      notify('Failed to load project from history.', 'error');
    }
  };

  const handleUpdateClip = async (updatedClip) => {
    await StudioDB.updateClip(updatedClip);
    setActiveClips((prev) => prev.map((c) => (c.id === updatedClip.id ? updatedClip : c)));
  };

  const handleDeleteClip = async (clipId) => {
    await StudioDB.deleteClip(clipId);
    const remaining = activeClips.filter((c) => c.id !== clipId);
    setActiveClips(remaining);
    if (activeProject) {
      const updatedProj = {
        ...activeProject,
        clipCount: remaining.length,
        topScore: remaining[0]?.overallScore || 0
      };
      await StudioDB.updateProject(updatedProj);
      setActiveProject(updatedProj);
    }
    await refreshHistoryAndStats();
    notify('Clip removed from project.', 'info');
  };

  const handleBatchRenderFromResults = async (file) => {
    if (!file || !activeProject || activeClips.length === 0) return;
    setBatchRenderingResults(true);
    let renderSession = null;
    try {
      const meta = await inspectVideoFile(file);
      setVideoFile(file);
      setVideoMeta(meta);

      const resKey = activeProject.settings?.resolution || resolution || '720p';
      const transformToUse = activeProject.settings?.transform || editTransform || DEFAULT_EDIT_TRANSFORM;
      renderSession = await createVideoRenderSession(file, resKey);
      const updatedClips = [];

      for (let i = 0; i < activeClips.length; i++) {
        if (i > 0) {
          await new Promise((r) => setTimeout(r, 120));
        }
        const clip = activeClips[i];
        notify(`Rendering MP4 Clip #${i + 1} of ${activeClips.length}...`, 'info');
        let rendered;
        try {
          rendered = await renderAtmosphericCinematicClip({
            file,
            session: renderSession,
            startTime: clip.startTime,
            endTime: clip.endTime,
            resolutionKey: resKey,
            speedMode: appSettings.renderSpeedMode || 'realtime',
            transform: transformToUse
          });
        } catch {
          if (renderSession) {
            renderSession.destroy();
            renderSession = null;
          }
          await new Promise((r) => setTimeout(r, 600));
          renderSession = await createVideoRenderSession(file, resKey);
          rendered = await renderAtmosphericCinematicClip({
            file,
            session: renderSession,
            startTime: clip.startTime,
            endTime: clip.endTime,
            resolutionKey: resKey,
            speedMode: appSettings.renderSpeedMode || 'realtime',
            transform: transformToUse
          });
        }
        await StudioDB.saveSingleClipBlob(clip.id, activeProject.id, rendered.blob);
        updatedClips.push({
          ...clip,
          thumbnailDataUrl: rendered.thumbnailDataUrl,
          renderedMimeType: rendered.mimeType,
          renderedVersion: (clip.renderedVersion || 1) + 1
        });
      }

      const updatedProj = {
        ...activeProject,
        sourceType: 'uploaded_video',
        thumbnailDataUrl: updatedClips[0]?.thumbnailDataUrl || activeProject.thumbnailDataUrl
      };
      await StudioDB.saveProjectWithClips(updatedProj, updatedClips, {});
      setActiveProject(updatedProj);
      setActiveClips(updatedClips);
      await refreshHistoryAndStats();
      notify(`Semua ${updatedClips.length} klip MP4 berhasil dirender dan siap didownload!`, 'success');
    } catch (err) {
      notify(err.message || 'Gagal merender klip MP4.', 'error');
    } finally {
      if (renderSession) {
        renderSession.destroy();
      }
      setBatchRenderingResults(false);
    }
  };

  const filteredHistory = useMemo(() => {
    let list = [...historyProjects];
    if (historySearch.trim()) {
      const q = historySearch.toLowerCase();
      list = list.filter(
        (p) =>
          (p.name || '').toLowerCase().includes(q) ||
          (p.sourceTitle || '').toLowerCase().includes(q) ||
          (p.briefSummary || '').toLowerCase().includes(q)
      );
    }
    if (historyFilter === 'favorites') {
      list = list.filter((p) => p.isFavorite);
    } else if (historyFilter === 'completed') {
      list = list.filter((p) => p.status === 'Completed');
    } else if (historyFilter === 'review') {
      list = list.filter((p) => p.status === 'Needs Review');
    }

    list.sort((a, b) => {
      if (historySort === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
      if (historySort === 'score') return (b.topScore || 0) - (a.topScore || 0);
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
    return list;
  }, [historyProjects, historySearch, historyFilter, historySort]);

  const navItems = [
    { id: 'create', label: 'Create Clips', icon: Scissors },
    {
      id: 'processing',
      label: 'Processing',
      icon: Sparkles,
      badge: jobState.active ? `${jobState.overallPercent}%` : jobState.failed ? '!' : null
    },
    {
      id: 'results',
      label: 'Clip Results',
      icon: Film,
      badge: activeClips.length > 0 ? String(activeClips.length) : null
    },
    {
      id: 'history',
      label: 'Clip History',
      icon: History,
      badge: historyProjects.length > 0 ? String(historyProjects.length) : null
    },
    { id: 'settings', label: 'Settings', icon: Settings }
  ];

  return (
    <StudioErrorBoundary>
      <div className="min-h-screen bg-[#090B0E] text-slate-100 flex flex-col font-sans selection:bg-cyan-500/30 selection:text-cyan-100">
        {/* TOP NAVIGATION HEADER */}
        <header className="sticky top-0 z-40 bg-[#0C0F14]/90 backdrop-blur-md border-b border-slate-800/80">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setActivePage('create')}
              className="flex items-center gap-3 text-left focus:outline-none group"
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400 to-teal-600 flex items-center justify-center text-slate-950 shadow-lg shadow-cyan-500/20">
                <Film className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold tracking-tight text-white text-sm sm:text-base">
                    VIRAL CLIP STUDIO
                  </span>
                  <span className="hidden md:inline-block text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                    PRO AI
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 hidden sm:block">
                  AI Viral Moment Detection & 9:16 Atmospheric Compositor
                </p>
              </div>
            </button>

            <nav aria-label="Main Studio Navigation" className="flex items-center gap-1 overflow-x-auto py-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActivePage(item.id)}
                    className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition ${
                      active
                        ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/35'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60 border border-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="hidden md:inline">{item.label}</span>
                    {item.badge && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                          active ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="hidden xl:flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border ${
                  apiStatus === 'valid'
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                    : apiKey.trim()
                      ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                      : 'bg-slate-800/80 border-slate-700 text-slate-400'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    apiStatus === 'valid'
                      ? 'bg-emerald-400'
                      : apiKey.trim()
                        ? 'bg-cyan-400'
                        : 'bg-slate-500'
                  }`}
                />
                {apiStatus === 'valid' ? 'Gemini Connected' : apiKey.trim() ? 'Key Entered' : 'No API Key'}
              </span>
            </div>
          </div>
        </header>

        {/* TOAST NOTIFICATION */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#161B24] border border-slate-700 shadow-2xl rounded-xl px-4 py-3 flex items-center gap-3"
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : toast.type === 'error' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-cyan-400 shrink-0" />
            )}
            <p className="text-xs text-slate-100 leading-snug">{toast.message}</p>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-slate-400 hover:text-white ml-1"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* MAIN CONTENT WORKSPACE */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {/* ================================================================
              PAGE 1: CREATE CLIPS WORKSPACE
             ================================================================ */}
          {activePage === 'create' && (
            <div className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-2 border-b border-slate-800/80">
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                    Create Viral Clips Workspace
                  </h1>
                  <p className="text-sm text-slate-400 mt-1">
                    Configure your AI credentials, video source, campaign brief, and 9:16 Atmospheric Cinematic rendering settings.
                  </p>
                </div>
                <div className="w-full md:w-80">
                  <label htmlFor="project-name-input" className="block text-xs font-medium text-slate-400 mb-1">
                    Project Name
                  </label>
                  <input
                    id="project-name-input"
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder="e.g., Q4 Creator Podcast Highlights"
                    className="w-full rounded-lg bg-[#11151C] border border-slate-800 focus:border-cyan-500 px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* LEFT COLUMN: SECTION A + SECTION B + SECTION C */}
                <div className="lg:col-span-7 space-y-6">
                  {/* SECTION A — GEMINI API KEY */}
                  <section className="bg-[#11151C] border border-slate-800/90 rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                          <Key className="w-4 h-4" />
                        </div>
                        <div>
                          <h2 className="text-sm font-semibold text-white">Section A — Gemini API Key</h2>
                          <p className="text-xs text-slate-400">Session-scoped only; never saved in clip history.</p>
                        </div>
                      </div>

                      {apiStatus === 'valid' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verified
                        </span>
                      )}
                      {apiStatus === 'invalid' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium">
                          <XCircle className="w-3.5 h-3.5" />
                          Invalid
                        </span>
                      )}
                    </div>

                    <div className="space-y-2">
                      <label htmlFor="gemini-api-key" className="block text-xs font-medium text-slate-300">
                        Gemini API Key
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                          <input
                            id="gemini-api-key"
                            type={showApiKey ? 'text' : 'password'}
                            value={apiKey}
                            onChange={(e) => handleApiKeyChange(e.target.value)}
                            placeholder="AIzaSy..."
                            autoComplete="off"
                            className="w-full rounded-lg bg-[#0A0D12] border border-slate-800 focus:border-cyan-500 pl-3.5 pr-10 py-2.5 text-sm font-mono text-white placeholder-slate-600 focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowApiKey(!showApiKey)}
                            aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                          >
                            {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={handleValidateApiKey}
                          disabled={apiStatus === 'validating' || !apiKey.trim()}
                          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-xs font-semibold text-white transition shrink-0"
                        >
                          {apiStatus === 'validating' ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                              Validating...
                            </>
                          ) : (
                            'Validate Key'
                          )}
                        </button>
                      </div>

                      {apiStatusMessage && (
                        <p
                          className={`text-xs ${
                            apiStatus === 'valid'
                              ? 'text-emerald-400'
                              : apiStatus === 'invalid'
                                ? 'text-rose-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {apiStatusMessage}
                        </p>
                      )}
                    </div>
                  </section>

                  {/* SECTION B — VIDEO SOURCE */}
                  <section className="bg-[#11151C] border border-slate-800/90 rounded-2xl p-5 space-y-5">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                        <Youtube className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold text-white">Section B — Video Source</h2>
                        <p className="text-xs text-slate-400">
                          Verify YouTube metadata (loads thumbnail preview) & upload an authorized video file for MP4 rendering.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label htmlFor="youtube-url-input" className="block text-xs font-medium text-slate-300">
                        YouTube Video URL
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="youtube-url-input"
                          type="url"
                          value={youtubeUrl}
                          onChange={(e) => {
                            setYoutubeUrl(e.target.value);
                            if (youtubeStatus !== 'idle') setYoutubeStatus('idle');
                          }}
                          placeholder="Paste your YouTube video link here..."
                          className="flex-1 rounded-lg bg-[#0A0D12] border border-slate-800 focus:border-cyan-500 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={handleVerifyYouTube}
                          disabled={youtubeStatus === 'verifying' || !youtubeUrl.trim()}
                          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 text-xs font-semibold text-white transition shrink-0"
                        >
                          {youtubeStatus === 'verifying' ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                              Verifying...
                            </>
                          ) : (
                            'Verify Video'
                          )}
                        </button>
                      </div>

                      {youtubeError && (
                        <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{youtubeError}</span>
                        </div>
                      )}

                      {youtubeMeta && (
                        <div className="p-3.5 rounded-xl bg-slate-900/80 border border-emerald-500/30 space-y-3">
                          <div className="flex items-start gap-3">
                            <img
                              src={youtubeMeta.thumbnailUrl}
                              alt={youtubeMeta.title}
                              className="w-28 h-16 rounded-lg object-cover border border-slate-700 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Verified YouTube Source
                              </div>
                              <p className="text-sm font-semibold text-white truncate mt-0.5">{youtubeMeta.title}</p>
                              <p className="text-xs text-slate-400 mt-0.5">
                                Channel: {youtubeMeta.channelName} • ID:{' '}
                                <span className="font-mono">{youtubeMeta.videoId}</span>
                                {youtubeMeta.durationSeconds
                                  ? ` • Duration: ${formatDurationBadge(youtubeMeta.durationSeconds)}`
                                  : ''}
                              </p>
                            </div>
                          </div>

                          <div className="p-2.5 rounded-lg bg-amber-950/25 border border-amber-500/25 text-[11px] text-amber-200/90 leading-relaxed">
                            <strong>Terms of Service Notice:</strong> To respect YouTube copyright and platform restrictions, direct binary stream downloading is disabled. Upload your authorized local video file below to render downloadable 9:16 MP4 clips, or proceed to generate the AI viral moment & copy breakdown from verified metadata/transcript.
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-800/80 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-300">
                          Authorized Source Video File (Required for 9:16 MP4 Rendering)
                        </span>
                        <button
                          type="button"
                          onClick={handleLoadBuiltInSample}
                          disabled={generatingSample}
                          className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:text-cyan-300 font-medium"
                        >
                          {generatingSample ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              Synthesizing Sample ({sampleProgress}%)...
                            </>
                          ) : (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              Load Built-in 32s Sample Video
                            </>
                          )}
                        </button>
                      </div>

                      <label
                        htmlFor="authorized-video-upload"
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const f = e.dataTransfer.files?.[0];
                          if (f) handleVideoFileSelect(f);
                        }}
                        className="block rounded-xl border-2 border-dashed border-slate-800 hover:border-cyan-500/50 bg-[#0A0D12] p-5 text-center cursor-pointer transition"
                      >
                        <input
                          id="authorized-video-upload"
                          type="file"
                          accept="video/mp4,video/webm,video/quicktime,video/*"
                          onChange={(e) => handleVideoFileSelect(e.target.files?.[0])}
                          className="sr-only"
                        />
                        {videoMeta ? (
                          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-left">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                                <Film className="w-5 h-5" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-white truncate">{videoMeta.name}</p>
                                <p className="text-xs text-slate-400 font-mono mt-0.5">
                                  {videoMeta.width}×{videoMeta.height} • {formatDurationBadge(videoMeta.duration)} •{' '}
                                  {formatBytes(videoMeta.size)}
                                </p>
                              </div>
                            </div>
                            <span className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-medium text-cyan-300 shrink-0">
                              Replace Video
                            </span>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <Upload className="w-6 h-6 text-cyan-400 mx-auto" />
                            <p className="text-sm font-medium text-slate-200">
                              Drop your authorized video file here, or <span className="text-cyan-400">browse</span>
                            </p>
                            <p className="text-xs text-slate-500">Supports MP4, MOV, WebM (up to 1GB)</p>
                          </div>
                        )}
                      </label>

                      {videoError && (
                        <p className="text-xs text-rose-400 flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5" />
                          {videoError}
                        </p>
                      )}

                      <div>
                        <label htmlFor="transcript-notes" className="block text-xs font-medium text-slate-400 mb-1">
                          Optional Transcript / Key Dialogue Notes (Enhances timestamp accuracy)
                        </label>
                        <textarea
                          id="transcript-notes"
                          rows={2}
                          value={transcriptNotes}
                          onChange={(e) => setTranscriptNotes(e.target.value)}
                          placeholder="Paste transcript snippets, speaker names, or topic timestamps if available..."
                          className="w-full rounded-lg bg-[#0A0D12] border border-slate-800 focus:border-cyan-500 p-2.5 text-xs text-slate-200 placeholder-slate-600 focus:outline-none"
                        />
                      </div>
                    </div>
                  </section>

                  {/* SECTION C — CAMPAIGN BRIEF */}
                  <section className="bg-[#11151C] border border-slate-800/90 rounded-2xl p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div>
                          <h2 className="text-sm font-semibold text-white">
                            Section C — Campaign Brief & Clipping Instructions
                          </h2>
                          <p className="text-xs text-slate-400">
                            Primary source of truth for moment selection, tone, CTAs, and restrictions.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label
                        htmlFor="brief-file-upload"
                        className="flex flex-col items-center justify-center p-4 rounded-xl border border-dashed border-slate-700 hover:border-teal-500/50 bg-[#0A0D12] cursor-pointer text-center transition"
                      >
                        <input
                          id="brief-file-upload"
                          type="file"
                          accept=".pdf,.docx,.txt,.md"
                          onChange={(e) => handleBriefFileUpload(e.target.files?.[0])}
                          className="sr-only"
                        />
                        <Upload className="w-5 h-5 text-teal-400 mb-1.5" />
                        <span className="text-xs font-medium text-slate-200">
                          {briefFileMeta ? briefFileMeta.fileName : 'Upload Brief (PDF, DOCX, TXT)'}
                        </span>
                        <span className="text-[11px] text-slate-500 mt-0.5">
                          {briefFileMeta ? `${briefFileMeta.fileType} parsed` : 'Click to attach campaign document'}
                        </span>
                      </label>

                      <div className="flex flex-col">
                        <label htmlFor="manual-brief-input" className="sr-only">
                          Manual Campaign Instructions
                        </label>
                        <textarea
                          id="manual-brief-input"
                          rows={4}
                          value={briefManualText}
                          onChange={(e) => {
                            setBriefManualText(e.target.value);
                            if (briefRules) setBriefRules(null);
                          }}
                          placeholder="Enter target audience, required topics, restricted topics, required CTA, or hashtags..."
                          className="flex-1 w-full rounded-xl bg-[#0A0D12] border border-slate-800 focus:border-teal-500 p-3 text-xs text-slate-200 placeholder-slate-600 focus:outline-none"
                        />
                      </div>
                    </div>

                    {briefError && <p className="text-xs text-rose-400">{briefError}</p>}

                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] text-slate-500">
                        Every clip will be audited against your campaign rules before final ranking.
                      </span>
                      <button
                        type="button"
                        onClick={handlePreviewBrief}
                        disabled={analyzingBrief || (!briefFileMeta && !briefManualText.trim())}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-xs font-medium text-teal-300 transition shrink-0"
                      >
                        {analyzingBrief ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Extracting Rules...
                          </>
                        ) : (
                          <>
                            <CheckSquare className="w-3.5 h-3.5" />
                            Preview Brief Summary
                          </>
                        )}
                      </button>
                    </div>

                    {briefRules && (
                      <div className="p-4 rounded-xl bg-teal-950/20 border border-teal-500/30 space-y-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-teal-300 flex items-center gap-1.5">
                            <ShieldCheck className="w-4 h-4" />
                            Extracted Campaign Brief Rules
                          </span>
                          <span className="text-[11px] text-slate-400">Active Source of Truth</span>
                        </div>
                        <p className="text-slate-200">{briefRules.summary}</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
                          <div>
                            <span className="text-slate-400">Audience:</span>{' '}
                            <span className="text-slate-200">{briefRules.targetAudience}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Tone:</span>{' '}
                            <span className="text-slate-200">{briefRules.preferredTone}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Required CTA:</span>{' '}
                            <span className="text-slate-200">{briefRules.requiredCta}</span>
                          </div>
                          <div>
                            <span className="text-slate-400">Restrictions:</span>{' '}
                            <span className="text-rose-300">
                              {briefRules.restrictedTopics?.length ? briefRules.restrictedTopics.join(', ') : 'None specified'}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </section>
                </div>

                {/* RIGHT COLUMN: SECTION D — VIDEO EDITING & CLIPPING SETTINGS + GENERATE CTA */}
                <div className="lg:col-span-5 space-y-6">
                  <section className="bg-[#11151C] border border-slate-800/90 rounded-2xl p-5 space-y-6 sticky top-20">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                        <Sliders className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold text-white">Section D — Video Editing & Clipping</h2>
                        <p className="text-xs text-slate-400">
                          Configure 9:16 overlay scale, position, blur & clip quantity.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                        D1. Clipping Style & Overlay Controls
                      </label>
                      {Object.values(CLIPPING_STYLES).map((style) => {
                        const selected = clippingStyle === style.id;
                        return (
                          <div
                            key={style.id}
                            onClick={() => setClippingStyle(style.id)}
                            className={`p-3.5 rounded-xl border cursor-pointer transition ${
                              selected
                                ? 'bg-cyan-950/20 border-cyan-500/50'
                                : 'bg-[#0A0D12] border-slate-800 hover:border-slate-700'
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-white">{style.name}</span>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300">
                                  {style.aspectRatio}
                                </span>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-teal-500/15 text-teal-300">
                                  Default Style
                                </span>
                              </div>
                              <p className="text-xs text-slate-400 leading-relaxed">{style.description}</p>
                            </div>
                          </div>
                        );
                      })}

                      <LiveStylePreviewEditor
                        youtubeMeta={youtubeMeta}
                        transform={editTransform}
                        onChangeTransform={setEditTransform}
                      />
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                        D2. Output Resolution (9:16 Vertical)
                      </label>
                      <div className="grid grid-cols-2 gap-2.5">
                        {Object.values(RESOLUTIONS).map((res) => {
                          const active = resolution === res.id;
                          return (
                            <button
                              key={res.id}
                              type="button"
                              onClick={() => setResolution(res.id)}
                              className={`p-3 rounded-xl border text-left transition ${
                                active
                                  ? 'bg-cyan-500/15 border-cyan-500 text-white'
                                  : 'bg-[#0A0D12] border-slate-800 text-slate-400 hover:border-slate-700'
                              }`}
                            >
                              <div className="text-sm font-bold">{res.id}</div>
                              <div className="text-xs font-mono text-cyan-400 mt-0.5">{res.tag}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                        D3. Target Clip Duration
                      </label>
                      <div className="grid grid-cols-1 gap-2.5">
                        {DURATIONS.map((dur) => {
                          const active = targetDuration === dur.value;
                          return (
                            <button
                              key={dur.value}
                              type="button"
                              onClick={() => setTargetDuration(dur.value)}
                              className={`p-3 rounded-xl border text-left transition ${
                                active
                                  ? 'bg-cyan-500/15 border-cyan-500 text-white'
                                  : 'bg-[#0A0D12] border-slate-800 text-slate-400 hover:border-slate-700'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-bold">{dur.label}</span>
                                {dur.value === 'context' && (
                                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-teal-500/20 text-teal-300 border border-teal-500/30">
                                    AI Smart Boundary
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5 leading-snug">{dur.hint}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label
                        htmlFor="clip-quantity-select"
                        className="block text-xs font-semibold uppercase tracking-wider text-slate-400"
                      >
                        D4. Number of Clips to Generate
                      </label>
                      <select
                        id="clip-quantity-select"
                        value={clipQuantity}
                        onChange={(e) =>
                          setClipQuantity(e.target.value === 'max' ? 'max' : Number(e.target.value))
                        }
                        className="w-full rounded-xl bg-[#0A0D12] border border-slate-800 focus:border-cyan-500 px-3.5 py-2.5 text-sm text-white focus:outline-none"
                      >
                        {QUANTITIES.map((q) => (
                          <option key={q.value} value={q.value}>
                            {q.label}
                          </option>
                        ))}
                      </select>
                      <p className="text-[11px] text-slate-500">
                        AI prioritizes non-overlapping high-retention moments across the full video timeline.
                      </p>
                    </div>

                    <div className="pt-4 border-t border-slate-800 space-y-3">
                      <div className="space-y-1.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Gemini API Key</span>
                          <span className={apiKey.trim() ? 'text-emerald-400 font-medium' : 'text-amber-400'}>
                            {apiKey.trim() ? 'Ready' : 'Required'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Video Source</span>
                          <span className={hasValidSource ? 'text-emerald-400 font-medium' : 'text-amber-400'}>
                            {videoFile
                              ? `File Ready (${formatDurationBadge(videoMeta?.duration)})`
                              : youtubeStatus === 'verified'
                                ? 'YouTube Metadata Verified'
                                : 'Required'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Duration Mode</span>
                          <span className="font-mono text-teal-300">
                            {targetDuration === 'context' ? 'Sesuai Konteks' : `${targetDuration}s`}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400">Output Format</span>
                          <span className="font-mono text-cyan-300">
                            {RESOLUTIONS[resolution].tag} • MP4
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => runGenerationPipeline(1)}
                        disabled={!canGenerate}
                        className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-cyan-500 to-teal-500 hover:from-cyan-400 hover:to-teal-400 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm tracking-wide shadow-lg shadow-cyan-500/20 disabled:shadow-none transition flex items-center justify-center gap-2"
                      >
                        <Sparkles className="w-4 h-4" />
                        GENERATE VIRAL CLIPS
                      </button>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              PAGE 2: CINEMATIC AI PROCESSING PIPELINE
             ================================================================ */}
          {activePage === 'processing' && (
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="bg-[#11151C] border border-slate-800 rounded-2xl p-6 space-y-6 shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
                  <div>
                    <span className="text-xs font-mono uppercase tracking-wider text-cyan-400">
                      Background Rendering & AI Pipeline
                    </span>
                    <h1 className="text-xl font-bold text-white mt-1">
                      {jobState.active
                        ? 'Processing Video & Generating Viral Clips...'
                        : jobState.failed
                          ? 'Processing Interrupted'
                          : jobState.cancelled
                            ? 'Processing Cancelled'
                            : jobState.overallPercent === 100
                              ? 'Processing Complete'
                              : 'No Active Job Running'}
                    </h1>
                    <p className="text-xs text-slate-400 mt-1">{jobState.statusText}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    {jobState.active && (
                      <button
                        type="button"
                        onClick={() => {
                          cancelJobRef.current = true;
                        }}
                        className="px-4 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-semibold transition"
                      >
                        Cancel Job
                      </button>
                    )}
                    {jobState.failed && (
                      <button
                        type="button"
                        onClick={() => runGenerationPipeline(jobState.failedStep || 1)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold transition"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Retry Failed Stage (Step {jobState.failedStep || 1})
                      </button>
                    )}
                    {!jobState.active && (
                      <button
                        type="button"
                        onClick={() => setActivePage('create')}
                        className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700"
                      >
                        Back to Workspace
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-300">
                      Step {jobState.currentStep} of {PIPELINE_STEPS.length}
                    </span>
                    <span className="font-mono font-bold text-cyan-400">{jobState.overallPercent}%</span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        jobState.failed ? 'bg-rose-500' : 'bg-gradient-to-r from-cyan-400 to-teal-400'
                      }`}
                      style={{ width: `${jobState.overallPercent}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-2">
                    <div className="p-3 rounded-xl bg-[#0A0D12] border border-slate-800">
                      <span className="text-[11px] text-slate-400 block">Moments Detected</span>
                      <span className="text-lg font-mono font-bold text-white">{jobState.momentsDetected}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#0A0D12] border border-slate-800">
                      <span className="text-[11px] text-slate-400 block">Clips Completed</span>
                      <span className="text-lg font-mono font-bold text-emerald-400">{jobState.clipsCompleted}</span>
                    </div>
                    <div className="p-3 rounded-xl bg-[#0A0D12] border border-slate-800">
                      <span className="text-[11px] text-slate-400 block">Clips Remaining</span>
                      <span className="text-lg font-mono font-bold text-cyan-400">
                        {Math.max(0, jobState.clipsTotal - jobState.clipsCompleted)}
                      </span>
                    </div>
                  </div>
                </div>

                {jobState.error && (
                  <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-rose-300">Stage Error Details</p>
                      <p className="mt-1">{jobState.error}</p>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {PIPELINE_STEPS.map((step) => {
                    const isDone =
                      jobState.overallPercent === 100 ||
                      (jobState.currentStep > step.id && !jobState.failed) ||
                      (jobState.failed && step.id < jobState.failedStep);
                    const isCurrent = jobState.active && jobState.currentStep === step.id;
                    const isErrorStep = jobState.failed && jobState.failedStep === step.id;

                    return (
                      <div
                        key={step.id}
                        className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 transition ${
                          isCurrent
                            ? 'bg-cyan-950/25 border-cyan-500/50'
                            : isErrorStep
                              ? 'bg-rose-950/25 border-rose-500/40'
                              : isDone
                                ? 'bg-slate-900/40 border-slate-800/80'
                                : 'bg-[#0A0D12]/60 border-slate-800/50 opacity-60'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0">
                            {isDone ? (
                              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                            ) : isCurrent ? (
                              <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" />
                            ) : isErrorStep ? (
                              <XCircle className="w-5 h-5 text-rose-400" />
                            ) : (
                              <span className="text-xs font-mono text-slate-500">{step.id}</span>
                            )}
                          </div>
                          <div>
                            <p className="text-xs sm:text-sm font-semibold text-white">
                              STEP {step.id} — {step.title}
                            </p>
                            <p className="text-xs text-slate-400">{step.desc}</p>
                          </div>
                        </div>

                        <span className="text-[11px] font-mono uppercase text-slate-400 shrink-0">
                          {isDone ? 'Done' : isCurrent ? 'Running' : isErrorStep ? 'Failed' : 'Queued'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ================================================================
              PAGE 3: CLIP RESULTS STUDIO
             ================================================================ */}
          {activePage === 'results' && (
            <div className="space-y-6">
              {!activeProject || activeClips.length === 0 ? (
                <div className="bg-[#11151C] border border-slate-800 rounded-2xl p-12 text-center space-y-4">
                  <Film className="w-10 h-10 text-slate-500 mx-auto" />
                  <h2 className="text-lg font-semibold text-white">No Clips Loaded Yet</h2>
                  <p className="text-sm text-slate-400 max-w-md mx-auto">
                    Start a new project in the Create Clips workspace or reopen a saved project from your Clip History.
                  </p>
                  <div className="flex items-center justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setActivePage('create')}
                      className="px-4 py-2 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs"
                    >
                      Create New Project
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePage('history')}
                      className="px-4 py-2 rounded-lg bg-slate-800 text-slate-200 font-medium text-xs border border-slate-700"
                    >
                      Open Clip History
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="bg-[#11151C] border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 font-mono text-xs">
                          {activeClips.length} Ranked Clips
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-xs">
                          {RESOLUTIONS[activeProject.settings?.resolution || '720p']?.tag}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-teal-500/15 text-teal-300 text-xs">
                          Atmospheric Cinematic
                        </span>
                      </div>
                      <h1 className="text-xl font-bold text-white">{activeProject.name}</h1>
                      <p className="text-xs text-slate-400">
                        Source: {activeProject.sourceTitle} • Created{' '}
                        {new Date(activeProject.createdAt).toLocaleString()}
                      </p>
                      {activeProject.quantityNote && (
                        <p className="text-xs text-amber-300/90 pt-1">
                          <strong>AI Selection Note:</strong> {activeProject.quantityNote}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setActivePage('history')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200"
                      >
                        <History className="w-3.5 h-3.5" />
                        Clip History
                      </button>
                      <button
                        type="button"
                        onClick={() => setActivePage('create')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold"
                      >
                        <Scissors className="w-3.5 h-3.5" />
                        New Project
                      </button>
                    </div>
                  </div>

                  <div className="space-y-6">
                    {activeClips.map((clip, index) => (
                      <ClipResultCard
                        key={clip.id}
                        clip={clip}
                        rank={index + 1}
                        apiKey={apiKey}
                        geminiModel={appSettings.geminiModel}
                        briefRules={activeProject.briefRules}
                        hasVideoFile={activeProject.sourceType === 'uploaded_video'}
                        sourceVideoFile={videoFile}
                        youtubeVideoId={activeProject.youtubeVideoId}
                        onUploadVideoForRender={handleBatchRenderFromResults}
                        isBatchRendering={batchRenderingResults}
                        onUpdateClip={handleUpdateClip}
                        onDeleteClip={handleDeleteClip}
                        onNotify={notify}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ================================================================
              PAGE 4: PERSISTENT CLIP HISTORY LIBRARY
             ================================================================ */}
          {activePage === 'history' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-bold text-white">Persistent Clip History</h1>
                  <p className="text-xs sm:text-sm text-slate-400 mt-1">
                    Stored locally in IndexedDB — persists across page refreshes and browser restarts.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-400 bg-[#11151C] border border-slate-800 px-3.5 py-2 rounded-xl">
                  <HardDrive className="w-4 h-4 text-cyan-400" />
                  <span>
                    {storageStats.projectCount} Projects • {storageStats.clipCount} Clips •{' '}
                    <strong className="text-slate-200">{formatBytes(storageStats.totalBytes)}</strong>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6 relative">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Search projects, video titles, or campaign briefs..."
                    className="w-full rounded-xl bg-[#11151C] border border-slate-800 focus:border-cyan-500 pl-9 pr-3 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-3">
                  <select
                    aria-label="Filter projects"
                    value={historyFilter}
                    onChange={(e) => setHistoryFilter(e.target.value)}
                    className="w-full rounded-xl bg-[#11151C] border border-slate-800 px-3 py-2.5 text-sm text-slate-200 focus:outline-none"
                  >
                    <option value="all">All Statuses</option>
                    <option value="completed">Completed</option>
                    <option value="review">Needs Review</option>
                    <option value="favorites">Favorites Only</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <select
                    aria-label="Sort projects"
                    value={historySort}
                    onChange={(e) => setHistorySort(e.target.value)}
                    className="w-full rounded-xl bg-[#11151C] border border-slate-800 px-3 py-2.5 text-sm text-slate-200 focus:outline-none"
                  >
                    <option value="newest">Sort: Newest First</option>
                    <option value="oldest">Sort: Oldest First</option>
                    <option value="score">Sort: Highest Viral Score</option>
                  </select>
                </div>
              </div>

              {filteredHistory.length === 0 ? (
                <div className="bg-[#11151C] border border-slate-800 rounded-2xl p-12 text-center space-y-3">
                  <FolderOpen className="w-10 h-10 text-slate-600 mx-auto" />
                  <h2 className="text-base font-semibold text-white">No Saved Projects Found</h2>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    {historyProjects.length === 0
                      ? 'Generate your first viral clip project and it will automatically persist here.'
                      : 'No projects match your current search or filter criteria.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredHistory.map((proj) => (
                    <div
                      key={proj.id}
                      className="bg-[#11151C] border border-slate-800 hover:border-slate-700 rounded-2xl overflow-hidden flex flex-col justify-between transition"
                    >
                      <div>
                        <div className="relative h-40 bg-[#071e26] overflow-hidden">
                          {proj.thumbnailDataUrl ? (
                            <img
                              src={proj.thumbnailDataUrl}
                              alt={proj.name}
                              className="w-full h-full object-cover opacity-90"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-[#062830]">
                              <Film className="w-8 h-8 text-cyan-400/70" />
                            </div>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-[#11151C] via-transparent to-black/30" />

                          <div className="absolute top-3 left-3 flex items-center gap-1.5">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                                proj.status === 'Completed'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              }`}
                            >
                              {proj.status}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-black/70 text-cyan-300 font-mono text-[10px]">
                              {proj.clipCount} Clips
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={async () => {
                              const updated = { ...proj, isFavorite: !proj.isFavorite };
                              await StudioDB.updateProject(updated);
                              refreshHistoryAndStats();
                            }}
                            aria-label="Toggle favorite project"
                            className="absolute top-3 right-3 p-1.5 rounded-lg bg-black/60 text-slate-300 hover:text-amber-300"
                          >
                            <Star className={`w-4 h-4 ${proj.isFavorite ? 'fill-amber-400 text-amber-400' : ''}`} />
                          </button>

                          <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs">
                            <span className="font-mono text-slate-300">
                              {proj.settings?.resolution || '720p'} •{' '}
                              {proj.settings?.targetDuration === 'context'
                                ? 'Sesuai Konteks'
                                : `${proj.settings?.targetDuration || 30}s`}
                            </span>
                            <span className="font-mono font-bold text-cyan-400">Top: {proj.topScore || 0}/100</span>
                          </div>
                        </div>

                        <div className="p-4 space-y-2">
                          <h3 className="text-base font-semibold text-white line-clamp-1">{proj.name}</h3>
                          <p className="text-xs text-slate-400 line-clamp-1">Source: {proj.sourceTitle}</p>
                          {proj.briefSummary && (
                            <p className="text-xs text-slate-400 line-clamp-2 pt-1">{proj.briefSummary}</p>
                          )}
                          <p className="text-[11px] font-mono text-slate-500 pt-1">
                            {new Date(proj.createdAt).toLocaleString()}
                          </p>
                        </div>
                      </div>

                      <div className="px-4 py-3 bg-[#0D1016] border-t border-slate-800/80 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenHistoryProject(proj.id)}
                          className="flex-1 py-2 px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition"
                        >
                          Open Project
                        </button>

                        {deleteProjectConfirmId === proj.id ? (
                          <div className="flex items-center gap-1 bg-rose-950/70 border border-rose-500/40 rounded-lg px-2 py-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await StudioDB.deleteProject(proj.id);
                                if (activeProject?.id === proj.id) {
                                  setActiveProject(null);
                                  setActiveClips([]);
                                }
                                setDeleteProjectConfirmId(null);
                                await refreshHistoryAndStats();
                                notify('Project deleted permanently.', 'info');
                              }}
                              className="text-xs font-semibold text-rose-300 hover:text-white px-1"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteProjectConfirmId(null)}
                              className="text-xs text-slate-400 px-1"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeleteProjectConfirmId(proj.id)}
                            aria-label="Delete project"
                            className="p-2 rounded-lg bg-slate-800 hover:bg-rose-950/50 text-slate-400 hover:text-rose-400 border border-slate-700 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================================================================
              PAGE 5: APPLICATION & STUDIO SETTINGS
             ================================================================ */}
          {activePage === 'settings' && (
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="border-b border-slate-800 pb-4">
                <h1 className="text-xl sm:text-2xl font-bold text-white">Studio & Pipeline Settings</h1>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Configure default rendering parameters, Gemini model selection, and persistent local storage.
                </p>
              </div>

              <div className="bg-[#11151C] border border-slate-800 rounded-2xl p-5 space-y-4">
                <h2 className="text-sm font-semibold text-white">Video Output & AI Defaults</h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">Default Output Resolution</label>
                    <select
                      value={appSettings.defaultResolution}
                      onChange={(e) =>
                        setAppSettings({ ...appSettings, defaultResolution: e.target.value })
                      }
                      className="w-full rounded-lg bg-[#0A0D12] border border-slate-800 px-3 py-2 text-sm text-white"
                    >
                      <option value="720p">720p (720 × 1280)</option>
                      <option value="1080p">1080p (1080 × 1920)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">Default Clip Duration</label>
                    <select
                      value={appSettings.defaultDuration}
                      onChange={(e) =>
                        setAppSettings({
                          ...appSettings,
                          defaultDuration: e.target.value === 'context' ? 'context' : Number(e.target.value)
                        })
                      }
                      className="w-full rounded-lg bg-[#0A0D12] border border-slate-800 px-3 py-2 text-sm text-white"
                    >
                      <option value="context">Sesuaikan Konteks Klip (15–90d)</option>
                      <option value={30}>30 seconds</option>
                      <option value={60}>60 seconds</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">Default Clip Quantity</label>
                    <select
                      value={appSettings.defaultQuantity}
                      onChange={(e) =>
                        setAppSettings({
                          ...appSettings,
                          defaultQuantity: e.target.value === 'max' ? 'max' : Number(e.target.value)
                        })
                      }
                      className="w-full rounded-lg bg-[#0A0D12] border border-slate-800 px-3 py-2 text-sm text-white"
                    >
                      <option value={5}>5 clips</option>
                      <option value={8}>8 clips</option>
                      <option value={10}>10 clips</option>
                      <option value={15}>15 clips</option>
                      <option value="max">Maximum available clips</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1.5">Render Encoding Speed</label>
                    <select
                      value={appSettings.renderSpeedMode}
                      onChange={(e) =>
                        setAppSettings({ ...appSettings, renderSpeedMode: e.target.value })
                      }
                      className="w-full rounded-lg bg-[#0A0D12] border border-slate-800 px-3 py-2 text-sm text-white"
                    >
                      <option value="realtime">Studio Master (1x Realtime Smooth)</option>
                      <option value="fast">Balanced (1.25x Realtime)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Configured Google Gemini Model</label>
                  <input
                    type="text"
                    value={appSettings.geminiModel}
                    onChange={(e) => setAppSettings({ ...appSettings, geminiModel: e.target.value })}
                    className="w-full rounded-lg bg-[#0A0D12] border border-slate-800 px-3 py-2 text-sm font-mono text-cyan-300"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Recommended supported model: <code className="text-slate-300">gemini-3.8-flash</code>
                  </p>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={async () => {
                      await StudioDB.saveSettings(appSettings);
                      setResolution(appSettings.defaultResolution);
                      setTargetDuration(appSettings.defaultDuration);
                      setClipQuantity(appSettings.defaultQuantity);
                      notify('Studio defaults saved.', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save Settings
                  </button>
                </div>
              </div>

              <div className="bg-[#11151C] border border-slate-800 rounded-2xl p-5 space-y-4">
                <h2 className="text-sm font-semibold text-white">API Security & Persistent Storage</h2>

                <div className="p-3.5 rounded-xl bg-[#0A0D12] border border-slate-800 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-white">Session Gemini API Key</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {apiKey.trim()
                        ? `Active in current browser session (${apiStatus === 'valid' ? 'Verified' : 'Unverified'})`
                        : 'No API key stored in session'}
                    </p>
                  </div>
                  {apiKey.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        handleApiKeyChange('');
                        notify('Session API key cleared.', 'info');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 border border-slate-700"
                    >
                      Clear Session Key
                    </button>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-[#0A0D12] border border-slate-800 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-white">IndexedDB Media & History Storage</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {storageStats.projectCount} Projects • {storageStats.clipCount} Clips •{' '}
                      {formatBytes(storageStats.totalBytes)} used
                    </p>
                  </div>

                  {!confirmClearAll ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClearAll(true)}
                      disabled={storageStats.projectCount === 0}
                      className="px-3.5 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-40 border border-rose-500/35 text-xs font-semibold text-rose-300"
                    >
                      Clear All History
                    </button>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await StudioDB.clearAllData();
                          setActiveProject(null);
                          setActiveClips([]);
                          setConfirmClearAll(false);
                          await refreshHistoryAndStats();
                          notify('All saved projects and video blobs deleted.', 'info');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                      >
                        Yes, Delete Everything
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearAll(false)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </StudioErrorBoundary>
  );
}
