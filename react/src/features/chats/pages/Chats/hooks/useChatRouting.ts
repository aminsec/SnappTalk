import { useEffect } from 'react';
import { SOCKET_EVENTS } from '@/shared/state/socketEvents';
import { getConversationId } from '../../../utils/chatHelpers';

export function useChatRouting({
  activeConversationIdRef,
  contacts,
  conversationAliasRef,
  conversationMessagesCacheRef,
  fetchContactStatus,
  hasFetchedContactsRef,
  hasLoadedContacts,
  isInitialLoadRef,
  navigate,
  pendingMessagesRef,
  pendingRouteIdRef,
  routeConversationId,
  selectedChatIdStr,
  selectedChatRef,
  setContacts,
  setHasLoadedContacts,
  setIsLoadingMessages,
  setIsMobileChatOpen,
  setMessages,
  setMessagesConversationId,
  setSelectedChat,
  setUnreadCount,
  socket,
  socketStatus,
}: any) {
  useEffect(() => {
    const nextConversationIdStr = selectedChatIdStr;
    const prevConversationIdStr = activeConversationIdRef.current;

    if (socket && socket.connected && prevConversationIdStr && prevConversationIdStr !== nextConversationIdStr) {
      socket.emit(SOCKET_EVENTS.CONVERSATION_LEAVE, { conversationId: prevConversationIdStr });
    }

    activeConversationIdRef.current = nextConversationIdStr;

    if (!socket || !socket.connected || !nextConversationIdStr) {
      return;
    }

    socket.emit(SOCKET_EVENTS.CONVERSATION_JOIN, { conversationId: nextConversationIdStr });
    setUnreadCount(nextConversationIdStr, 0);
    setContacts((prev) =>
      prev.map((chat) => {
        const chatId = getConversationId(chat)?.toString();
        if (chatId !== nextConversationIdStr) return chat;
        return {
          ...chat,
          unread_messages_count: 0,
          unread_count: 0,
        };
      })
    );

    const contactId = selectedChatRef.current?.type === 'pv'
      ? (selectedChatRef.current?.contact_info?._id || selectedChatRef.current?.contact_info?.id)
      : null;
    if (contactId) {
      fetchContactStatus(contactId);
    }

  }, [selectedChatIdStr, setUnreadCount, socket, socketStatus, fetchContactStatus]);

  useEffect(() => {
    const routeId = routeConversationId?.toString();
    if (pendingRouteIdRef.current !== null) {
      if ((routeId ?? '') !== pendingRouteIdRef.current) {
        return;
      }
      pendingRouteIdRef.current = null;
    }

    if (!routeId) {
      if (selectedChatRef.current) {
        setSelectedChat(null);
        setIsMobileChatOpen(false);
      }
      return;
    }

    const resolvedRouteId = conversationAliasRef.current.get(routeId) || routeId;
    const selectedId = getConversationId(selectedChatRef.current)?.toString();
    const resolvedSelectedId = selectedId
      ? (conversationAliasRef.current.get(selectedId) || selectedId)
      : null;
    const matchingChat = contacts.find((chat) => {
      const chatId = getConversationId(chat)?.toString();
      if (!chatId) return false;
      return (conversationAliasRef.current.get(chatId) || chatId) === resolvedRouteId;
    });
    if (matchingChat) {
      if (selectedChatRef.current !== matchingChat && resolvedSelectedId !== resolvedRouteId) {
        setSelectedChat(matchingChat);
        setMessagesConversationId(resolvedRouteId);
        const cached = conversationMessagesCacheRef.current.get(resolvedRouteId);
        if (cached && cached.length > 0) {
          setMessages(cached);
          setIsLoadingMessages(false);
        } else {
          setMessages([]);
          setIsLoadingMessages(!resolvedRouteId.startsWith('temp-'));
        }
        isInitialLoadRef.current = true;
      }
      setIsMobileChatOpen(true);
      if (resolvedRouteId !== routeId) {
        navigate(`/chats/${encodeURIComponent(resolvedRouteId)}`, { replace: true });
      }
      return;
    }

    if (resolvedSelectedId === resolvedRouteId) {
      setIsMobileChatOpen(true);
      return;
    }

    if (routeId.startsWith('temp-')) {
      return;
    }

    if (hasLoadedContacts) {
      navigate('/chats', { replace: true });
    }
  }, [contacts, hasLoadedContacts, navigate, routeConversationId]);

  // Fetch contacts on mount
  useEffect(() => {
    if (import.meta.env.DEV && hasFetchedContactsRef.current) {
      return undefined;
    }

    hasFetchedContactsRef.current = true;
    const fetchContacts = async () => {
      try {
        const response = await fetch('/api/v1/user/conversations', {
          method: "GET",
          credentials: "include"
        });

        if (response.ok) {
          const data = await response.json();
          const serverChats = data.conversations || [];
          setContacts((prev) => {
            const serverIds = new Set(
              serverChats.map((chat) => getConversationId(chat)?.toString()).filter(Boolean)
            );
            const selectedId = getConversationId(selectedChatRef.current)?.toString();
            const tempChats = prev.filter((chat) => {
              const id = getConversationId(chat)?.toString();
              if (!id) return false;
              const isTemp = id.startsWith('temp-');
              const aliasedId = conversationAliasRef.current.get(id);
              const isPromoted = aliasedId && aliasedId !== id;
              const missingOnServer = !serverIds.has(id);
              const isSelected = selectedId && selectedId === id;
              const hasPending = (pendingMessagesRef.current[id] || []).length > 0;
              const isEmpty = !chat.last_message?.content;
              return !isPromoted && (isTemp
                || (missingOnServer && (isEmpty || isSelected || hasPending)));
            });
            const tempContactIds = new Set(
              tempChats
                .map((chat) => (chat.contact_info?._id || chat.contact_info?.id)?.toString())
                .filter(Boolean)
            );
            const filteredServerChats = tempContactIds.size === 0
              ? serverChats
              : serverChats.filter((chat) => {
                  if (chat.type !== 'pv') return true;
                  const contactId = (chat.contact_info?._id || chat.contact_info?.id)?.toString();
                  return !contactId || !tempContactIds.has(contactId);
                });
            const mergedServerChats = filteredServerChats.map((chat) => {
              const id = getConversationId(chat)?.toString();
              const existing = id
                ? prev.find((c) => getConversationId(c)?.toString() === id)
                : null;
              const existingByContact = !existing && chat.type === 'pv'
                ? prev.find((c) => {
                    if (c.type !== 'pv') return false;
                    const contactId = (c.contact_info?._id || c.contact_info?.id)?.toString();
                    const serverContactId = (chat.contact_info?._id || chat.contact_info?.id)?.toString();
                    return contactId && serverContactId && contactId === serverContactId;
                  })
                : null;
              const mergedExisting = existing || existingByContact;
              const serverLast = chat?.last_message;
              const existingLast = mergedExisting?.last_message;
              const serverHasLast = Boolean(
                serverLast?.content || serverLast?.text || serverLast?.when || serverLast?.message_id || serverLast?._id || serverLast?.id
              );
              const existingHasLast = Boolean(
                existingLast?.content || existingLast?.text || existingLast?.when || existingLast?.message_id || existingLast?._id || existingLast?.id
              );
              const serverText = serverLast?.content || serverLast?.text || '';
              const existingText = existingLast?.content || existingLast?.text || '';
              const serverTime = new Date(serverLast?.when || serverLast?.created_at || 0).getTime();
              const existingTime = new Date(existingLast?.when || existingLast?.created_at || 0).getTime();
              const keepExistingWhen = serverHasLast
                && existingHasLast
                && serverText
                && existingText
                && serverText === existingText
                && existingTime
                && serverTime
                && existingTime > serverTime;
              const mergedLast = keepExistingWhen
                ? {
                    ...serverLast,
                    ...existingLast,
                    when: existingLast?.when || serverLast?.when,
                    message_id: serverLast?.message_id || serverLast?._id || serverLast?.id || existingLast?.message_id,
                  }
                : serverLast;
              return {
                ...(serverHasLast || !existingHasLast
                  ? { ...chat, last_message: mergedLast }
                  : { ...chat, last_message: existingLast }),
                client_id: mergedExisting?.client_id || chat.client_id,
              };
            });
            return [...tempChats, ...mergedServerChats];
          });
          setHasLoadedContacts(true);
        }
      } catch (error) {
        console.error('Failed to fetch conversations:', error);
        setHasLoadedContacts(true);
      }
    };

    fetchContacts();
  }, []);
}
