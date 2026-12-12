import { useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import { SOCKET_EVENTS } from '@/shared/state/socketEvents';
import { getConversationId } from '../../../utils/chatHelpers';

export function useChatConversations({
  contacts,
  contactsRef,
  conversationAliasRef,
  conversationMessagesCacheRef,
  deleteConfirm,
  deleteConversationTimeoutRef,
  isDeletingConversation,
  isInitialLoadRef,
  mediaUploadTasksRef,
  navigate,
  pendingMessagesRef,
  pendingReplyMapRef,
  pendingRouteIdRef,
  pendingSendMapRef,
  routeConversationId,
  selectedChat,
  selectedChatRef,
  setContacts,
  setConversationContextMenu,
  setDeleteConfirm,
  setDeleteForEveryone,
  setHasLoadedContacts,
  setIsChatMenuOpen,
  setIsDeletingConversation,
  setIsLoadingMessages,
  setIsMobileChatOpen,
  setIsNewConversationModalOpen,
  setMessages,
  setMessagesConversationId,
  setSelectedChat,
  setUnreadCounts,
  socket,
  unreadCountsRef,
  user,
}: any) {
  const deleteTargetName = useMemo(() => {
    if (!deleteConfirm.open || !deleteConfirm.conversationId) {
      return '';
    }
    const chat = contacts.find(
      (c) => getConversationId(c)?.toString() === deleteConfirm.conversationId
    );
    if (!chat) {
      return '';
    }
    if (chat.type === 'group') {
      return chat.group_name || 'this group';
    }
    return chat.contact_info?.username || 'contact';
  }, [deleteConfirm.conversationId, deleteConfirm.open, contacts]);

  const handleSelectChat = useCallback((chat) => {
    const conversationId = getConversationId(chat);
    if (!conversationId) return;
    const convIdStr = conversationId.toString();

    const currentSelectedId = getConversationId(selectedChatRef.current)?.toString();
    if (currentSelectedId && currentSelectedId === convIdStr) {
      setIsMobileChatOpen(true);
      return;
    }

    setSelectedChat(chat);
    setMessagesConversationId(convIdStr);
    const cached = conversationMessagesCacheRef.current.get(convIdStr);
    if (cached && cached.length > 0) {
      setMessages(cached);
      setIsLoadingMessages(false);
    } else {
      setMessages([]);
      setIsLoadingMessages(!convIdStr.startsWith('temp-'));
    }
    isInitialLoadRef.current = true;
    setIsMobileChatOpen(true);
    pendingRouteIdRef.current = convIdStr;
    navigate(`/chats/${encodeURIComponent(convIdStr)}`);
  }, [navigate]);

  const handleCloseChat = useCallback(() => {
    setSelectedChat(null);
    setIsMobileChatOpen(false);
    pendingRouteIdRef.current = '';
    navigate('/chats');
  }, [navigate]);

  const setConversationAlias = useCallback((tempId, realId) => {
    if (!tempId || !realId) return;
    const tempStr = tempId.toString();
    const realStr = realId.toString();
    if (!tempStr || !realStr) return;
    conversationAliasRef.current.set(tempStr, realStr);
    conversationAliasRef.current.set(realStr, realStr);
  }, []);

  const promotePendingConversation = useCallback((tempId, realId) => {
    if (!tempId || !realId) return;

    const tempIdStr = tempId.toString();
    const realIdStr = realId.toString();
    setConversationAlias(tempIdStr, realIdStr);

    setContacts((currentContacts) => currentContacts.map((chat) => (
      getConversationId(chat)?.toString() === tempIdStr
        ? {
            ...chat,
            _id: realIdStr,
            id: realIdStr,
            client_id: chat.client_id || getConversationId(chat),
          }
        : chat
    )));
    setSelectedChat((currentChat) => (
      currentChat && getConversationId(currentChat)?.toString() === tempIdStr
        ? { ...currentChat, _id: realIdStr, id: realIdStr }
        : currentChat
    ));
    setMessages((currentMessages) => currentMessages.map((message) => (
      message.conversation_id?.toString() === tempIdStr
        ? { ...message, conversation_id: realIdStr }
        : message
    )));
    setMessagesConversationId((currentId) => (
      currentId?.toString() === tempIdStr ? realIdStr : currentId
    ));

    Object.values(pendingSendMapRef.current).forEach((pendingMessage: any) => {
      if (pendingMessage?.conversationId?.toString() === tempIdStr) {
        pendingMessage.conversationId = realIdStr;
      }
    });
    Object.values(pendingReplyMapRef.current).forEach((pendingMessage: any) => {
      if (pendingMessage?.conversationId?.toString() === tempIdStr) {
        pendingMessage.conversationId = realIdStr;
      }
    });
    mediaUploadTasksRef.current.forEach((task) => {
      if (task?.conversationId?.toString() === tempIdStr) {
        task.conversationId = realIdStr;
      }
    });
    if (
      routeConversationId?.toString() === tempIdStr
      || getConversationId(selectedChatRef.current)?.toString() === tempIdStr
    ) {
      pendingRouteIdRef.current = realIdStr;
      navigate(`/chats/${encodeURIComponent(realIdStr)}`, { replace: true });
    }
  }, [navigate, routeConversationId, setConversationAlias]);

  const handleOpenDeleteConversation = useCallback((conversationOverride = null) => {
    const conversationId = conversationOverride
      ? getConversationId(conversationOverride)
      : getConversationId(selectedChat);
    if (!conversationId) return;
    setDeleteConfirm({ open: true, conversationId: conversationId.toString() });
    setDeleteForEveryone(false);
    setIsChatMenuOpen(false);
    setConversationContextMenu(null);
  }, [selectedChat]);

  const handleDeleteConversation = useCallback(
    (scope) => {
      if (isDeletingConversation) return;
      const conversationId = deleteConfirm.conversationId;
      if (!conversationId) return;

      setIsDeletingConversation(true);
      if (!socket || !socket.connected) {
        toast.error('Not connected.');
        setIsDeletingConversation(false);
        return;
      }

      if (deleteConversationTimeoutRef.current) {
        clearTimeout(deleteConversationTimeoutRef.current);
      }
      deleteConversationTimeoutRef.current = setTimeout(() => {
        setIsDeletingConversation(false);
        toast.error('Delete request timed out. Please try again.');
      }, 8000);

      socket.emit(SOCKET_EVENTS.CONVERSATION_PV_DELETE, {
        conversation_id: conversationId,
        delete_for: scope,
      });
    },
    [deleteConfirm.conversationId, isDeletingConversation, socket]
  );

  // Refresh conversations list
  const refreshContacts = useCallback(async () => {
    try {
      const response = await fetch('/api/v1/user/conversations', {
        method: "GET",
        credentials: "include"
      });

      if (response.ok) {
        const data = await response.json();
        const serverChats = (data.conversations || []).map((chat) => {
          const id = getConversationId(chat)?.toString();
          const cachedUnread = id ? unreadCountsRef.current[id] : 0;
          const serverUnread = chat.unread_messages_count ?? chat.unread_count ?? 0;
          const existing = id
            ? contactsRef.current.find(
                (c) => getConversationId(c)?.toString() === id
              )
            : null;
          const existingByContact = !existing && chat.type === 'pv'
            ? contactsRef.current.find((c) => {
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
            unread_messages_count: Math.max(serverUnread, cachedUnread),
            client_id: mergedExisting?.client_id || chat.client_id,
          };
        });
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
          return [...tempChats, ...filteredServerChats];
        });
        setUnreadCounts(() => {
          const merged = { ...unreadCountsRef.current };
          serverChats.forEach((chat) => {
            const id = getConversationId(chat)?.toString();
            if (!id) return;
            const unread = chat.unread_messages_count ?? chat.unread_count ?? 0;
            if (unread > (merged[id] || 0)) {
              merged[id] = unread;
            }
          });
          unreadCountsRef.current = merged;
          return merged;
        });
        setHasLoadedContacts(true);
        return serverChats;
      }
    } catch (error) {
      console.error('Failed to refresh conversations:', error);
    }
    setHasLoadedContacts(true);
    return [];
  }, []);

  // Handle new conversation modal
  const handleNewConversation = useCallback(() => {
    setIsNewConversationModalOpen(true);
  }, []);

  const handleCloseModal = useCallback(() => {
    setIsNewConversationModalOpen(false);
  }, []);

  // Handle user selection from new conversation modal
  // NOTE: This only updates frontend state.
  //       No request is sent to create a new conversation here.
  const handleSelectUser = useCallback(
    (selectedUser) => {
      const selectedUserId = (selectedUser._id || selectedUser.id)?.toString();
      if (!selectedUserId) return;

      // 1) If a conversation with this user already exists, just open it and close the modal
      const existingChat = contacts.find((chat) => {
        if (chat.type !== 'pv') return false;
        const contactId = (chat.contact_info?._id || chat.contact_info?.id)?.toString();
        return contactId && contactId === selectedUserId;
      });

      if (existingChat) {
        const existingIdStr = getConversationId(existingChat).toString();
        setSelectedChat(existingChat);
        setIsMobileChatOpen(true);
        setIsNewConversationModalOpen(false);
        pendingRouteIdRef.current = existingIdStr;
        navigate(`/chats/${encodeURIComponent(existingIdStr)}`);
        return;
      }

      // 2) Otherwise, optimistically add the selected user to the contacts list
      const tempId = `temp-${Date.now()}`;

      const optimisticChat = {
        id: tempId,
        _id: tempId,
        client_id: tempId,
        type: 'pv',
        contact_info: {
          ...(selectedUser || {}),
        },
        last_message: {
          content: '',
          type: 'text',
          sender: user?.username || '',
          when: "",
        },
      };

      setContacts((prevContacts) => [optimisticChat, ...prevContacts]);
      setSelectedChat(optimisticChat);
      setIsMobileChatOpen(true);
      setIsNewConversationModalOpen(false);
      pendingRouteIdRef.current = tempId;
      navigate(`/chats/${encodeURIComponent(tempId)}`);
    },
    [contacts, navigate, user]
  );

  return {
    deleteTargetName,
    handleCloseChat,
    handleCloseModal,
    handleDeleteConversation,
    handleNewConversation,
    handleOpenDeleteConversation,
    handleSelectChat,
    handleSelectUser,
    promotePendingConversation,
    refreshContacts,
    setConversationAlias,
  };
}
