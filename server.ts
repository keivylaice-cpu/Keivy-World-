import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { KEIVY_VIDEO_CATALOG } from './src/data/keivyVideoCatalog.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const FOUNDER_EMAIL = 'keivylaice@gmail.com';
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');
const DATA_DIR = path.resolve(__dirname, 'data');
const FOUNDER_HASH_FILE = path.resolve(DATA_DIR, 'founder_code_hash.json');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const FOUNDER_SESSION_SECRET =
  process.env.FOUNDER_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const founderVerifyAttempts = new Map<string, { count: number; resetAt: number }>();

function isFounderUser(user?: { email: string; emailVerified: boolean }): boolean {
  return Boolean(user && user.emailVerified && user.email.toLowerCase() === FOUNDER_EMAIL);
}

function verifyConstantTimeStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function issueFounderSessionToken(uid: string): string {
  const exp = Date.now() + 2 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ uid, exp })).toString('base64url');
  const sig = crypto
    .createHmac('sha256', FOUNDER_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyFounderSessionToken(token: string, uid: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', FOUNDER_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (!verifyConstantTimeStrings(sig, expectedSig)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      uid?: string;
      exp?: number;
    };
    return parsed.uid === uid && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

interface FirebaseClientConfig {
  apiKey: string;
  projectId: string;
}

function loadFirebaseConfig(): FirebaseClientConfig {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  const raw = fs.readFileSync(cfgPath, 'utf-8');
  return JSON.parse(raw) as FirebaseClientConfig;
}

const firebaseConfig = loadFirebaseConfig();

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada no servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

async function verifyFirebaseToken(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Autenticação necessária para aceder a este recurso.' });
      return;
    }
    const idToken = header.slice('Bearer '.length).trim();
    if (!idToken || idToken.length > 8192) {
      res.status(401).json({ error: 'Token de sessão inválido.' });
      return;
    }

    const lookupUrl = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const verifyRes = await fetch(lookupUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      signal: AbortSignal.timeout(10000),
    });

    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Sessão expirada ou inválida. Inicia sessão novamente.' });
      return;
    }

    const data = (await verifyRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) {
      res.status(401).json({ error: 'Conta não verificada.' });
      return;
    }

    req.authUser = {
      uid: user.localId,
      email: user.email ?? '',
      emailVerified: Boolean(user.emailVerified),
    };
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(401).json({ error: 'Falha ao validar a autenticação.' });
  }
}

const ALLOWED_MEDIA_MIME: Record<string, { ext: string; type: 'photo' | 'video' }> = {
  'image/jpeg': { ext: '.jpg', type: 'photo' },
  'image/jpg': { ext: '.jpg', type: 'photo' },
  'image/png': { ext: '.png', type: 'photo' },
  'image/webp': { ext: '.webp', type: 'photo' },
  'image/gif': { ext: '.gif', type: 'photo' },
  'video/mp4': { ext: '.mp4', type: 'video' },
  'video/quicktime': { ext: '.mp4', type: 'video' },
  'video/webm': { ext: '.webm', type: 'video' },
};

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  // Clean CORS & preflight headers for API routes (supports installed PWA / same-origin / Cloud Run)
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, x-founder-token');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    }
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Serve uploaded media safely with nosniff header
  app.use(
    '/uploads',
    (_req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      next();
    },
    express.static(UPLOADS_DIR, { dotfiles: 'deny', index: false, maxAge: '7d' })
  );

  // Media upload route (raw binary body up to 45MB)
  app.post(
    '/api/media/upload',
    verifyFirebaseToken,
    express.raw({ type: ['image/*', 'video/*'], limit: '45mb' }),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const contentType = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
        const spec = ALLOWED_MEDIA_MIME[contentType];
        if (!spec) {
          res.status(400).json({ error: 'Formato não suportado. Usa JPG, PNG, WEBP, GIF, MP4 ou WEBM.' });
          return;
        }
        const buf = req.body;
        if (!Buffer.isBuffer(buf) || buf.length === 0) {
          res.status(400).json({ error: 'Ficheiro vazio ou inválido.' });
          return;
        }
        if (spec.type === 'photo' && buf.length > 10 * 1024 * 1024) {
          res.status(400).json({ error: 'As fotografias não podem exceder 10 MB.' });
          return;
        }

        const filename = `${crypto.randomUUID()}${spec.ext}`;
        const resolvedPath = path.resolve(UPLOADS_DIR, filename);
        if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
          res.status(400).json({ error: 'Caminho de ficheiro inválido.' });
          return;
        }

        fs.writeFileSync(resolvedPath, buf);
        res.status(201).json({
          url: `/uploads/${filename}`,
          mediaType: spec.type,
          sizeBytes: buf.length,
        });
      } catch (err) {
        console.error('Media upload error:', err);
        res.status(500).json({ error: 'Erro ao guardar o ficheiro multimédia.' });
      }
    }
  );

  // JSON middleware for API routes
  app.use('/api', express.json({ limit: '8mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      platform: 'KEIVY WORLD',
      company: 'Keivy DC Tech',
      version: '2.0.0',
      catalogVideosCount: KEIVY_VIDEO_CATALOG.length,
    });
  });

  app.get('/api/videos', (req: Request, res: Response) => {
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const offset = Math.max(0, Number(req.query.offset) || 0);
    const limit = Math.min(300, Math.max(1, Number(req.query.limit) || 24));

    const filtered = KEIVY_VIDEO_CATALOG.filter((v) => {
      if (category && category !== 'Todas' && v.category !== category) return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        v.authorName.toLowerCase().includes(q)
      );
    });

    res.json({
      total: filtered.length,
      catalogTotal: KEIVY_VIDEO_CATALOG.length,
      videos: filtered.slice(offset, offset + limit),
    });
  });

  app.get('/api/payments/status', verifyFirebaseToken, (_req: AuthenticatedRequest, res: Response) => {
    res.json({
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
      paypalConfigured: Boolean(process.env.PAYPAL_CLIENT_ID),
      aiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // Private Founder Panel — Access Code Gate (Keivy DC)
  app.get('/api/founder/gate-status', verifyFirebaseToken, (req: AuthenticatedRequest, res: Response) => {
    if (!req.authUser || !isFounderUser(req.authUser)) {
      res.status(403).json({ error: 'Acesso exclusivo à conta verificada do Fundador.' });
      return;
    }
    const envCode = process.env.FOUNDER_ACCESS_CODE?.trim() ?? '';
    const hasClaimed = fs.existsSync(FOUNDER_HASH_FILE);
    const mode = envCode ? 'env' : hasClaimed ? 'claimed' : 'unclaimed';
    const token = String(req.headers['x-founder-token'] ?? '');
    const unlocked = token ? verifyFounderSessionToken(token, req.authUser.uid) : false;
    res.json({ mode, unlocked });
  });

  app.post('/api/founder/claim-code', verifyFirebaseToken, (req: AuthenticatedRequest, res: Response) => {
    if (!req.authUser || !isFounderUser(req.authUser)) {
      res.status(403).json({ error: 'Acesso exclusivo à conta verificada do Fundador.' });
      return;
    }
    if (process.env.FOUNDER_ACCESS_CODE?.trim() || fs.existsSync(FOUNDER_HASH_FILE)) {
      res.status(409).json({ error: 'O código do Fundador já foi configurado.' });
      return;
    }
    const { code } = req.body as { code?: string };
    const cleanCode = typeof code === 'string' ? code.trim() : '';
    if (cleanCode.length < 4 || cleanCode.length > 64) {
      res.status(400).json({ error: 'O código secreto deve ter entre 4 e 64 caracteres.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(cleanCode, salt, 64).toString('hex');
    try {
      fs.writeFileSync(
        FOUNDER_HASH_FILE,
        JSON.stringify({
          salt,
          hash,
          claimedBy: req.authUser.uid,
          claimedAt: new Date().toISOString(),
        }),
        { flag: 'wx' }
      );
    } catch {
      res.status(409).json({ error: 'O código do Fundador já foi configurado.' });
      return;
    }

    const founderToken = issueFounderSessionToken(req.authUser.uid);
    res.status(201).json({ unlocked: true, founderToken });
  });

  app.post('/api/founder/verify-code', verifyFirebaseToken, (req: AuthenticatedRequest, res: Response) => {
    if (!req.authUser || !isFounderUser(req.authUser)) {
      res.status(403).json({ error: 'Acesso exclusivo à conta verificada do Fundador.' });
      return;
    }

    const now = Date.now();
    const record = founderVerifyAttempts.get(req.authUser.uid);
    if (record && record.resetAt > now && record.count >= 5) {
      res.status(429).json({ error: 'Demasiadas tentativas. Aguarda alguns minutos antes de tentar novamente.' });
      return;
    }

    const { code } = req.body as { code?: string };
    const cleanCode = typeof code === 'string' ? code.trim() : '';
    if (!cleanCode || cleanCode.length > 64) {
      res.status(400).json({ error: 'Indica o código secreto do Fundador.' });
      return;
    }

    let valid = false;
    const envCode = process.env.FOUNDER_ACCESS_CODE?.trim() ?? '';
    if (envCode) {
      valid = verifyConstantTimeStrings(cleanCode, envCode);
    } else if (fs.existsSync(FOUNDER_HASH_FILE)) {
      try {
        const stored = JSON.parse(fs.readFileSync(FOUNDER_HASH_FILE, 'utf-8')) as {
          salt?: string;
          hash?: string;
        };
        if (stored.salt && stored.hash) {
          const derived = crypto.scryptSync(cleanCode, stored.salt, 64);
          const expected = Buffer.from(stored.hash, 'hex');
          if (derived.length === expected.length) {
            valid = crypto.timingSafeEqual(derived, expected);
          }
        }
      } catch {
        valid = false;
      }
    } else {
      res.status(400).json({ error: 'Código ainda não configurado.' });
      return;
    }

    if (!valid) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      founderVerifyAttempts.set(req.authUser.uid, {
        count: nextCount,
        resetAt: record && record.resetAt > now ? record.resetAt : now + 5 * 60 * 1000,
      });
      res.status(401).json({ error: 'Código secreto incorreto.' });
      return;
    }

    founderVerifyAttempts.delete(req.authUser.uid);
    const founderToken = issueFounderSessionToken(req.authUser.uid);
    res.json({ unlocked: true, founderToken });
  });

  // Keivy AI — Chat, Creator Assistant & Authorized Web Search
  app.post('/api/ai/chat', verifyFirebaseToken, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { message, history, mode, useWebSearch, userName, userCountry } = req.body as {
        message?: string;
        history?: Array<{ role: 'user' | 'model'; text: string }>;
        mode?: 'assistant' | 'video_ideas' | 'copywriter' | 'creator_coach';
        useWebSearch?: boolean;
        userName?: string;
        userCountry?: string;
      };

      if (!message || typeof message !== 'string' || message.trim().length === 0 || message.length > 4000) {
        res.status(400).json({ error: 'Mensagem inválida ou demasiado longa.' });
        return;
      }

      const ai = getGeminiClient();

      const modeInstructions: Record<string, string> = {
        assistant:
          'Responde de forma clara, direta, útil e profissional como o assistente pessoal oficial da plataforma KEIVY WORLD (fundada por Keivy DC, Keivy DC Tech). Quando o utilizador enviar uma ideia de vídeo, aceita-a com entusiasmo, aperfeiçoa o conceito e sugere melhorias práticas; quando pedir ideias, sugere ideias originais de vídeo.',
        video_ideas:
          'Aceita qualquer ideia de vídeo enviada pelo utilizador (avalie pontos fortes, aperfeiçoe e estruture em: Conceito Aceite, Gancho 0-3s, Roteiro por cenas, Sugestão visual, Legenda pronta e Hashtags internacionais). Quando o utilizador pedir inspiração ou novas sugestões, gera 5 ideias de vídeo criativas e originais adaptadas ao perfil e país.',
        copywriter:
          'Escreve textos cativantes, legendas prontas para publicar, descrições de negócios e chamadas à ação elegantes para criadores e empresas.',
        creator_coach:
          'Ajuda o criador a desenvolver os seus conteúdos (incluindo Shorts verticais e vídeos longos), melhorar retenção, construir comunidade saudável e preparar-se para cumprir os critérios gratuitos e transparentes do programa Keivy Money (maioridade, seguidores, visualizações e verificação da conta), sem promessas irreais.',
      };

      const systemInstruction = [
        'Tu és a Keivy AI, a inteligência artificial oficial integrada na rede social internacional KEIVY WORLD (Keivy DC Tech, fundada por Keivy DC).',
        'Comunica em Português por padrão (ou no idioma em que o utilizador falar).',
        'Slogan da plataforma: "A tua criatividade. O teu mundo. As tuas oportunidades."',
        'Aceitas ideias de vídeo e Shorts dos utilizadores para as melhorar e estruturar, e também crias novas ideias originais sempre que pedido. Qualquer utilizador com conta pode publicar os seus vídeos em Shorts.',
        'Sobre monetização no KEIVY WORLD: a monetização é GRATUITA e alcançada ao cumprir os critérios transparentes de elegibilidade (maioridade legal, mínimo de seguidores e visualizações reais, aprovação administrativa e carteira verificada), sem necessidade de pagar para monetizar.',
        'Sobre pacotes mensais opcionais (validade de 1 mês via M-Pesa 851005546 para quem quiser impulsionar): Pacote Free (Grátis - versão gratuita completa), Pacote Iniciante (60 MZN/mês), Pacote Médio (120 MZN/mês) e Pacote Máximo (200 MZN/mês). Quem não quiser comprar pode usar normalmente a versão gratuita. Nunca inventes receitas financeiras garantidas.',
        userName ? `Utilizador atual: ${String(userName).slice(0, 60)}` : '',
        userCountry ? `País do utilizador: ${String(userCountry).slice(0, 60)}` : '',
        modeInstructions[mode ?? 'assistant'] ?? modeInstructions.assistant,
      ]
        .filter(Boolean)
        .join('\n');

      const formattedHistory = Array.isArray(history)
        ? history
            .slice(-10)
            .filter((item) => item && (item.role === 'user' || item.role === 'model') && typeof item.text === 'string')
            .map((item) => ({
              role: item.role,
              parts: [{ text: item.text.slice(0, 2000) }],
            }))
        : [];

      const contents = [
        ...formattedHistory,
        { role: 'user' as const, parts: [{ text: message.trim() }] },
      ];

      const config: {
        systemInstruction: string;
        tools?: Array<{ googleSearch: Record<string, never> }>;
      } = {
        systemInstruction,
      };

      if (useWebSearch) {
        config.tools = [{ googleSearch: {} }];
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config,
      });

      const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const sources = groundingChunks
        .map((chunk) => chunk.web)
        .filter((web): web is { uri: string; title?: string } => Boolean(web?.uri))
        .map((web) => ({
          uri: web.uri,
          title: web.title ?? web.uri,
        }));

      res.json({
        reply: response.text ?? 'Não foi possível gerar resposta neste momento.',
        sources,
      });
    } catch (err) {
      console.error('Keivy AI chat error:', err);
      const msg = err instanceof Error ? err.message : 'Erro ao comunicar com a Keivy AI.';
      res.status(502).json({ error: msg });
    }
  });

  // Keivy AI — Male Voice Text-to-Speech
  app.post('/api/ai/tts', verifyFirebaseToken, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { text } = req.body as { text?: string };
      if (!text || typeof text !== 'string' || text.trim().length === 0) {
        res.status(400).json({ error: 'Texto em falta para leitura por voz.' });
        return;
      }

      const cleanText = text.replace(/[*#_`]/g, '').trim().slice(0, 1200);
      const ai = getGeminiClient();

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: 'Voz masculina confiante, clara, calma e natural em português',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Fenrir' },
            },
          },
        },
      });

      const audioBase64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioBase64) {
        res.status(502).json({ error: 'Serviço de voz não devolveu áudio.' });
        return;
      }

      res.json({ audioBase64, mimeType: 'audio/wav' });
    } catch (err) {
      console.error('Keivy AI TTS error:', err);
      const msg = err instanceof Error ? err.message : 'Erro na síntese de voz.';
      res.status(502).json({ error: msg });
    }
  });

  // Keivy AI — Voice Command Transcription
  app.post('/api/ai/transcribe', verifyFirebaseToken, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { audioBase64, mimeType } = req.body as { audioBase64?: string; mimeType?: string };
      if (!audioBase64 || typeof audioBase64 !== 'string' || audioBase64.length > 8_000_000) {
        res.status(400).json({ error: 'Áudio inválido ou demasiado longo.' });
        return;
      }

      const allowedAudio = ['audio/webm', 'audio/mp4', 'audio/wav', 'audio/mp3', 'audio/mpeg', 'audio/ogg'];
      const cleanMime = String(mimeType ?? 'audio/webm').split(';')[0].trim().toLowerCase();
      if (!allowedAudio.includes(cleanMime)) {
        res.status(400).json({ error: 'Formato de áudio não suportado.' });
        return;
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            { inlineData: { mimeType: cleanMime, data: audioBase64 } },
            { text: 'Transcreve exatamente o que foi dito neste comando de voz em português.' },
          ],
        },
      });

      res.json({ transcript: (response.text ?? '').trim() });
    } catch (err) {
      console.error('Keivy AI transcribe error:', err);
      const msg = err instanceof Error ? err.message : 'Erro ao transcrever comando de voz.';
      res.status(502).json({ error: msg });
    }
  });

  // Keivy AI — Image Generation (available when billing-enabled API key is attached)
  app.post('/api/ai/image', verifyFirebaseToken, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { prompt, aspectRatio } = req.body as { prompt?: string; aspectRatio?: string };
      if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 3 || prompt.length > 800) {
        res.status(400).json({ error: 'Descreve a imagem que pretendes gerar (3 a 800 caracteres).' });
        return;
      }

      const validRatios = ['1:1', '3:4', '4:3', '9:16', '16:9'];
      const ratio = validRatios.includes(aspectRatio ?? '') ? aspectRatio : '1:1';
      const ai = getGeminiClient();

      const response = await ai.models.generateContent({
        model: 'gemini-3.1-flash-lite-image',
        contents: {
          parts: [{ text: prompt.trim() }],
        },
        config: {
          imageConfig: {
            aspectRatio: ratio,
          },
        },
      });

      for (const part of response.candidates?.[0]?.content?.parts ?? []) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType ?? 'image/png';
          res.json({
            available: true,
            imageDataUrl: `data:${mime};base64,${part.inlineData.data}`,
          });
          return;
        }
      }

      res.json({
        available: false,
        message: 'O modelo não devolveu imagem para este pedido.',
      });
    } catch (err) {
      console.error('Keivy AI image error:', err);
      res.json({
        available: false,
        message:
          'A geração de imagens por IA requer uma chave de API com faturação ativa nas Definições > Secrets. As restantes ferramentas da Keivy AI continuam operacionais.',
      });
    }
  });

  // Return JSON 404 for unknown /api routes instead of falling back to HTML
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Endpoint da API não encontrado.' });
  });

  // Ensure API errors always return JSON (never HTML stack traces)
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('API middleware error:', err);
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: number }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message = err instanceof Error ? err.message : 'Erro interno do servidor.';
    res.status(status).json({ error: message });
  });

  // Vite dev middleware or static production build
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
        fallthrough: false,
      })
    );
    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1h',
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('manifest.json') || filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          } else if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('*', (req: Request, res: Response) => {
      // Never return index.html for missing JS/CSS/image files (prevents MIME mismatch white screens)
      if (path.extname(req.path)) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KEIVY WORLD server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start KEIVY WORLD server:', err);
  process.exit(1);
});
