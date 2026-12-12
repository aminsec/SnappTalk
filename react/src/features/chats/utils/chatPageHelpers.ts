import { getConversationId, getMessageId } from './chatHelpers';

export const reconcileMessages = (prev: any[], next: any[]) => {
  if (!prev.length) return next;
  const prevById = new Map(prev.map((m) => [getMessageId(m)?.toString(), m]));
  return next.map((m) => {
    const old = prevById.get(getMessageId(m)?.toString());
    if (!old) return m;
    const same =
      old.content === m.content &&
      old.edited === m.edited &&
      old.seen === m.seen &&
      old.type === m.type &&
      old.attachment_key === m.attachment_key &&
      JSON.stringify(old.reply_to ?? null) === JSON.stringify(m.reply_to ?? null);
    return same ? old : m;
  });
};

export const getClampedMenuPos = (x: number, y: number, width = 180, height = 200) => {
  if (typeof window === 'undefined') return { left: x, top: y };
  const maxX = window.innerWidth - width - 12;
  const maxY = window.innerHeight - height - 12;
  return {
    left: Math.max(12, Math.min(x, maxX)),
    top: Math.max(12, Math.min(y, maxY)),
  };
};

// Tab membership. Shared by the tab lists and the tab unread totals so the
// number on a tab always matches the conversations listed under it.
export const isPersonalTabChat = (chat) => chat?.type === 'pv' && chat?.contact_info;
export const isGroupTabChat = (chat) => chat?.type === 'group' || !chat?.contact_info;

// Unread messages for one conversation. Same formula as the row badge.
export const getChatUnreadCount = (chat, localUnreadCounts) => {
  const chatIdStr = getConversationId(chat)?.toString();
  const serverUnread = chat?.unread_messages_count ?? chat?.unread_count ?? 0;
  return Math.max(localUnreadCounts[chatIdStr] ?? 0, serverUnread);
};
