import { useState, useEffect, useRef } from 'react';
import { useCallback } from 'react';
import { SOCKET_EVENTS } from '@/shared/state/socketEvents';
import { getMessageId, getSenderId } from '../../../utils/chatHelpers';

export function useChatPresence({
  contacts,
  contactsRef,
  isChatViewVisibleRef,
  seenSentRef,
  selectedChat,
  setContacts,
  setSelectedChat,
  socket,
  user,
}: any) {
  const [unreadCounts, setUnreadCounts] = useState({});

  const unreadCountsRef = useRef({});

  const hasFetchedContactsRef = useRef(false);

  useEffect(() => {
    unreadCountsRef.current = unreadCounts;
  }, [unreadCounts]);

  const setUnreadCount = useCallback((conversationIdStr, updater) => {
    if (!conversationIdStr) return;
    setUnreadCounts((prev) => {
      const current = prev[conversationIdStr] || 0;
      const nextValue = typeof updater === 'function' ? updater(current) : updater;
      const next = {
        ...prev,
        [conversationIdStr]: Math.max(0, nextValue),
      };
      unreadCountsRef.current = next;
      return next;
    });
  }, []);

  const updateContactStatus = useCallback((userId, status) => {
    if (!userId) return;
    const userIdStr = userId.toString();
    setContacts((prev) =>
      prev.map((chat) => {
        if (chat?.type !== 'pv') return chat;
        const contactId = (chat.contact_info?._id || chat.contact_info?.id)?.toString();
        if (!contactId || contactId !== userIdStr) return chat;
        if (chat.contact_info?.status === status) return chat;
        return {
          ...chat,
          contact_info: {
            ...chat.contact_info,
            status,
          },
        };
      })
    );
    setSelectedChat((prev) => {
      if (!prev || prev?.type !== 'pv') return prev;
      const contactId = (prev.contact_info?._id || prev.contact_info?.id)?.toString();
      if (!contactId || contactId !== userIdStr) return prev;
      if (prev.contact_info?.status === status) return prev;
      return {
        ...prev,
        contact_info: {
          ...prev.contact_info,
          status,
        },
      };
    });
  }, []);

  const fetchContactStatus = useCallback(async (userId) => {
    if (!userId) return;
    try {
    const cacheBuster = `cb=${Date.now()}`;
    const response = await fetch(`/api/v1/members/${userId}/info?${cacheBuster}`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!response.ok) return;
      const data = await response.json();
      const status = data?.userInfo?.status || data?.status;
      if (!status) return;
      updateContactStatus(userId, status);
    } catch (error) {
      console.error('Failed to fetch user status:', error);
    }
  }, [updateContactStatus]);

  const emitSeenForMessage = useCallback(
    (message, conversationIdStr) => {
      if (!socket || !socket.connected) return;
      if (selectedChatRef.current?.type !== 'pv') return;
      // Only mark messages as seen while the conversation pane is actually
      // visible — on mobile the pane can be "selected" but closed (chat list shown).
      if (!isChatViewVisibleRef.current) return;
      if (!message || !conversationIdStr) return;

      const messageId = getMessageId(message);
      if (!messageId) return;
      // Never emit `seen` for messages that don't have a server id yet —
      // optimistic/pending messages only exist client-side.
      if (message?.status === 'pending' || message?.status === 'error') return;
      if (typeof messageId === 'string'
        && (messageId.startsWith('optimistic-') || messageId.startsWith('receive-') || messageId.startsWith('temp-'))) {
        return;
      }
      if (message?.seen) return;

      const currentUserId = userRef.current?.id?.toString();
      const senderId = getSenderId(message)?.toString();
      if (!senderId || senderId === currentUserId) return;

      const seenSet = seenSentRef.current[conversationIdStr] || new Set();
      if (seenSet.has(messageId)) return;

      socket.emit(SOCKET_EVENTS.SEEN_SEND, {
        conversation_id: conversationIdStr,
        message_id: messageId,
      });
      seenSet.add(messageId);
      seenSentRef.current[conversationIdStr] = seenSet;
    },
    [socket]
  );

  const selectedChatRef = useRef(null);

  const userRef = useRef(null);

  useEffect(() => {
    selectedChatRef.current = selectedChat;
  }, [selectedChat]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    contactsRef.current = contacts;
  }, [contacts]);

  return {
    emitSeenForMessage,
    fetchContactStatus,
    hasFetchedContactsRef,
    selectedChatRef,
    setUnreadCount,
    setUnreadCounts,
    unreadCounts,
    unreadCountsRef,
    updateContactStatus,
    userRef,
  };
}
