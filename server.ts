import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import nodemailer from 'nodemailer';
import { attachRealtimeWebSocketServer } from './server/realtimeHub.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

function cleanEnv(name: string): string {
  return (process.env[name] || '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

const SIMPLE_EMAIL_REGEX = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/;
const EXTRACT_EMAIL_REGEX = /([^\s@<>",;()]+@[^\s@<>",;()]+\.[^\s@<>",;()]{2,})/;

function stripAngelLiveAuthAlias(rawEmail: string): string {
  const clean = rawEmail.trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return clean;
  let local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.endsWith('+angellive')) {
    local = local.slice(0, -'+angellive'.length);
  } else if (local.includes('+') && local.endsWith('-angellive')) {
    local = local.slice(0, -'-angellive'.length);
  }
  return `${local}@${domain}`;
}

function normalizeEmailFrom(rawValue: string, fallback: string): string {
  const cleaned = rawValue
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();

  if (!cleaned) return fallback;

  // Plain valid email address: "user@example.com"
  if (SIMPLE_EMAIL_REGEX.test(cleaned)) {
    return cleaned;
  }

  // Standard "Name <email@example.com>" format
  const angleMatch = cleaned.match(/^([^<>]*?)\s*<\s*([^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,})\s*>$/);
  if (angleMatch) {
    const email = angleMatch[2].trim();
    const rawName = angleMatch[1].replace(/["'<>]/g, '').replace(/\s+/g, ' ').trim();
    return rawName ? `${rawName} <${email}>` : email;
  }

  // Recover common misconfigurations like "Angel Live noreply@domain.com" or missing ">"
  const extracted = cleaned.match(EXTRACT_EMAIL_REGEX);
  if (extracted && SIMPLE_EMAIL_REGEX.test(extracted[1])) {
    const email = extracted[1].trim();
    const rawName = cleaned
      .replace(extracted[1], '')
      .replace(/["'<>:;,()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return rawName ? `${rawName} <${email}>` : `Angel Live <${email}>`;
  }

  // Unparseable EMAIL_FROM (e.g., missing email address) -> safe fallback
  return fallback;
}

interface EmailDeliveryResult {
  delivered: boolean;
  provider?: 'smtp' | 'resend';
  mode?: 'preview';
  error?: string;
}

async function sendViaResend(params: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
}): Promise<{ ok: boolean; status: number; message: string }> {
  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
    }),
  });
  if (resp.ok) {
    return { ok: true, status: resp.status, message: '' };
  }
  const raw = await resp.text().catch(() => '');
  let parsedMsg = '';
  try {
    const obj = JSON.parse(raw) as { message?: unknown; error?: unknown };
    if (typeof obj.message === 'string') parsedMsg = obj.message;
    else if (typeof obj.error === 'string') parsedMsg = obj.error;
  } catch {
    parsedMsg = raw;
  }
  return {
    ok: false,
    status: resp.status,
    message: parsedMsg.replace(/\s+/g, ' ').trim().slice(0, 240),
  };
}

async function sendAppEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<EmailDeliveryResult> {
  const smtpUser = cleanEnv('SMTP_USER');
  const smtpPassRaw = cleanEnv('SMTP_PASS');
  const smtpHost = cleanEnv('SMTP_HOST') || 'smtp.gmail.com';
  const smtpPort = Number(cleanEnv('SMTP_PORT')) || 465;
  const resendApiKey = cleanEnv('RESEND_API_KEY');
  const configuredFrom = cleanEnv('EMAIL_FROM');

  // 1. Prefer SMTP (Gmail App Password / Custom SMTP) when configured — works for ANY recipient email
  if (smtpUser && smtpPassRaw) {
    const smtpPass =
      smtpHost.toLowerCase() === 'smtp.gmail.com'
        ? smtpPassRaw.replace(/\s+/g, '')
        : smtpPassRaw;
    const smtpDefaultFrom = `Angel Live <${smtpUser}>`;
    const smtpFrom =
      configuredFrom && !configuredFrom.toLowerCase().includes('resend.dev')
        ? normalizeEmailFrom(configuredFrom, smtpDefaultFrom)
        : smtpDefaultFrom;

    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
        connectionTimeout: 12000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });

      await transporter.sendMail({
        from: smtpFrom,
        to: params.to,
        subject: params.subject,
        html: params.html,
      });
      return { delivered: true, provider: 'smtp' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'SMTP delivery failed.';
      console.error('SMTP email delivery error:', msg);
      if (!resendApiKey) {
        return {
          delivered: false,
          error: `SMTP email failed (${msg.slice(0, 140)}). For Gmail, enable 2-Step Verification and use a 16-character Google App Password in SMTP_PASS.`,
        };
      }
      // Fall through to Resend if also configured
    }
  }

  // 2. Resend API delivery
  if (resendApiKey) {
    const defaultFrom = 'Angel Live <onboarding@resend.dev>';
    const primaryFrom = normalizeEmailFrom(configuredFrom, defaultFrom);

    try {
      let result = await sendViaResend({
        apiKey: resendApiKey,
        from: primaryFrom,
        to: params.to,
        subject: params.subject,
        html: params.html,
      });

      // If EMAIL_FROM was malformed (422) or used an unverified domain (403), retry once with onboarding@resend.dev
      const errLower = result.message.toLowerCase();
      if (
        !result.ok &&
        primaryFrom !== defaultFrom &&
        (result.status === 403 ||
          result.status === 422 ||
          errLower.includes('domain is not verified') ||
          errLower.includes('invalid `from`') ||
          errLower.includes('from field'))
      ) {
        result = await sendViaResend({
          apiKey: resendApiKey,
          from: defaultFrom,
          to: params.to,
          subject: params.subject,
          html: params.html,
        });
      }

      if (result.ok) {
        return { delivered: true, provider: 'resend' };
      }

      console.error('Resend OTP delivery error:', result.status, result.message);
      const lower = result.message.toLowerCase();
      if (lower.includes('only send testing emails to your own email')) {
        return {
          delivered: false,
          error:
            'Resend free mode (onboarding@resend.dev) can only email your own Resend account address. To send OTPs to any user, add SMTP_USER + SMTP_PASS (Gmail App Password) in Railway Variables, or verify your own domain in Resend.',
        };
      }
      if (result.status === 401 || lower.includes('api key is invalid')) {
        return {
          delivered: false,
          error:
            'Resend API key was rejected (401). Check RESEND_API_KEY in Railway Variables (no extra quotes/spaces) or switch to Gmail SMTP (SMTP_USER + SMTP_PASS).',
        };
      }
      if (lower.includes('domain is not verified')) {
        return {
          delivered: false,
          error:
            'Your EMAIL_FROM domain is not verified in Resend. Verify that domain in Resend, or set SMTP_USER + SMTP_PASS (Gmail App Password) in Railway Variables.',
        };
      }
      return {
        delivered: false,
        error: result.message
          ? `Email provider error: ${result.message}`
          : 'Could not deliver OTP email right now. Check your Railway email variables.',
      };
    } catch (err) {
      console.error('Resend network error:', err);
      return { delivered: false, error: 'Unable to reach email service. Please try again.' };
    }
  }

  // 3. Neither SMTP nor Resend is configured -> explicit preview mode
  return { delivered: false, mode: 'preview' };
}

// Load Firebase projectId from firebase-applet-config.json (or FIREBASE_PROJECT_ID env on Railway)
let firebaseProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
if (!firebaseProjectId) {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    firebaseProjectId = (raw.projectId || '').trim();
  } catch {
    firebaseProjectId = '';
  }
}

// Strict Origin Allowlist for Web + Capacitor Android WebView (no wildcard '*' on authenticated routes)
function normalizeOrigin(raw: string): string | null {
  const trimmed = raw
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim()
    .replace(/\/+$/, '');
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withScheme).origin;
  } catch {
    return null;
  }
}

function buildAllowedOrigins(): Set<string> {
  const allowed = new Set<string>([
    // Capacitor Android & iOS native WebView origins
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);

  const candidates = [
    cleanEnv('APP_URL'),
    cleanEnv('RAILWAY_PUBLIC_DOMAIN') ? `https://${cleanEnv('RAILWAY_PUBLIC_DOMAIN')}` : '',
    cleanEnv('RAILWAY_STATIC_URL') ? `https://${cleanEnv('RAILWAY_STATIC_URL')}` : '',
    ...cleanEnv('ALLOWED_ORIGINS').split(/[,\s]+/),
  ];

  for (const item of candidates) {
    const normalized = normalizeOrigin(item);
    if (normalized) allowed.add(normalized);
  }
  return allowed;
}

function isAllowedOrigin(reqOrigin: string, hostHeader: string): boolean {
  if (!reqOrigin) return false;
  if (ALLOWED_ORIGINS.has(reqOrigin)) return true;
  if (hostHeader) {
    const cleanHost = hostHeader.trim().toLowerCase();
    if (reqOrigin.toLowerCase() === `https://${cleanHost}` || reqOrigin.toLowerCase() === `http://${cleanHost}`) {
      return true;
    }
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(reqOrigin)) return true;
  if (/^(capacitor|ionic):\/\/localhost$/i.test(reqOrigin)) return true;
  return false;
}

const ALLOWED_ORIGINS = buildAllowedOrigins();

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
);

interface AuthedRequest extends Request {
  authUid?: string;
  authEmail?: string;
}

async function verifyFirebaseIdToken(token: string): Promise<{ uid: string; email: string } | null> {
  try {
    if (!token || !firebaseProjectId) return null;
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${firebaseProjectId}`,
      audience: firebaseProjectId,
    });
    const uid = typeof payload.sub === 'string' ? payload.sub : '';
    if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) return null;
    return {
      uid,
      email: typeof payload.email === 'string' ? payload.email : '',
    };
  } catch {
    return null;
  }
}

async function requireFirebaseAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization || '';
    const match = /^Bearer\s+([^\s]+)$/i.exec(authHeader);
    if (!match) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!firebaseProjectId) {
      res.status(503).json({ error: 'Firebase project configuration missing on server.' });
      return;
    }
    const verified = await verifyFirebaseIdToken(match[1]);
    if (!verified) {
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
      return;
    }
    req.authUid = verified.uid;
    req.authEmail = verified.email;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
  }
}

// ---------------------------------------------------------------------------
// Cloudflare R2 Configuration & Strict File Validation
// ---------------------------------------------------------------------------
const R2_ACCOUNT_ID = cleanEnv('R2_ACCOUNT_ID');
const R2_ACCESS_KEY_ID = cleanEnv('R2_ACCESS_KEY_ID');
const R2_SECRET_ACCESS_KEY = cleanEnv('R2_SECRET_ACCESS_KEY');
const R2_BUCKET_NAME = cleanEnv('R2_BUCKET_NAME');
const rawR2PublicUrl = cleanEnv('R2_PUBLIC_URL').replace(/\/+$/, '');
const R2_PUBLIC_URL =
  rawR2PublicUrl && !/^https?:\/\//i.test(rawR2PublicUrl)
    ? `https://${rawR2PublicUrl}`
    : rawR2PublicUrl;

const isR2Configured = Boolean(
  R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET_NAME && R2_PUBLIC_URL
);

const r2Client = isR2Configured
  ? new S3Client({
      region: 'auto',
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID,
        secretAccessKey: R2_SECRET_ACCESS_KEY,
      },
    })
  : null;

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/ogg': 'ogv',
  'video/3gpp': '3gp',
  'video/3gpp2': '3g2',
  'video/x-matroska': 'mkv',
  'video/x-m4v': 'm4v',
  'video/mp4v-es': 'mp4',
  'video/mpeg': 'mpg',
  'video/mp2t': 'ts',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/apng': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'application/x-svga': 'svga',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/webm': 'weba',
};

const MAX_VIDEO_BYTES = 150 * 1024 * 1024; // 150 MB
const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB

function sanitizeUploadFolder(raw: unknown): 'reels' | 'covers' | 'audio' | 'gifts' {
  if (raw === 'covers') return 'covers';
  if (raw === 'audio') return 'audio';
  if (raw === 'gifts') return 'gifts';
  return 'reels';
}

function buildSafeR2Key(
  uid: string,
  folder: 'reels' | 'covers' | 'audio' | 'gifts',
  mimeType: string
): string {
  const ext = ALLOWED_MIME_TO_EXT[mimeType] || 'bin';
  const nonce = crypto.randomBytes(8).toString('hex');
  return `${folder}/${uid}/${Date.now()}_${nonce}.${ext}`;
}

// ---------------------------------------------------------------------------
// Cloudflare Realtime SFU (Calls) & TURN Configuration
// ---------------------------------------------------------------------------
const CF_SFU_APP_ID = cleanEnv('CF_SFU_APP_ID') || cleanEnv('CLOUDFLARE_SFU_APP_ID');
const CF_SFU_API_TOKEN = cleanEnv('CF_SFU_API_TOKEN') || cleanEnv('CLOUDFLARE_SFU_API_TOKEN');
const CF_TURN_KEY_ID = cleanEnv('CF_TURN_KEY_ID') || cleanEnv('CLOUDFLARE_TURN_KEY_ID');
const CF_TURN_API_TOKEN = cleanEnv('CF_TURN_API_TOKEN') || cleanEnv('CLOUDFLARE_TURN_API_TOKEN');

const isSfuConfigured = Boolean(CF_SFU_APP_ID && CF_SFU_API_TOKEN);
const isTurnConfigured = Boolean(CF_TURN_KEY_ID && CF_TURN_API_TOKEN);

const SFU_BASE_URL = `https://rtc.live.cloudflare.com/v1/apps/${encodeURIComponent(CF_SFU_APP_ID)}`;
const SESSION_ID_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

// Server-side TURN ICE cache (TTL requested from Cloudflare is 24h; cache for 12h so /api/sfu/ice-servers replies in <5ms)
let cachedTurnIceServers: unknown[] | null = null;
let cachedTurnFetchedAt = 0;
const SERVER_TURN_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

async function proxyCloudflareSfu(
  method: 'POST' | 'PUT' | 'GET',
  endpointPath: string,
  payload?: unknown
): Promise<{ status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`${SFU_BASE_URL}${endpointPath}`, {
      method,
      headers: {
        Authorization: `Bearer ${CF_SFU_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: payload !== undefined ? JSON.stringify(payload) : undefined,
      signal: controller.signal,
    });
    const text = await response.text();
    let parsed: unknown = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { error: text || 'Unexpected Cloudflare SFU response.' };
    }
    return { status: response.status, data: parsed };
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeSdpBody(
  raw: unknown
): { type: 'offer' | 'answer'; sdp: string } | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as { type?: unknown; sdp?: unknown };
  if ((obj.type === 'offer' || obj.type === 'answer') && typeof obj.sdp === 'string' && obj.sdp.length <= 65536) {
    return { type: obj.type, sdp: obj.sdp };
  }
  return undefined;
}

function sanitizeTrackDescriptors(raw: unknown): Array<Record<string, unknown>> | undefined {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 32) return undefined;
  const clean: Array<Record<string, unknown>> = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const t = item as Record<string, unknown>;
    const location = t.location === 'remote' ? 'remote' : 'local';
    const trackName = typeof t.trackName === 'string' ? t.trackName.slice(0, 128) : '';
    if (!trackName) continue;
    if (location === 'local') {
      const mid = typeof t.mid === 'string' ? t.mid.slice(0, 32) : '';
      if (!mid) continue;
      clean.push({ location: 'local', mid, trackName });
    } else {
      const sessionId = typeof t.sessionId === 'string' ? t.sessionId.trim() : '';
      if (!SESSION_ID_REGEX.test(sessionId)) continue;
      clean.push({ location: 'remote', sessionId, trackName });
    }
  }
  return clean.length > 0 ? clean : undefined;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);

  // Strict CORS middleware for API routes (supports Railway Web, Cloudflare Custom Domains + Capacitor Android WebView)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (reqOrigin) {
      const hostHeader =
        typeof req.headers['x-forwarded-host'] === 'string' && req.headers['x-forwarded-host'].trim()
          ? req.headers['x-forwarded-host'].split(',')[0].trim()
          : typeof req.headers.host === 'string'
          ? req.headers.host
          : '';
      const isAllowed = isAllowedOrigin(reqOrigin, hostHeader);

      if (isAllowed) {
        res.setHeader('Access-Control-Allow-Origin', reqOrigin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Authorization, Content-Type, X-Upload-Folder, X-File-Name, X-Media-Type, Range'
        );
        res.setHeader('Access-Control-Max-Age', '86400');
      }

      if (req.method === 'OPTIONS') {
        res.status(isAllowed ? 204 : 403).end();
        return;
      }
    } else if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  const SERVER_BOOT_TIMESTAMP = new Date().toISOString();
  const readAppReleaseMetadata = (): {
    webVersion: string;
    androidVersion: string;
    androidVersionCode: number;
    playStoreUrl: string;
  } => {
    let webVersion = '1.3.0';
    let androidVersion = '1.3.0';
    let androidVersionCode = 4;
    try {
      const pkgPath = path.resolve(process.cwd(), 'package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
      if (typeof pkg.version === 'string' && pkg.version.trim()) {
        webVersion = pkg.version.trim();
        androidVersion = webVersion;
      }
    } catch {
      // Fallback to default version
    }
    try {
      const propsPath = path.resolve(process.cwd(), 'android', 'version.properties');
      if (fs.existsSync(propsPath)) {
        const raw = fs.readFileSync(propsPath, 'utf8');
        const nameMatch = raw.match(/^\s*VERSION_NAME\s*=\s*([^\r\n#]+)/m);
        const codeMatch = raw.match(/^\s*VERSION_CODE\s*=\s*(\d+)/m);
        if (nameMatch?.[1]?.trim()) androidVersion = nameMatch[1].trim();
        if (codeMatch?.[1]) {
          const parsedCode = Number.parseInt(codeMatch[1], 10);
          if (Number.isFinite(parsedCode) && parsedCode > 0) {
            androidVersionCode = parsedCode;
          }
        }
      }
    } catch {
      // Fallback to package.json version
    }
    return {
      webVersion,
      androidVersion,
      androidVersionCode,
      playStoreUrl: 'https://play.google.com/store/apps/details?id=com.angellive.app',
    };
  };

  // Railway Healthcheck Endpoint (unauthenticated, zero secrets exposed)
  app.get('/api/health', (_req: Request, res: Response) => {
    const emailProvider =
      cleanEnv('SMTP_USER') && cleanEnv('SMTP_PASS')
        ? 'smtp'
        : cleanEnv('RESEND_API_KEY')
        ? 'resend'
        : 'none';
    const release = readAppReleaseMetadata();
    res.status(200).json({
      status: 'ok',
      service: 'angel-live-backend',
      version: release.webVersion,
      emailProvider,
      timestamp: new Date().toISOString(),
    });
  });

  // Live App Version Endpoint (Web auto-update detection + Play Store metadata)
  app.get('/api/version', (_req: Request, res: Response) => {
    const release = readAppReleaseMetadata();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.status(200).json({
      ...release,
      buildTimestamp: SERVER_BOOT_TIMESTAMP,
    });
  });

  // JSON parser for standard API routes (skip binary upload routes)
  app.use((req, res, next) => {
    if (req.path === '/api/r2/upload' || req.path === '/api/gifts/media') return next();
    return express.json({ limit: '2mb' })(req, res, next);
  });

  // -------------------------------------------------------------------------
  // Readiness Status (Safe Booleans Only — Zero Secrets Exposed)
  // -------------------------------------------------------------------------
  app.get('/api/media/status', requireFirebaseAuth, (_req: AuthedRequest, res: Response) => {
    res.json({
      r2Configured: isR2Configured,
      sfuConfigured: isSfuConfigured,
      turnConfigured: isTurnConfigured,
    });
  });

  // -------------------------------------------------------------------------
  // Cloudflare R2 Storage Routes (Presigned Direct Upload + Server Proxy Upload)
  // -------------------------------------------------------------------------
  app.post('/api/r2/upload-url', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    if (!isR2Configured || !r2Client) {
      res.status(503).json({
        configured: false,
        error: 'Cloudflare R2 storage is not configured yet. Add R2 keys in Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as {
      contentType?: unknown;
      fileSize?: unknown;
      folder?: unknown;
    };
    const contentType = typeof body.contentType === 'string' ? body.contentType.split(';')[0].trim().toLowerCase() : '';
    const fileSize = typeof body.fileSize === 'number' ? body.fileSize : 0;
    const folder = sanitizeUploadFolder(body.folder);

    if (!ALLOWED_MIME_TO_EXT[contentType]) {
      res.status(400).json({
        error: `Unsupported media file type (${contentType || 'unknown'}). Please choose an MP4, MOV, WebM, 3GP, MKV, JPG, PNG, or WebP file.`,
      });
      return;
    }
    const maxBytes = contentType.startsWith('image/') ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
    if (fileSize <= 0 || fileSize > maxBytes) {
      res.status(400).json({
        error: `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))}MB).`,
      });
      return;
    }

    try {
      const key = buildSafeR2Key(req.authUid!, folder, contentType);
      const command = new PutObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: key,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      });
      const uploadUrl = await getSignedUrl(r2Client, command, { expiresIn: 600 });
      const publicUrl = `${R2_PUBLIC_URL}/${key}`;

      res.json({
        configured: true,
        key,
        uploadUrl,
        publicUrl,
      });
    } catch (error) {
      console.error('R2 presigned URL error:', error);
      res.status(500).json({ error: 'Failed to prepare R2 upload URL.' });
    }
  });

  app.post(
    '/api/r2/upload',
    requireFirebaseAuth,
    express.raw({
      type: ['video/*', 'image/*', 'audio/*', 'application/x-svga', 'application/octet-stream'],
      limit: '150mb',
    }),
    async (req: AuthedRequest, res: Response) => {
      if (!isR2Configured || !r2Client) {
        res.status(503).json({
          configured: false,
          error: 'Cloudflare R2 storage is not configured yet. Add R2 keys in Secrets.',
        });
        return;
      }

      const folder = sanitizeUploadFolder(req.headers['x-upload-folder']);
      let contentType = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (contentType === 'image/jpg') contentType = 'image/jpeg';
      if (contentType === 'video/m4v') contentType = 'video/x-m4v';
      if (contentType === 'application/octet-stream' || !contentType) {
        const hintType = String(req.headers['x-media-type'] || '').toLowerCase();
        contentType = hintType === 'image' ? 'image/jpeg' : 'video/mp4';
      }
      if (!ALLOWED_MIME_TO_EXT[contentType]) {
        res.status(400).json({
          error: `Unsupported media file type (${contentType || 'unknown'}) for R2 upload.`,
        });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty file payload.' });
        return;
      }
      const maxBytes = contentType.startsWith('image/') ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
      if (req.body.length > maxBytes) {
        res.status(413).json({
          error: `File exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))}MB).`,
        });
        return;
      }

      try {
        const key = buildSafeR2Key(req.authUid!, folder, contentType);
        await r2Client.send(
          new PutObjectCommand({
            Bucket: R2_BUCKET_NAME,
            Key: key,
            Body: req.body,
            ContentType: contentType,
            CacheControl: 'public, max-age=31536000, immutable',
          })
        );
        const publicUrl = `${R2_PUBLIC_URL}/${key}`;
        res.json({
          configured: true,
          key,
          publicUrl,
        });
      } catch (error) {
        console.error('R2 server upload error:', error);
        res.status(500).json({ error: 'Failed to upload media to Cloudflare R2.' });
      }
    }
  );

  // -------------------------------------------------------------------------
  // Persistent Server-Hosted Gift Media Storage (Cross-Device Fallback when R2 is not set)
  // -------------------------------------------------------------------------
  const SUPER_ADMIN_EMAILS = new Set([
    'saifkhokhar657@gmail.com',
    'pardaislive@gmail.com',
  ]);
  const uploadBaseDir = (process.env.UPLOAD_STORAGE_DIR || '').trim()
    ? path.resolve(process.env.UPLOAD_STORAGE_DIR!.trim())
    : path.resolve(process.cwd(), 'uploads');
  const GIFT_MEDIA_DIR = path.resolve(uploadBaseDir, 'gifts');
  try {
    fs.mkdirSync(GIFT_MEDIA_DIR, { recursive: true });
  } catch {
    // Directory creation retried on upload if needed
  }
  const GIFT_EXT_TO_MIME: Record<string, string> = {
    webm: 'video/webm',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    webp: 'image/webp',
    gif: 'image/gif',
    png: 'image/png',
    svga: 'application/x-svga',
  };
  const SAFE_GIFT_FILE_REGEX = /^[a-zA-Z0-9_-]{8,96}\.(webm|mp4|mov|webp|gif|png|svga)$/;

  app.post(
    '/api/gifts/media',
    requireFirebaseAuth,
    express.raw({
      type: Object.keys(ALLOWED_MIME_TO_EXT),
      limit: '26mb',
    }),
    async (req: AuthedRequest, res: Response) => {
      const email = (req.authEmail || '').trim().toLowerCase();
      if (!SUPER_ADMIN_EMAILS.has(email)) {
        res.status(403).json({ error: 'Only Super Admins can upload gift media.' });
        return;
      }

      const contentType = String(req.headers['content-type'] || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const ext = ALLOWED_MIME_TO_EXT[contentType];
      if (!ext || !GIFT_EXT_TO_MIME[ext]) {
        res.status(400).json({ error: 'Unsupported gift media format.' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Empty gift media file.' });
        return;
      }
      if (req.body.length > 25 * 1024 * 1024) {
        res.status(413).json({ error: 'Gift animation exceeds 25MB limit.' });
        return;
      }

      try {
        fs.mkdirSync(GIFT_MEDIA_DIR, { recursive: true });
        const fileName = `gift_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
        const filePath = path.join(GIFT_MEDIA_DIR, fileName);
        await fs.promises.writeFile(filePath, req.body);
        res.json({
          uploaded: true,
          fileName,
          publicUrl: `/api/gifts/media/${fileName}`,
        });
      } catch (error) {
        console.error('Server gift media save error:', error);
        res.status(500).json({ error: 'Failed to store gift animation on server.' });
      }
    }
  );

  app.get('/api/gifts/media/:fileName', (req: Request, res: Response) => {
    const fileName = String(req.params.fileName || '');
    if (!SAFE_GIFT_FILE_REGEX.test(fileName)) {
      res.status(400).json({ error: 'Invalid gift media filename.' });
      return;
    }
    const filePath = path.join(GIFT_MEDIA_DIR, fileName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Gift media not found.' });
      return;
    }

    const ext = fileName.split('.').pop()?.toLowerCase() || '';
    const mime = GIFT_EXT_TO_MIME[ext] || 'application/octet-stream';
    const stat = fs.statSync(filePath);
    const totalSize = stat.size;
    const range = req.headers.range;

    res.setHeader('Content-Type', mime);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = Math.max(0, parseInt(parts[0], 10) || 0);
      const end = parts[1] ? Math.min(totalSize - 1, parseInt(parts[1], 10)) : totalSize - 1;
      if (start >= totalSize || end < start) {
        res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
        return;
      }
      const chunkSize = end - start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(chunkSize));
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(totalSize));
    fs.createReadStream(filePath).pipe(res);
  });

  // -------------------------------------------------------------------------
  // Cloudflare Realtime SFU (Calls) & TURN ICE Routes
  // -------------------------------------------------------------------------
  app.get('/api/sfu/ice-servers', requireFirebaseAuth, async (_req: AuthedRequest, res: Response) => {
    const fallbackIceServers = [
      { urls: ['stun:stun.cloudflare.com:3478'] },
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ];

    if (!isTurnConfigured) {
      res.json({ iceServers: fallbackIceServers, turnConfigured: false });
      return;
    }

    if (cachedTurnIceServers && Date.now() - cachedTurnFetchedAt < SERVER_TURN_CACHE_TTL_MS) {
      res.json({ iceServers: [...cachedTurnIceServers, ...fallbackIceServers], turnConfigured: true });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    try {
      const turnRes = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(
          CF_TURN_KEY_ID
        )}/credentials/generate-ice-servers`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${CF_TURN_API_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ttl: 86400 }),
          signal: controller.signal,
        }
      );
      if (!turnRes.ok) {
        console.warn('Cloudflare TURN credential request failed:', turnRes.status);
        res.json({ iceServers: fallbackIceServers, turnConfigured: false });
        return;
      }
      const data = (await turnRes.json()) as { iceServers?: unknown };
      const list = Array.isArray(data.iceServers)
        ? data.iceServers
        : data.iceServers
        ? [data.iceServers]
        : [];
      if (list.length > 0) {
        cachedTurnIceServers = list;
        cachedTurnFetchedAt = Date.now();
        res.json({ iceServers: [...list, ...fallbackIceServers], turnConfigured: true });
        return;
      }
      res.json({ iceServers: fallbackIceServers, turnConfigured: false });
    } catch (err) {
      console.warn('Cloudflare TURN fetch error:', err instanceof Error ? err.message : err);
      res.json({ iceServers: fallbackIceServers, turnConfigured: false });
    } finally {
      clearTimeout(timer);
    }
  });

  app.post('/api/sfu/sessions/new', requireFirebaseAuth, async (req: AuthedRequest, res: Response) => {
    if (!isSfuConfigured) {
      res.status(503).json({
        configured: false,
        error: 'Cloudflare SFU is not configured yet. Add CF_SFU_APP_ID and CF_SFU_API_TOKEN in Secrets.',
      });
      return;
    }

    const body = (req.body || {}) as { sessionDescription?: unknown };
    const sessionDescription = sanitizeSdpBody(body.sessionDescription);
    const payload = sessionDescription ? { sessionDescription } : undefined;

    try {
      const result = await proxyCloudflareSfu('POST', '/sessions/new', payload);
      res.status(result.status).json(result.data);
    } catch (error) {
      console.error('CF SFU sessions/new error:', error);
      res.status(502).json({ error: 'Unable to reach Cloudflare SFU service.' });
    }
  });

  app.post(
    '/api/sfu/sessions/:sessionId/tracks/new',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!isSfuConfigured) {
        res.status(503).json({ configured: false, error: 'Cloudflare SFU not configured.' });
        return;
      }
      const sessionId = String(req.params.sessionId || '');
      if (!SESSION_ID_REGEX.test(sessionId)) {
        res.status(400).json({ error: 'Invalid SFU session ID.' });
        return;
      }

      const body = (req.body || {}) as {
        sessionDescription?: unknown;
        tracks?: unknown;
      };
      const tracks = sanitizeTrackDescriptors(body.tracks);
      if (!tracks) {
        res.status(400).json({ error: 'Valid track descriptors are required.' });
        return;
      }
      const sessionDescription = sanitizeSdpBody(body.sessionDescription);
      const payload = sessionDescription ? { sessionDescription, tracks } : { tracks };

      try {
        const result = await proxyCloudflareSfu(
          'POST',
          `/sessions/${encodeURIComponent(sessionId)}/tracks/new`,
          payload
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        console.error('CF SFU tracks/new error:', error);
        res.status(502).json({ error: 'Unable to publish or subscribe SFU tracks.' });
      }
    }
  );

  app.put(
    '/api/sfu/sessions/:sessionId/renegotiate',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!isSfuConfigured) {
        res.status(503).json({ configured: false, error: 'Cloudflare SFU not configured.' });
        return;
      }
      const sessionId = String(req.params.sessionId || '');
      if (!SESSION_ID_REGEX.test(sessionId)) {
        res.status(400).json({ error: 'Invalid SFU session ID.' });
        return;
      }

      const body = (req.body || {}) as { sessionDescription?: unknown };
      const sessionDescription = sanitizeSdpBody(body.sessionDescription);
      if (!sessionDescription) {
        res.status(400).json({ error: 'Valid SDP sessionDescription is required.' });
        return;
      }

      try {
        const result = await proxyCloudflareSfu(
          'PUT',
          `/sessions/${encodeURIComponent(sessionId)}/renegotiate`,
          { sessionDescription }
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        console.error('CF SFU renegotiate error:', error);
        res.status(502).json({ error: 'SFU renegotiation failed.' });
      }
    }
  );

  app.put(
    '/api/sfu/sessions/:sessionId/tracks/close',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!isSfuConfigured) {
        res.status(503).json({ configured: false, error: 'Cloudflare SFU not configured.' });
        return;
      }
      const sessionId = String(req.params.sessionId || '');
      if (!SESSION_ID_REGEX.test(sessionId)) {
        res.status(400).json({ error: 'Invalid SFU session ID.' });
        return;
      }

      const body = (req.body || {}) as {
        tracks?: unknown;
        sessionDescription?: unknown;
        force?: unknown;
      };
      const rawTracks = Array.isArray(body.tracks) ? body.tracks : [];
      const tracks = rawTracks
        .filter((t): t is { mid: string } => Boolean(t && typeof (t as { mid?: unknown }).mid === 'string'))
        .slice(0, 32)
        .map((t) => ({ mid: t.mid.slice(0, 32) }));

      if (tracks.length === 0) {
        res.status(400).json({ error: 'At least one track mid is required.' });
        return;
      }

      const sessionDescription = sanitizeSdpBody(body.sessionDescription);
      const payload: Record<string, unknown> = {
        tracks,
        force: Boolean(body.force),
      };
      if (sessionDescription) payload.sessionDescription = sessionDescription;

      try {
        const result = await proxyCloudflareSfu(
          'PUT',
          `/sessions/${encodeURIComponent(sessionId)}/tracks/close`,
          payload
        );
        res.status(result.status).json(result.data);
      } catch (error) {
        console.error('CF SFU tracks/close error:', error);
        res.status(502).json({ error: 'Failed to close SFU track.' });
      }
    }
  );

  // -------------------------------------------------------------------------
  // Account Deletion 15-Day Email Recovery Verification Code Endpoint
  // -------------------------------------------------------------------------
  app.post(
    '/api/account/send-recovery-code',
    requireFirebaseAuth,
    async (req: AuthedRequest, res: Response) => {
      const email = stripAngelLiveAuthAlias(req.authEmail || '');
      if (!email || !SIMPLE_EMAIL_REGEX.test(email)) {
        res.status(400).json({ error: 'No verified email address is attached to this account.' });
        return;
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const codeHash = crypto.createHash('sha256').update(code).digest('hex');
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

      const html = `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#130D24;color:#ffffff;border-radius:16px"><h2 style="color:#F5C451;margin-top:0">Angel Live Account Recovery</h2><p>Use this 6-digit verification code within 15 minutes to cancel scheduled deletion and reactivate your account:</p><div style="font-size:32px;font-weight:800;letter-spacing:8px;color:#F5C451;background:#1F1638;padding:16px;text-align:center;border-radius:12px;margin:20px 0">${code}</div><p style="font-size:12px;color:#A89EC2">If you did not request this code, you can safely ignore this email.</p></div>`;
      const delivery = await sendAppEmail({
        to: email,
        subject: 'Angel Live Account Recovery Verification Code',
        html,
      });

      if (delivery.delivered) {
        res.json({
          sent: true,
          deliveryMode: 'email',
          email,
          codeHash,
          expiresAt,
        });
        return;
      }

      if (delivery.mode !== 'preview') {
        res.status(502).json({
          error: delivery.error || 'Could not deliver recovery code email right now.',
        });
        return;
      }

      // Preview / unconfigured-email fallback so the 6-digit code recovery flow works end-to-end
      res.json({
        sent: true,
        deliveryMode: 'preview',
        email,
        codeHash,
        expiresAt,
        previewCode: code,
      });
    }
  );

  // -------------------------------------------------------------------------
  // Email OTP Verification Routes (Signup & Forgot Password)
  // -------------------------------------------------------------------------
  const OTP_SIGNING_KEY =
    (process.env.OTP_SIGNING_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
  const OTP_RESEND_COOLDOWN_MS = 30 * 1000; // 30 seconds
  const OTP_MAX_ATTEMPTS = 5;
  const OTP_MAX_ENTRIES = 5000;

  interface OtpEntry {
    email: string;
    purpose: 'signup' | 'reset';
    codeHmac: string;
    expiresAt: number;
    lastSentAt: number;
    sentCount: number;
    windowStart: number;
    attempts: number;
  }

  const otpStore = new Map<string, OtpEntry>();
  const otpIpRateMap = new Map<string, { count: number; windowStart: number }>();

  const computeOtpHmac = (email: string, purpose: 'signup' | 'reset', code: string): string =>
    crypto
      .createHmac('sha256', OTP_SIGNING_KEY)
      .update(`${purpose}:${email}:${code}`)
      .digest('hex');

  const pruneOtpMaps = (now: number) => {
    if (otpStore.size > OTP_MAX_ENTRIES) {
      for (const [k, v] of otpStore.entries()) {
        if (v.expiresAt <= now) otpStore.delete(k);
      }
    }
    if (otpIpRateMap.size > OTP_MAX_ENTRIES) {
      for (const [k, v] of otpIpRateMap.entries()) {
        if (now - v.windowStart > 10 * 60 * 1000) otpIpRateMap.delete(k);
      }
    }
  };

  app.post('/api/auth/send-otp', async (req: Request, res: Response) => {
    const body = (req.body || {}) as { email?: unknown; purpose?: unknown };
    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const purpose = body.purpose === 'reset' ? 'reset' : body.purpose === 'signup' ? 'signup' : null;

    if (!rawEmail || rawEmail.length > 160 || !EMAIL_REGEX.test(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!purpose) {
      res.status(400).json({ error: 'Invalid OTP verification purpose.' });
      return;
    }

    const now = Date.now();
    pruneOtpMaps(now);

    // Per-IP rate limit (max 15 OTP sends per 10 minutes)
    const clientIp = req.ip || 'unknown';
    const ipState = otpIpRateMap.get(clientIp);
    if (ipState && now - ipState.windowStart < 10 * 60 * 1000) {
      if (ipState.count >= 15) {
        res.status(429).json({ error: 'Too many OTP requests. Please wait a few minutes and try again.' });
        return;
      }
      ipState.count += 1;
    } else {
      otpIpRateMap.set(clientIp, { count: 1, windowStart: now });
    }

    // Per-email cooldown & 15-min window cap
    const storeKey = `${purpose}:${rawEmail}`;
    const existing = otpStore.get(storeKey);
    if (existing) {
      const waitMs = OTP_RESEND_COOLDOWN_MS - (now - existing.lastSentAt);
      if (waitMs > 0) {
        res.status(429).json({
          error: `Please wait ${Math.ceil(waitMs / 1000)} seconds before requesting a new OTP.`,
        });
        return;
      }
      if (now - existing.windowStart < 15 * 60 * 1000 && existing.sentCount >= 5) {
        res.status(429).json({
          error: 'Too many OTP codes sent to this email. Please wait 15 minutes and try again.',
        });
        return;
      }
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const codeHmac = computeOtpHmac(rawEmail, purpose, code);
    const expiresAt = now + OTP_TTL_MS;

    const subject =
      purpose === 'signup'
        ? 'Angel Live — Your Email Verification OTP'
        : 'Angel Live — Password Reset Verification OTP';
    const heading =
      purpose === 'signup' ? 'Verify Your Email Address' : 'Password Reset Verification';
    const subtext =
      purpose === 'signup'
        ? 'Enter this 6-digit verification code in Angel Live to verify your email and finish setting up your account:'
        : 'Enter this 6-digit verification code in Angel Live to confirm your identity and reset your password:';
    const html = `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#130D24;color:#ffffff;border-radius:16px"><h2 style="color:#F5C451;margin-top:0">${heading}</h2><p style="font-size:14px;color:#E4DDF5">${subtext}</p><div style="font-size:34px;font-weight:800;letter-spacing:10px;color:#F5C451;background:#1F1638;padding:18px;text-align:center;border-radius:12px;margin:20px 0">${code}</div><p style="font-size:12px;color:#A89EC2">This code expires in 10 minutes. If you did not request it, you can ignore this email.</p></div>`;

    const delivery = await sendAppEmail({
      to: rawEmail,
      subject,
      html,
    });

    if (!delivery.delivered && delivery.mode !== 'preview') {
      res.status(502).json({
        error: delivery.error || 'Could not deliver OTP email right now.',
      });
      return;
    }

    otpStore.set(storeKey, {
      email: rawEmail,
      purpose,
      codeHmac,
      expiresAt,
      lastSentAt: now,
      sentCount:
        existing && now - existing.windowStart < 15 * 60 * 1000 ? existing.sentCount + 1 : 1,
      windowStart:
        existing && now - existing.windowStart < 15 * 60 * 1000 ? existing.windowStart : now,
      attempts: 0,
    });

    if (delivery.delivered) {
      res.json({
        sent: true,
        deliveryMode: 'email',
        email: rawEmail,
        expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      });
      return;
    }

    // Preview fallback ONLY when neither SMTP nor Resend is configured yet
    res.json({
      sent: true,
      deliveryMode: 'preview',
      email: rawEmail,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      previewCode: code,
    });
  });

  app.post('/api/auth/verify-otp', (req: Request, res: Response) => {
    const body = (req.body || {}) as { email?: unknown; code?: unknown; purpose?: unknown };
    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const purpose = body.purpose === 'reset' ? 'reset' : body.purpose === 'signup' ? 'signup' : null;

    if (!rawEmail || !EMAIL_REGEX.test(rawEmail) || !purpose) {
      res.status(400).json({ error: 'Invalid verification request.' });
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ error: 'Please enter the 6-digit numeric OTP code.' });
      return;
    }

    const storeKey = `${purpose}:${rawEmail}`;
    const entry = otpStore.get(storeKey);
    const now = Date.now();

    if (!entry || entry.expiresAt <= now) {
      otpStore.delete(storeKey);
      res.status(400).json({ error: 'OTP expired or not found. Please request a new code.' });
      return;
    }

    if (entry.attempts >= OTP_MAX_ATTEMPTS) {
      otpStore.delete(storeKey);
      res.status(429).json({ error: 'Too many incorrect attempts. Please request a new OTP.' });
      return;
    }

    const candidateHmac = computeOtpHmac(rawEmail, purpose, code);
    const expectedBuf = Buffer.from(entry.codeHmac, 'hex');
    const actualBuf = Buffer.from(candidateHmac, 'hex');
    const matched =
      expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!matched) {
      entry.attempts += 1;
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - entry.attempts);
      if (remaining === 0) {
        otpStore.delete(storeKey);
        res.status(429).json({ error: 'Too many incorrect attempts. Please request a new OTP.' });
        return;
      }
      res.status(400).json({
        error: `Incorrect OTP code. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`,
      });
      return;
    }

    // Consume OTP on success (single-use)
    otpStore.delete(storeKey);

    const issuedAt = now;
    const tokenPayload = `${purpose}:${rawEmail}:${issuedAt}`;
    const signature = crypto
      .createHmac('sha256', OTP_SIGNING_KEY)
      .update(tokenPayload)
      .digest('hex');

    res.json({
      verified: true,
      email: rawEmail,
      purpose,
      verificationToken: `${issuedAt}.${signature}`,
    });
  });

  // -------------------------------------------------------------------------
  // Vite Dev Middleware or Static Production Bundle
  // -------------------------------------------------------------------------
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    // HMR/WebSockets are disabled in middleware dev preview; serve a full-featured
    // /@vite/client shim (CSS injection + no-op HMR context) without opening a WebSocket.
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`).forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const data = {};
  return {
    data,
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== "." && url[0] !== "/")) return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return \`\${pathname}?\${queryToInject}\${search ? "&" + search.slice(1) : ""}\${hash || ""}\`;
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    if (fs.existsSync(distIndexPath)) {
      app.use(
        express.static(distDir, {
          setHeaders(res, filePath) {
            if (filePath.endsWith('.webmanifest')) {
              res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
              res.setHeader('Cache-Control', 'no-cache');
            } else if (filePath.endsWith('sw.js')) {
              res.setHeader('Service-Worker-Allowed', '/');
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        })
      );
      app.get('*', (req, res) => {
        if (req.path.startsWith('/api/')) {
          res.status(404).json({ error: 'API route not found.' });
          return;
        }
        res.sendFile(distIndexPath);
      });
    } else {
      app.get('/', (_req, res) => {
        res.json({ status: 'ok', service: 'angel-live-backend' });
      });
    }
  }

  // Return JSON for Express body-parser / payload-too-large errors on /api routes
  app.use('/api', (err: { status?: number; type?: string; message?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      res.status(413).json({
        error: 'File exceeds maximum upload size (150MB for videos, 15MB for images).',
      });
      return;
    }
    const status = typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    res.status(status).json({
      error: err?.message || 'Unexpected server error while processing your request.',
    });
  });

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Angel Live server listening on http://0.0.0.0:${PORT}`);
  });

  const realtimeWss = attachRealtimeWebSocketServer(server, verifyFirebaseIdToken);

  const gracefulShutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down Angel Live server cleanly...`);
    try {
      realtimeWss.close();
    } catch {
      // Ignore WebSocket shutdown errors
    }
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}

void startServer();
