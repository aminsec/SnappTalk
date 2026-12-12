import { getConversationId } from './chatHelpers';

// Pure builders and list transforms for chat messages.
// Kept free of React state and refs so the send and fetch flows stay easy to follow.

export const buildOptimisticTextMessage = ({
  optimisticId,
  conversationId,
  senderId,
  content,
  replyTo,
}: {
  optimisticId: string;
  conversationId: any;
  senderId: any;
  content: string;
  replyTo: any;
}) => ({
  _id: optimisticId,
  id: optimisticId,
  client_id: optimisticId,
  conversation_id: conversationId,
  sender: senderId,
  type: 'text',
  content,
  created_at: new Date().toISOString(),
  edited: false,
  reply_to: replyTo,
  status: 'pending',
  seen: false,
});

// Resolves display metadata for a media message, preferring explicit values,
// then the picked file, then the message already in the list.
export const resolveMediaMeta = ({
  file,
  fileName,
  mimeType,
  fileSize,
  existingMessage,
  backendType,
}: {
  file?: File;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  existingMessage: any;
  backendType: string;
}) => ({
  resolvedFileName:
    fileName || file?.name || existingMessage?.file_name || `${backendType || 'media'}`,
  resolvedMimeType: mimeType || file?.type || existingMessage?.mime_type || '',
  resolvedFileSize: fileSize ?? file?.size ?? existingMessage?.file_size ?? 0,
});

export const buildOptimisticMediaMessage = ({
  existingMessage,
  optimisticId,
  conversationId,
  senderId,
  backendType,
  caption,
  replyTo,
  previewUrl,
  resolvedFileName,
  resolvedMimeType,
  resolvedFileSize,
}: {
  existingMessage: any;
  optimisticId: string;
  conversationId: any;
  senderId: any;
  backendType: string;
  caption?: string;
  replyTo: any;
  previewUrl?: string;
  resolvedFileName: string;
  resolvedMimeType: string;
  resolvedFileSize: number;
}) => ({
  ...existingMessage,
  _id: optimisticId,
  id: optimisticId,
  client_id: optimisticId,
  conversation_id: existingMessage?.conversation_id || conversationId,
  sender: senderId,
  type: backendType,
  content: caption ?? existingMessage?.content ?? '',
  created_at: existingMessage?.created_at || new Date().toISOString(),
  edited: false,
  reply_to: replyTo,
  local_preview: previewUrl,
  file_name: resolvedFileName,
  mime_type: resolvedMimeType,
  file_size: resolvedFileSize,
  status: 'pending',
  seen: false,
});

// Oldest-first ordering by timestamp. Returns a new array.
export const sortMessagesByDate = (messages: any[]) =>
  [...messages].sort((a, b) => {
    const dateA = new Date(a.created_at || a.when || a.timestamp || 0);
    const dateB = new Date(b.created_at || b.when || b.timestamp || 0);
    return dateA.getTime() - dateB.getTime();
  });

// Placeholder shown when a conversation has no stored messages but its chat
// list entry carries a last message.
export const buildFallbackMessage = ({
  conversationId,
  lastMessage,
  text,
}: {
  conversationId: any;
  lastMessage: any;
  text: string;
}) => ({
  _id: `fallback-${conversationId}`,
  id: `fallback-${conversationId}`,
  conversation_id: conversationId,
  sender: lastMessage.sender || '',
  type: lastMessage.type || 'text',
  content: text,
  created_at: lastMessage.when || lastMessage.created_at || new Date().toISOString(),
  edited: false,
});

// From a fetched page, the messages not already present (by id) in the list.
export const selectNewOlderMessages = (fetched: any[], existing: any[], getId: (m: any) => any) => {
  const existingIds = new Set(existing.map((msg) => getId(msg)?.toString()).filter(Boolean));
  return fetched.filter((msg) => {
    const id = getId(msg)?.toString();
    return id && !existingIds.has(id);
  });
};

// Prepends older messages, skipping any that arrived since the caller checked.
export const prependOlderMessages = (prev: any[], older: any[], getId: (m: any) => any) => {
  const ids = new Set(prev.map((msg) => getId(msg)?.toString()).filter(Boolean));
  const fresh = older.filter((msg) => !ids.has(getId(msg)?.toString()));
  return fresh.length ? [...fresh, ...prev] : prev;
};

// Moves a conversation to the top of the list and sets its last message to
// the message just sent. Returns the same array when the conversation is absent.
export const moveChatToTopWithMessage = (
  contacts: any[],
  conversationIdStr: string,
  {
    content,
    username,
    when,
    messageId,
    senderId,
  }: { content: string; username?: string; when: string; messageId: string; senderId: any }
) => {
  const next = [...contacts];
  const idx = next.findIndex((c) => getConversationId(c)?.toString() === conversationIdStr);
  if (idx === -1) return contacts;

  const chat = next[idx];
  next[idx] = {
    ...chat,
    last_message: {
      content,
      type: 'text',
      sender: username || chat?.last_message?.sender || '',
      when,
      message_id: messageId,
      sender_id: senderId,
    },
  };

  const [moved] = next.splice(idx, 1);
  next.unshift(moved);
  return next;
};
