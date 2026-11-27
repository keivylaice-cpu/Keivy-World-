import React, { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { MessageSquare, Send, UserPlus } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sendPrivateMessage } from '../lib/keivyService';
import {
  BLUEPRINT_LIMITS,
  type Conversation,
  type DirectMessage,
  type PublicProfile,
} from '../types/keivy';

interface MessagesViewProps {
  profile: PublicProfile;
  profiles: PublicProfile[];
  conversations: Conversation[];
  initialRecipient: PublicProfile | null;
  onClearInitialRecipient: () => void;
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  profile,
  profiles,
  conversations,
  initialRecipient,
  onClearInitialRecipient,
}) => {
  const [selectedRecipient, setSelectedRecipient] = useState<PublicProfile | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (initialRecipient) {
      setSelectedRecipient(initialRecipient);
      onClearInitialRecipient();
    }
  }, [initialRecipient, onClearInitialRecipient]);

  const activeConversationId = useMemo(() => {
    if (!selectedRecipient) return null;
    const sorted = [profile.uid, selectedRecipient.uid].sort();
    return `${sorted[0]}_${sorted[1]}`;
  }, [profile.uid, selectedRecipient]);

  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      return;
    }

    const q = query(
      collection(db, 'conversations', activeConversationId, 'messages'),
      orderBy('createdAt', 'asc')
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as DirectMessage));
      },
      (err) => {
        console.warn(`Erro ao carregar mensagens da conversa ${activeConversationId}:`, err);
      }
    );

    return () => unsub();
  }, [activeConversationId]);

  const otherUsers = useMemo(
    () => profiles.filter((p) => p.uid !== profile.uid),
    [profiles, profile.uid]
  );

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRecipient || !text.trim() || sending) return;
    setSending(true);
    try {
      await sendPrivateMessage({
        senderId: profile.uid,
        senderName: profile.displayName,
        recipientId: selectedRecipient.uid,
        recipientName: selectedRecipient.displayName,
        text: text.trim(),
      });
      setText('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left Conversations & Contacts List */}
      <aside className="lg:col-span-4 rounded-2xl bg-[#0F131F] border border-white/10 p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Mensagens Privadas</h2>
          <span className="text-xs text-slate-400 font-mono tabular-nums">
            {conversations.length}
          </span>
        </div>

        {conversations.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs text-slate-500">Conversas recentes</p>
            {conversations.map((conv) => {
              const otherId =
                conv.participantA === profile.uid ? conv.participantB : conv.participantA;
              const otherName =
                conv.participantA === profile.uid ? conv.participantBName : conv.participantAName;
              const otherProfile = profiles.find((p) => p.uid === otherId) ?? {
                ...profile,
                uid: otherId,
                displayName: otherName,
                handle: otherName.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
              };
              const isActive = selectedRecipient?.uid === otherId;

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedRecipient(otherProfile)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    isActive
                      ? 'bg-blue-600/20 border-blue-500/40'
                      : 'bg-[#05060A] border-white/10 hover:bg-white/5'
                  }`}
                >
                  <div className="text-sm font-medium text-white truncate">{otherName}</div>
                  <div className="text-xs text-slate-400 truncate mt-0.5">{conv.lastMessage}</div>
                </button>
              );
            })}
          </div>
        )}

        <div className="space-y-2 pt-2 border-t border-white/10">
          <p className="text-xs text-slate-500">Iniciar conversa com utilizador</p>
          {otherUsers.length === 0 ? (
            <p className="text-xs text-slate-500 py-2">
              Ainda não há outros utilizadores registados para conversar.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {otherUsers.map((u) => (
                <button
                  key={u.uid}
                  type="button"
                  onClick={() => setSelectedRecipient(u)}
                  className="w-full flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#05060A] hover:bg-white/5 border border-white/10 text-left"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={u.avatarUrl || '/src/assets/images/keivy_brand_emblem_1795685428879.jpg'}
                      alt={u.displayName}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">{u.displayName}</div>
                      <div className="text-[11px] text-slate-400 truncate">@{u.handle}</div>
                    </div>
                  </div>
                  <UserPlus className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* Right Chat Thread */}
      <section className="lg:col-span-8 rounded-2xl bg-[#0F131F] border border-white/10 p-4 sm:p-5 flex flex-col min-h-[460px]">
        {!selectedRecipient ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <MessageSquare className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-white">Seleciona uma conversa</h3>
            <p className="text-xs text-slate-400 max-w-sm">
              Comunica em tempo real com outros criadores, amigos e páginas empresariais no KEIVY WORLD.
            </p>
          </div>
        ) : (
          <>
            <div className="pb-3 border-b border-white/10 flex items-center gap-3">
              <img
                src={
                  selectedRecipient.avatarUrl ||
                  '/src/assets/images/keivy_brand_emblem_1795685428879.jpg'
                }
                alt={selectedRecipient.displayName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover"
              />
              <div>
                <h3 className="text-sm font-semibold text-white">
                  {selectedRecipient.displayName}
                </h3>
                <p className="text-xs text-slate-400">@{selectedRecipient.handle}</p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-3 max-h-[380px]">
              {messages.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  Envia a primeira mensagem para iniciar esta conversa.
                </p>
              ) : (
                messages.map((m) => {
                  const isMine = m.senderId === profile.uid;
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${
                          isMine
                            ? 'bg-blue-600 text-white'
                            : 'bg-[#05060A] border border-white/10 text-slate-200'
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{m.text}</p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSend}
              className="pt-3 border-t border-white/10 flex items-center gap-2"
            >
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.MESSAGE_MAX}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={`Mensagem para ${selectedRecipient.displayName}...`}
                className="flex-1 min-h-[44px] rounded-xl bg-[#05060A] border border-white/10 px-4 text-sm text-white focus:outline-none focus:border-blue-500"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold flex items-center gap-2 disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>Enviar</span>
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
};
