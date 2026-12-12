import { useMemo } from 'react';
import { getConversationId, getMessageId } from '../../../utils/chatHelpers';

export function useActiveConversation({
  conversationAliasRef,
  messages,
  messagesConversationId,
  selectedChat,
}: any) {
  const activeChatId = getConversationId(selectedChat);

  const activeChatIdStr = activeChatId?.toString();

  const messagesConversationIdStr = messagesConversationId?.toString();

  const resolvedActiveId = activeChatIdStr
    ? (conversationAliasRef.current.get(activeChatIdStr) || activeChatIdStr)
    : null;

  const resolvedMessagesId = messagesConversationIdStr
    ? (conversationAliasRef.current.get(messagesConversationIdStr) || messagesConversationIdStr)
    : null;

  const shouldRenderMessages = resolvedActiveId && resolvedMessagesId && resolvedActiveId === resolvedMessagesId;

  const visibleMessages = shouldRenderMessages ? messages : [];

  const messagesById = useMemo(() => {
    const byId = new Map<string, any>();
    messages.forEach((message) => {
      const id = getMessageId(message)?.toString();
      if (id) byId.set(id, message);
    });
    return byId;
  }, [messages]);

  return { messagesById, visibleMessages };
}
