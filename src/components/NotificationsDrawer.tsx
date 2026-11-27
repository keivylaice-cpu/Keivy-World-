import React from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { Bell, CheckCheck, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { AppNotification } from '../types/keivy';

interface NotificationsDrawerProps {
  open: boolean;
  notifications: AppNotification[];
  onClose: () => void;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  notifications,
  onClose,
}) => {
  if (!open) return null;

  const markAsRead = async (id: string) => {
    try {
      await updateDoc(doc(db, 'notifications', id), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
    }
  };

  const markAllRead = async () => {
    const unread = notifications.filter((n) => !n.read);
    await Promise.all(unread.map((n) => markAsRead(n.id)));
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#0F131F] border-l border-white/10 h-full flex flex-col p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Bell className="w-5 h-5 text-blue-400" />
            <h3 className="text-base font-semibold text-white">Notificações</h3>
          </div>
          <div className="flex items-center gap-2">
            {notifications.some((n) => !n.read) && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Ler tudo</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar notificações"
              className="p-2 rounded-lg text-slate-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2.5">
          {notifications.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-10">
              Sem notificações neste momento.
            </p>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => !n.read && markAsRead(n.id)}
                className={`w-full text-left rounded-xl p-3.5 border transition-colors ${
                  n.read
                    ? 'bg-[#05060A] border-white/5 text-slate-400'
                    : 'bg-blue-950/30 border-blue-500/30 text-white'
                }`}
              >
                <div className="text-xs font-semibold">{n.title}</div>
                <p className="text-xs text-slate-300 mt-1">{n.body}</p>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
