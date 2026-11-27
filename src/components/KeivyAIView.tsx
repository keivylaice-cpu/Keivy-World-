import React, { useRef, useState } from 'react';
import {
  ExternalLink,
  Globe,
  Image as ImageIcon,
  Mic,
  MicOff,
  PenTool,
  Send,
  Sparkles,
  SquarePen,
  Video,
  Volume2,
} from 'lucide-react';
import { apiFetchJson, friendlyFetchError, getAuthHeader } from '../lib/keivyService';
import type { PublicProfile } from '../types/keivy';

type AIMode = 'assistant' | 'video_ideas' | 'copywriter' | 'creator_coach' | 'image_gen';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  sources?: Array<{ uri: string; title: string }>;
  imageUrl?: string;
}

interface KeivyAIViewProps {
  profile: PublicProfile;
  onUseInComposer: (text: string) => void;
}

export const KeivyAIView: React.FC<KeivyAIViewProps> = ({ profile, onUseInComposer }) => {
  const [mode, setMode] = useState<AIMode>('assistant');
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [autoSpeakMale, setAutoSpeakMale] = useState(true);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      text: `Olá ${profile.displayName}. Sou a Keivy AI, o teu assistente pessoal com voz masculina no KEIVY WORLD. Podes enviar-me a tua própria ideia de vídeo para eu aceitar, avaliar e estruturar em roteiro, ou pedir-me novas ideias de vídeo, textos e pesquisa na Internet.`,
    },
  ]);
  const [loading, setLoading] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const [imageRatio, setImageRatio] = useState<'1:1' | '16:9' | '9:16'>('1:1');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const speakWithMaleVoice = async (msgId: string, text: string) => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    setSpeakingId(msgId);
    try {
      const headers = await getAuthHeader();
      const { ok, data } = await apiFetchJson<{ audioBase64?: string; mimeType?: string }>(
        '/api/ai/tts',
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        }
      );
      if (ok && data.audioBase64) {
        const audio = new Audio(`data:${data.mimeType ?? 'audio/wav'};base64,${data.audioBase64}`);
        activeAudioRef.current = audio;
        audio.onended = () => setSpeakingId(null);
        audio.onerror = () => setSpeakingId(null);
        await audio.play();
        return;
      }
      throw new Error('TTS server unavailable');
    } catch {
      // Clean browser speech synthesis fallback selecting male Portuguese voice when available
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text.replace(/[*#_`]/g, '').slice(0, 700));
        utter.lang = 'pt-PT';
        utter.pitch = 0.85;
        utter.rate = 1.0;
        const voices = window.speechSynthesis.getVoices();
        const ptVoice = voices.find((v) => v.lang.toLowerCase().startsWith('pt'));
        if (ptVoice) utter.voice = ptVoice;
        utter.onend = () => setSpeakingId(null);
        utter.onerror = () => setSpeakingId(null);
        window.speechSynthesis.speak(utter);
      } else {
        setSpeakingId(null);
      }
    }
  };

  const sendPrompt = async (promptText: string, overrideMode?: AIMode) => {
    const clean = promptText.trim();
    if (!clean || loading) return;
    const activeMode = overrideMode ?? mode;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: clean,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const headers = await getAuthHeader();

      if (activeMode === 'image_gen') {
        const { data } = await apiFetchJson<{
          available?: boolean;
          imageDataUrl?: string;
          message?: string;
        }>(
          '/api/ai/image',
          {
            method: 'POST',
            headers: { ...headers, 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: clean, aspectRatio: imageRatio }),
          },
          45000
        );
        const replyMsg: ChatMessage = {
          id: `m_${Date.now()}`,
          role: 'model',
          text: data.available
            ? 'Imagem gerada com sucesso pela Keivy AI.'
            : data.message ?? data.error ?? 'Serviço de geração de imagens indisponível neste momento.',
          imageUrl: data.available ? data.imageDataUrl : undefined,
        };
        setMessages((prev) => [...prev, replyMsg]);
        setLoading(false);
        return;
      }

      const history = messages
        .filter((m) => m.id !== 'welcome')
        .slice(-8)
        .map((m) => ({ role: m.role, text: m.text }));

      const { ok, data } = await apiFetchJson<{
        reply?: string;
        sources?: Array<{ uri: string; title: string }>;
      }>(
        '/api/ai/chat',
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: clean,
            history,
            mode: activeMode,
            useWebSearch,
            userName: profile.displayName,
            userCountry: profile.country,
          }),
        },
        35000
      );

      if (!ok) {
        throw new Error(data.error ?? 'Erro ao obter resposta da Keivy AI.');
      }

      const replyText = data.reply ?? 'Sem resposta.';
      const modelMsg: ChatMessage = {
        id: `m_${Date.now()}`,
        role: 'model',
        text: replyText,
        sources: data.sources,
      };
      setMessages((prev) => [...prev, modelMsg]);

      if (autoSpeakMale) {
        void speakWithMaleVoice(modelMsg.id, replyText);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'model',
          text: friendlyFetchError(err, 'Erro de comunicação com o servidor.'),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoiceCommand = async () => {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }

    setVoiceStatus(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceStatus('Microfone não suportado neste navegador.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        if (blob.size < 200) {
          setVoiceStatus('Comando de voz demasiado curto.');
          return;
        }
        setVoiceStatus('A transcrever comando de voz...');
        try {
          const buffer = await blob.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          let binary = '';
          for (let i = 0; i < bytes.byteLength; i++) {
            binary += String.fromCharCode(bytes[i]);
          }
          const audioBase64 = btoa(binary);

          const headers = await getAuthHeader();
          const { ok, data } = await apiFetchJson<{ transcript?: string }>(
            '/api/ai/transcribe',
            {
              method: 'POST',
              headers: { ...headers, 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioBase64, mimeType }),
            },
            30000
          );
          if (!ok || !data.transcript) {
            throw new Error(data.error ?? 'Não foi possível compreender o áudio.');
          }
          setVoiceStatus(null);
          await sendPrompt(data.transcript);
        } catch (err) {
          setVoiceStatus(friendlyFetchError(err, 'Erro na transcrição de voz.'));
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setVoiceStatus('A ouvir o teu comando... Toca novamente para enviar.');
    } catch {
      setVoiceStatus('Permissão de microfone negada ou indisponível.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Tool Header & Mode Switcher */}
      <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-white">Keivy AI — Assistente Pessoal</h2>
            <p className="text-xs text-slate-400">
              Voz masculina ativa · Pesquisa web autorizada · Criação para criadores e empresas
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setUseWebSearch((v) => !v)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition-colors ${
                useWebSearch
                  ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                  : 'bg-[#05060A] border-white/10 text-slate-400'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Pesquisa Web: {useWebSearch ? 'Ativa' : 'Desligada'}</span>
            </button>

            <button
              type="button"
              onClick={() => setAutoSpeakMale((v) => !v)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 border transition-colors ${
                autoSpeakMale
                  ? 'bg-purple-600/20 border-purple-500 text-purple-300'
                  : 'bg-[#05060A] border-white/10 text-slate-400'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Voz Masculina: {autoSpeakMale ? 'Auto' : 'Manual'}</span>
            </button>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              { id: 'assistant', label: 'Conversar', icon: Sparkles },
              { id: 'video_ideas', label: 'Ideias de Vídeo', icon: Video },
              { id: 'copywriter', label: 'Escrever Textos', icon: PenTool },
              { id: 'creator_coach', label: 'Estratégia', icon: Globe },
              { id: 'image_gen', label: 'Gerar Imagens', icon: ImageIcon },
            ] as Array<{ id: AIMode; label: string; icon: React.ComponentType<{ className?: string }> }>
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  mode === item.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#05060A] text-slate-400 hover:text-white border border-white/10'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {mode === 'image_gen' ? (
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <span>Proporção:</span>
            {(['1:1', '16:9', '9:16'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setImageRatio(r)}
                className={`px-2.5 py-1 rounded-lg font-mono ${
                  imageRatio === r ? 'bg-purple-600 text-white' : 'bg-[#05060A] border border-white/10 text-slate-400'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setMode('video_ideas');
                void sendPrompt(
                  'Dá-me 5 ideias de vídeo criativas e originais para publicar hoje no KEIVY WORLD, com gancho de 3 segundos e hashtags.',
                  'video_ideas'
                );
              }}
              className="min-h-[34px] px-3 py-1 rounded-xl bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-xs font-medium text-blue-200 transition-colors disabled:opacity-50"
            >
              Dar 5 Ideias de Vídeo
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setMode('video_ideas');
                setInput('Tenho esta ideia de vídeo para aceitares e melhorares: ');
                setTimeout(() => inputRef.current?.focus(), 0);
              }}
              className="min-h-[34px] px-3 py-1 rounded-xl bg-purple-600/15 hover:bg-purple-600/25 border border-purple-500/30 text-xs font-medium text-purple-200 transition-colors disabled:opacity-50"
            >
              Enviar Minha Ideia de Vídeo
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setMode('video_ideas');
                void sendPrompt(
                  'Cria um roteiro completo de vídeo curto (30 segundos) com gancho forte nos primeiros 3 segundos, cenas e legenda pronta.',
                  'video_ideas'
                );
              }}
              className="min-h-[34px] px-3 py-1 rounded-xl bg-[#05060A] hover:bg-white/5 border border-white/10 text-xs font-medium text-slate-300 transition-colors disabled:opacity-50"
            >
              Roteiro Curto (30s)
            </button>
          </div>
        )}
      </div>

      {/* Conversation Canvas */}
      <div className="rounded-2xl bg-[#0F131F] border border-white/10 p-4 sm:p-5 space-y-4">
        <div className="space-y-4 max-h-[460px] overflow-y-auto pr-1">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] sm:max-w-[80%] rounded-2xl p-4 space-y-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'bg-[#05060A] border border-white/10 text-slate-200'
                }`}
              >
                <p className="whitespace-pre-wrap">{msg.text}</p>

                {msg.imageUrl && (
                  <img
                    src={msg.imageUrl}
                    alt="Imagem gerada pela Keivy AI"
                    referrerPolicy="no-referrer"
                    className="rounded-xl max-h-80 object-cover border border-white/10"
                  />
                )}

                {msg.sources && msg.sources.length > 0 && (
                  <div className="pt-2 border-t border-white/10 space-y-1.5">
                    <p className="text-xs text-slate-400 font-medium">Fontes Web Verificadas:</p>
                    <div className="flex flex-col gap-1">
                      {msg.sources.slice(0, 4).map((src, i) => (
                        <a
                          key={`${src.uri}_${i}`}
                          href={src.uri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-blue-400 hover:underline flex items-center gap-1 truncate"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{src.title}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {msg.role === 'model' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => speakWithMaleVoice(msg.id, msg.text)}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-300 flex items-center gap-1.5 transition-colors"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-purple-400" />
                      <span>{speakingId === msg.id ? 'A reproduzir...' : 'Ouvir (Voz Masculina)'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onUseInComposer(msg.text)}
                      className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-blue-300 flex items-center gap-1.5 transition-colors"
                    >
                      <SquarePen className="w-3.5 h-3.5" />
                      <span>Usar na Publicação</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="text-xs text-slate-400 px-2">Keivy AI está a processar o teu pedido...</div>
          )}
        </div>

        {voiceStatus && (
          <div className="rounded-xl bg-purple-950/40 border border-purple-500/30 px-3.5 py-2 text-xs text-purple-200">
            {voiceStatus}
          </div>
        )}

        {/* Input & Voice Command Button */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="flex items-center gap-2 pt-2 border-t border-white/10"
        >
          <button
            type="button"
            onClick={toggleVoiceCommand}
            aria-label="Comando de voz"
            className={`min-h-[46px] min-w-[46px] rounded-xl flex items-center justify-center transition-all shrink-0 ${
              recording
                ? 'bg-red-600 text-white'
                : 'bg-purple-600/20 border border-purple-500/40 text-purple-300 hover:bg-purple-600/30'
            }`}
          >
            {recording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              mode === 'image_gen'
                ? 'Descreve a imagem que queres gerar...'
                : mode === 'video_ideas'
                ? 'Envia a tua ideia de vídeo para a IA aceitar e melhorar, ou pede novas ideias...'
                : 'Escreve, envia uma ideia de vídeo ou usa o botão de voz...'
            }
            className="flex-1 min-h-[46px] rounded-xl bg-[#05060A] border border-white/10 px-4 text-sm text-white focus:outline-none focus:border-blue-500"
          />

          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Enviar para Keivy AI"
            className="min-h-[46px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-50 shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Enviar</span>
          </button>
        </form>
      </div>
    </div>
  );
};
