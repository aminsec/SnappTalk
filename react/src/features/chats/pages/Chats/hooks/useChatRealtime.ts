import { useEffect } from 'react';
import toast from 'react-hot-toast';
import { SOCKET_EVENTS } from '@/shared/state/socketEvents';
import { getMessagePreviewText, getConversationId, getMessageId, getReplyMessageId, getSenderId, buildReplyPreview } from '../../../utils/chatHelpers';
import { createReceiveHandlers } from './realtime/receiveHandlers';
import { createSendAckHandlers } from './realtime/sendAckHandlers';
import { createMessageHandlers } from './realtime/messageHandlers';
import { createDeleteHandlers } from './realtime/deleteHandlers';
import { createMiscHandlers } from './realtime/miscHandlers';

export function useChatRealtime({
  activeConversationIdRef,
  contacts,
  contactsRef,
  deleteConversationTimeoutRef,
  emitSeenForMessage,
  flushPendingMessages,
  isChatViewVisibleRef,
  isNearBottomRef,
  location,
  markMessageAsEntering,
  mediaDimensionsRef,
  mediaUploadTasksRef,
  messagesRef,
  navigate,
  pendingAckTimersRef,
  pendingDeleteRef,
  pendingEditRef,
  pendingMessagesRef,
  pendingPvRef,
  pendingReplyMapRef,
  pendingRouteIdRef,
  pendingSendMapRef,
  promotePendingConversation,
  recentReceiveRef,
  refreshContacts,
  refreshTimeoutsRef,
  rememberMediaDimensions,
  seenSentRef,
  selectedChatRef,
  setContacts,
  setConversationAlias,
  setDeleteConfirm,
  setIsDeletingConversation,
  setIsMobileChatOpen,
  setMessages,
  setMessagesConversationId,
  setSelectedChat,
  setUnreadCount,
  setUnreadCounts,
  shouldAutoScrollRef,
  socket,
  startConversationRef,
  statusOfflineTimersRef,
  unreadCountsRef,
  updateContactStatus,
  user,
  userRef,
}: any) {
  useEffect(() => {
    if (!socket) {
      return;
    }

    const { handleMessageReceive, hasRecentReceive, storeRecentReceive } = createReceiveHandlers({ contactsRef, flushPendingMessages, isChatViewVisibleRef, isNearBottomRef, markMessageAsEntering, pendingMessagesRef, recentReceiveRef, refreshContacts, selectedChatRef, setContacts, setMessagesConversationId, setUnreadCount, shouldAutoScrollRef });



    const { handleMessageReceiveReply, handleMessageSendAck, handleMessageSendError, handleMessageSendReplyAck, handleMessageSendReplyError } = createSendAckHandlers({ hasRecentReceive, storeRecentReceive, contactsRef, flushPendingMessages, isChatViewVisibleRef, isNearBottomRef, markMessageAsEntering, mediaDimensionsRef, mediaUploadTasksRef, messagesRef, pendingAckTimersRef, pendingMessagesRef, pendingPvRef, pendingReplyMapRef, pendingSendMapRef, promotePendingConversation, refreshContacts, rememberMediaDimensions, selectedChatRef, setContacts, setMessages, setMessagesConversationId, setUnreadCount, shouldAutoScrollRef, socket });






    const { handleMessageEditAck, handleMessageEditError, handleMessageEdited, handleMessageNew, handleMessageSeen } = createMessageHandlers({ hasRecentReceive, storeRecentReceive, activeConversationIdRef, isNearBottomRef, markMessageAsEntering, mediaUploadTasksRef, messagesRef, pendingAckTimersRef, pendingEditRef, pendingMessagesRef, pendingSendMapRef, seenSentRef, setContacts, setMessages, setUnreadCount, shouldAutoScrollRef, userRef });





    const { handleConversationDeleteAck, handleConversationDeleteError, handleConversationDeleted, handleMessageDeleteAck, handleMessageDeleteError, handleMessageDeleted } = createDeleteHandlers({ activeConversationIdRef, contactsRef, deleteConversationTimeoutRef, messagesRef, navigate, pendingDeleteRef, pendingMessagesRef, refreshContacts, setContacts, setDeleteConfirm, setIsDeletingConversation, setIsMobileChatOpen, setMessages, setSelectedChat, setUnreadCount, setUnreadCounts, unreadCountsRef });






    const { handleGenericMessage, handleNewPvConversation, handleStatusOffline, handleStatusOnline } = createMiscHandlers({ pendingPvRef, promotePendingConversation, refreshContacts, statusOfflineTimersRef, updateContactStatus });


    socket.on(SOCKET_EVENTS.MESSAGE_NEW, handleMessageNew);
    socket.on(SOCKET_EVENTS.MESSAGE_RECEIVE, handleMessageReceive);
    socket.on(SOCKET_EVENTS.MESSAGE_SEND_ACK, handleMessageSendAck);
    socket.on(SOCKET_EVENTS.MESSAGE_SEND_REPLY_ACK, handleMessageSendReplyAck);
    socket.on(SOCKET_EVENTS.MESSAGE_SEND_REPLY_ERROR, handleMessageSendReplyError);
    socket.on(SOCKET_EVENTS.MESSAGE_SEEN, handleMessageSeen);
    socket.on(SOCKET_EVENTS.MESSAGE_EDITED, handleMessageEdited);
    socket.on('message:edit:ack', handleMessageEditAck);
    socket.on('message:edit:error', handleMessageEditError);
    socket.on(SOCKET_EVENTS.MESSAGE_DELETED, handleMessageDeleted);
    socket.on(SOCKET_EVENTS.MESSAGE_RECEIVE_REPLY, handleMessageReceiveReply);
    socket.on('message:delete:ack', handleMessageDeleteAck);
    socket.on('message:delete:error', handleMessageDeleteError);
    socket.on(SOCKET_EVENTS.MESSAGE_DELETE_FOR_ME_ACK, handleMessageDeleteAck);
    socket.on(SOCKET_EVENTS.MESSAGE_DELETE_FOR_ME_ERROR, handleMessageDeleteError);
    socket.on(SOCKET_EVENTS.CONVERSATION_PV_DELETED, handleConversationDeleted);
    socket.on(SOCKET_EVENTS.CONVERSATION_PV_DELETE_ACK, handleConversationDeleteAck);
    socket.on(SOCKET_EVENTS.CONVERSATION_PV_DELETE_ERROR, handleConversationDeleteError);
    socket.on('message', handleGenericMessage);
    socket.on('error', handleMessageSendError);
    socket.on('status:online', handleStatusOnline);
    socket.on('status:offline', handleStatusOffline);
    socket.on(SOCKET_EVENTS.NEW_PV_CONVERSATION, handleNewPvConversation);

    return () => {
      socket.off(SOCKET_EVENTS.MESSAGE_NEW, handleMessageNew);
      socket.off(SOCKET_EVENTS.MESSAGE_RECEIVE, handleMessageReceive);
    socket.off(SOCKET_EVENTS.MESSAGE_SEND_ACK, handleMessageSendAck);
    socket.off(SOCKET_EVENTS.MESSAGE_SEND_REPLY_ACK, handleMessageSendReplyAck);
    socket.off(SOCKET_EVENTS.MESSAGE_SEND_REPLY_ERROR, handleMessageSendReplyError);
      socket.off(SOCKET_EVENTS.MESSAGE_SEEN, handleMessageSeen);
      socket.off(SOCKET_EVENTS.MESSAGE_EDITED, handleMessageEdited);
      socket.off('message:edit:ack', handleMessageEditAck);
      socket.off('message:edit:error', handleMessageEditError);
    socket.off(SOCKET_EVENTS.MESSAGE_DELETED, handleMessageDeleted);
    socket.off(SOCKET_EVENTS.MESSAGE_RECEIVE_REPLY, handleMessageReceiveReply);
      socket.off('message:delete:ack', handleMessageDeleteAck);
      socket.off('message:delete:error', handleMessageDeleteError);
      socket.off(SOCKET_EVENTS.MESSAGE_DELETE_FOR_ME_ACK, handleMessageDeleteAck);
      socket.off(SOCKET_EVENTS.MESSAGE_DELETE_FOR_ME_ERROR, handleMessageDeleteError);
      socket.off(SOCKET_EVENTS.CONVERSATION_PV_DELETED, handleConversationDeleted);
      socket.off(SOCKET_EVENTS.CONVERSATION_PV_DELETE_ACK, handleConversationDeleteAck);
      socket.off(SOCKET_EVENTS.CONVERSATION_PV_DELETE_ERROR, handleConversationDeleteError);
      socket.off('message', handleGenericMessage);
      socket.off('error', handleMessageSendError);
      socket.off('status:online', handleStatusOnline);
      socket.off('status:offline', handleStatusOffline);
      socket.off(SOCKET_EVENTS.NEW_PV_CONVERSATION, handleNewPvConversation);
      refreshTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
      refreshTimeoutsRef.current = [];
      Object.values(statusOfflineTimersRef.current).forEach((timeoutId) => clearTimeout(timeoutId as any));
      statusOfflineTimersRef.current = {};
      Object.values(pendingAckTimersRef.current).forEach((timeoutId) => clearTimeout(timeoutId as any));
      pendingAckTimersRef.current = {};
      if (deleteConversationTimeoutRef.current) {
        clearTimeout(deleteConversationTimeoutRef.current);
        deleteConversationTimeoutRef.current = null;
      }
    };
  }, [
    emitSeenForMessage,
    markMessageAsEntering,
    navigate,
    promotePendingConversation,
    refreshContacts,
    setConversationAlias,
    setUnreadCount,
    socket,
    updateContactStatus,
  ]);

  useEffect(() => {
    const handleNewPvEvent = () => {
      refreshContacts();
    };

    window.addEventListener('new_pv_conversation', handleNewPvEvent);

    try {
      const pending = localStorage.getItem('new_pv_conversation_pending');
      if (pending) {
        handleNewPvEvent();
        localStorage.removeItem('new_pv_conversation_pending');
      }
    } catch (error) {
      console.error('Failed to read new pv conversation flag:', error);
    }

    return () => {
      window.removeEventListener('new_pv_conversation', handleNewPvEvent);
    };
  }, [refreshContacts]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const startUserId = params.get('startUser');
    if (!startUserId) {
      startConversationRef.current = null;
      return;
    }
    if (startConversationRef.current === startUserId) {
      return;
    }
    startConversationRef.current = startUserId;

    const findExisting = (list) =>
      list.find((chat) => {
        if (chat.type !== 'pv') return false;
        const contactId = (chat.contact_info?._id || chat.contact_info?.id)?.toString();
        return contactId && contactId === startUserId;
      });

    const existingChat = findExisting(contacts);
    if (existingChat) {
      const existingIdStr = getConversationId(existingChat).toString();
      setSelectedChat(existingChat);
      setIsMobileChatOpen(true);
      pendingRouteIdRef.current = existingIdStr;
      navigate(`/chats/${encodeURIComponent(existingIdStr)}`, {
        replace: true,
      });
      return;
    }

    refreshContacts().then((serverChats) => {
      const serverChat = findExisting(serverChats || []);
      if (serverChat) {
        const serverChatIdStr = getConversationId(serverChat).toString();
        setSelectedChat(serverChat);
        setIsMobileChatOpen(true);
        pendingRouteIdRef.current = serverChatIdStr;
        navigate(`/chats/${encodeURIComponent(serverChatIdStr)}`, {
          replace: true,
        });
        return;
      }

      const tempId = `temp-${Date.now()}`;
      const optimisticChat = {
        id: tempId,
        _id: tempId,
        client_id: tempId,
        type: 'pv',
        contact_info: {
          id: startUserId,
          _id: startUserId,
          username: 'New user',
          profile_pic: null,
        },
        last_message: {
          content: '',
          type: 'text',
          sender: user?.username || '',
          when: '',
        },
      };

      setContacts((prev) => {
        const exists = findExisting(prev);
        if (exists) return prev;
        return [optimisticChat, ...prev];
      });
      setSelectedChat(optimisticChat);
      setIsMobileChatOpen(true);
      pendingRouteIdRef.current = tempId;
      navigate(`/chats/${encodeURIComponent(tempId)}`, { replace: true });

      const cacheBuster = `cb=${Date.now()}`;
      fetch(`/api/v1/members/${startUserId}/info?${cacheBuster}`, {
        method: 'GET',
        credentials: 'include',
      })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          const memberInfo = data?.member_info;
          if (memberInfo) {
            setContacts((prev) =>
              prev.map((chat) => {
                const contactId = (chat.contact_info?._id || chat.contact_info?.id)?.toString();
                if (contactId !== startUserId) return chat;
                return {
                  ...chat,
                  contact_info: memberInfo,
                };
              })
            );
            setSelectedChat((prev) => {
              const prevContactId = (prev?.contact_info?._id || prev?.contact_info?.id)?.toString();
              if (prevContactId !== startUserId) {
                return prev;
              }
              return {
                ...prev,
                contact_info: memberInfo,
              };
            });
          }
        })
        .catch(() => undefined);
    });
  }, [contacts, location.search, navigate, refreshContacts, user?.username]);
}
