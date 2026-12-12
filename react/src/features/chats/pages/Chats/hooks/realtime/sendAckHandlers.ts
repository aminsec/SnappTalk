import toast from 'react-hot-toast';
import { SOCKET_EVENTS } from '@/shared/state/socketEvents';
import { getMessagePreviewText, getConversationId, getMessageId, getReplyMessageId, buildReplyPreview } from '../../../../utils/chatHelpers';

export function createSendAckHandlers({ hasRecentReceive, storeRecentReceive, contactsRef, flushPendingMessages, isChatViewVisibleRef, isNearBottomRef, markMessageAsEntering, mediaDimensionsRef, mediaUploadTasksRef, messagesRef, pendingAckTimersRef, pendingMessagesRef, pendingPvRef, pendingReplyMapRef, pendingSendMapRef, promotePendingConversation, refreshContacts, rememberMediaDimensions, selectedChatRef, setContacts, setMessages, setMessagesConversationId, setUnreadCount, shouldAutoScrollRef, socket }: any) {
    const handleMessageSendAck = (payload) => {
      const messageId = payload?.message_id || payload?.messageId;
      const trackId = payload?.track_id || payload?.trackId;
      if (!messageId || !trackId) return;

      const pending = pendingSendMapRef.current[trackId];
      if (!pending?.tempId) return;
      const pendingPv = pendingPvRef.current?.trackId?.toString() === trackId.toString()
        ? pendingPvRef.current
        : null;
      delete pendingSendMapRef.current[trackId];
      if (pendingAckTimersRef.current[pending.tempId]) {
        clearTimeout(pendingAckTimersRef.current[pending.tempId]);
        delete pendingAckTimersRef.current[pending.tempId];
      }
      const isOptimisticAck = pending?.tempId?.toString().startsWith('optimistic-');
      mediaUploadTasksRef.current.delete(pending.tempId);
      if (mediaDimensionsRef.current[pending.tempId]) {
        rememberMediaDimensions(messageId, mediaDimensionsRef.current[pending.tempId]);
        const ackAttachmentKey = payload?.attachment_key || payload?.message?.attachment_key;
        if (ackAttachmentKey) {
          rememberMediaDimensions(ackAttachmentKey, mediaDimensionsRef.current[pending.tempId]);
        }
      }
      if (!isOptimisticAck) {
        markMessageAsEntering(messageId);
      }

      setMessages((prev) =>
        prev.map((m) => {
          const mid = getMessageId(m);
          if (mid === pending.tempId) {
            return {
              ...m,
              _id: messageId,
              id: messageId,
              client_id: m.client_id || pending.tempId,
              status: 'sent',
            };
          }
          return m;
        })
      );
      setContacts((prev) =>
        prev.map((chat) => {
          const chatId = getConversationId(chat)?.toString();
          if (chatId !== pending.conversationId) return chat;
          const lastMessageId = chat?.last_message?.message_id;
          if (lastMessageId && lastMessageId === pending.tempId) {
            return {
              ...chat,
              last_message: {
                ...chat.last_message,
                message_id: messageId,
              },
            };
          }
          return chat;
        })
      );

      if (pendingPv?.tempId && pendingPv.contactUserId) {
        void refreshContacts().then((serverChats) => {
          const contactUserId = pendingPv.contactUserId.toString();
          const resolvedChat = (serverChats || []).find((chat) => {
            if (chat?.type !== 'pv') return false;
            const chatContactId = (chat.contact_info?._id || chat.contact_info?.id)?.toString();
            const chatConversationId = getConversationId(chat)?.toString();
            return chatContactId === contactUserId
              && chatConversationId
              && !chatConversationId.startsWith('temp-');
          });
          const resolvedConversationId = getConversationId(resolvedChat);
          if (!resolvedConversationId) return;
          promotePendingConversation(pendingPv.tempId, resolvedConversationId);
          if (pendingPvRef.current?.trackId?.toString() === trackId.toString()) {
            pendingPvRef.current = null;
          }
        }).catch(() => undefined);
      }
    };

    const resolveReplyPreview = (replyId) => {
      const replyMessageId = getReplyMessageId(replyId);
      if (!replyMessageId) return null;
      const replyIdStr = replyMessageId.toString();
      const match = messagesRef.current.find(
        (m) => getMessageId(m)?.toString() === replyIdStr
      );
      return buildReplyPreview(match || replyId, replyIdStr);
    };

    const handleMessageSendReplyAck = (payload) => {
      const messageId = payload?.message_id || payload?.messageId;
      const trackId = payload?.track_id || payload?.trackId;
      if (!messageId || !trackId) return;
      const pending = pendingReplyMapRef.current[trackId];
      if (!pending?.tempId) return;
      delete pendingReplyMapRef.current[trackId];
      mediaUploadTasksRef.current.delete(pending.tempId);
      if (mediaDimensionsRef.current[pending.tempId]) {
        rememberMediaDimensions(messageId, mediaDimensionsRef.current[pending.tempId]);
        const ackAttachmentKey = payload?.attachment_key || payload?.message?.attachment_key;
        if (ackAttachmentKey) {
          rememberMediaDimensions(ackAttachmentKey, mediaDimensionsRef.current[pending.tempId]);
        }
      }
      if (pendingAckTimersRef.current[pending.tempId]) {
        clearTimeout(pendingAckTimersRef.current[pending.tempId]);
        delete pendingAckTimersRef.current[pending.tempId];
      }
      setMessages((prev) =>
        prev.map((m) => {
          const mid = getMessageId(m);
          if (mid === pending.tempId) {
            return {
              ...m,
              _id: messageId,
              id: messageId,
              status: 'sent',
            };
          }
          return m;
        })
      );
      setContacts((prev) =>
        prev.map((chat) => {
          const chatId = getConversationId(chat)?.toString();
          if (chatId !== pending.conversationId) return chat;
          const lastMessageId = chat?.last_message?.message_id;
          if (lastMessageId && lastMessageId === pending.tempId) {
            return {
              ...chat,
              last_message: {
                ...chat.last_message,
                message_id: messageId,
              },
            };
          }
          return chat;
        })
      );
    };

    const handleMessageSendReplyError = (payload) => {
      const message = payload?.message || payload?.error || 'Unable to send reply.';
      const trackId = payload?.track_id || payload?.trackId;
      toast.error(message);
      if (!trackId) return;
      const pending = pendingReplyMapRef.current[trackId];
      if (!pending?.tempId) return;
      delete pendingReplyMapRef.current[trackId];
      if (pendingAckTimersRef.current[pending.tempId]) {
        clearTimeout(pendingAckTimersRef.current[pending.tempId]);
        delete pendingAckTimersRef.current[pending.tempId];
      }
      setMessages((prev) =>
        prev.map((m) =>
          getMessageId(m) === pending.tempId ? { ...m, status: 'error' } : m
        )
      );
    };

    const handleMessageReceiveReply = (payload) => {
      const conversationId = payload?.conversation_id || payload?.conversationId;
      const messageText = payload?.message_text || payload?.message || '';
      const replyToId = payload?.replied_to || payload?.reply_to;
      const messageType = payload?.message_type || payload?.type || 'text';
      if (!conversationId) {
        return;
      }
      const conversationIdStr = conversationId?.toString();
      const messageId = payload?.message_id || payload?.messageId;
      const signature = messageId ? `id:${messageId}` : '';
      if (hasRecentReceive(conversationIdStr, signature)) {
        return;
      }
      storeRecentReceive(conversationIdStr, signature);

      const senderInfo = payload?.sender_info || payload?.senderInfo || null;
      const messageSender = senderInfo?._id
        || senderInfo?.id
        || payload?.sender_id
        || payload?.sender
        || payload?.from_user_id
        || payload?.user_id
        || null;
      const messageWhen = payload?.when
        ? new Date(payload.when).toISOString()
        : new Date().toISOString();

      const replyPreview = resolveReplyPreview(replyToId);
      const resolvedMessageId = messageId || `receive-${Date.now()}`;
      const message = {
        _id: resolvedMessageId,
        id: resolvedMessageId,
        conversation_id: conversationId,
        sender: messageSender,
        type: payload?.message_type || payload?.type || 'text',
        content: messageText,
        attachment_key: payload?.attachment_key || '',
        file_name: payload?.file_name || '',
        mime_type: payload?.mime_type || '',
        file_size: payload?.file_size || 0,
        created_at: messageWhen,
        edited: false,
        reply_to: replyPreview,
        sender_info: senderInfo || undefined,
      };

      pendingMessagesRef.current[conversationIdStr] = [
        ...(pendingMessagesRef.current[conversationIdStr] || []),
        message,
      ];

      const selectedConversationId = getConversationId(selectedChatRef.current);
      const selectedConversationIdStr = selectedConversationId?.toString();
      // Same visibility rule as handleMessageReceive: selected-but-hidden
      // (mobile pane closed) does not count as active.
      const isActiveConversation = Boolean(
        selectedConversationIdStr
        && selectedConversationIdStr === conversationIdStr
        && isChatViewVisibleRef.current
      );
      const existsInList = contactsRef.current.some(
        (c) => getConversationId(c)?.toString() === conversationIdStr
      );

      if (!existsInList) {
        setUnreadCount(conversationIdStr, (count) => count + 1);
        refreshContacts();
        return;
      }

      setContacts((prev) => {
        const next = [...prev];
        const idx = next.findIndex(
          (c) => getConversationId(c)?.toString() === conversationIdStr
        );
        if (idx === -1) return prev;
        const chat = next[idx];
        const currentUnread = chat?.unread_messages_count ?? chat?.unread_count ?? 0;
        const nextUnread = isActiveConversation ? 0 : currentUnread + 1;
        const senderUsername = senderInfo?.username
          || payload?.senderUsername
          || payload?.sender_name
          || chat?.last_message?.sender
          || '';
        next[idx] = {
          ...chat,
          last_message: {
            content: getMessagePreviewText(message),
            type: messageType,
            sender: senderUsername,
            when: messageWhen,
            message_id: resolvedMessageId,
            sender_id: messageSender || undefined,
          },
          unread_messages_count: nextUnread,
        };

        const [moved] = next.splice(idx, 1);
        next.unshift(moved);
        return next;
      });

      if (isActiveConversation) {
        setMessagesConversationId(conversationIdStr);
        markMessageAsEntering(resolvedMessageId);
        flushPendingMessages(conversationIdStr);
        if (isNearBottomRef.current) {
          shouldAutoScrollRef.current = true;
        }
        setUnreadCount(conversationIdStr, 0);
      } else {
        setUnreadCount(conversationIdStr, (count) => count + 1);
      }
    };

    const handleMessageSendError = (payload) => {
      const trackId = payload?.track_id || payload?.trackId;
      const errorMessage = payload?.message || payload?.error || '';
      const errorConversationId = payload?.conversation_id || payload?.conversationId;
      const pendingPv = pendingPvRef.current;
      const isAlreadyExistsError = typeof errorMessage === 'string'
        && errorMessage.toLowerCase().includes('already have conversation');

      if (isAlreadyExistsError && pendingPv?.trackId) {
        const pendingTrackId = pendingPv.trackId;
        const resolvedConversationId = errorConversationId?.toString();

        const tempId = pendingPv.tempId?.toString();
        if (resolvedConversationId && tempId) {
          promotePendingConversation(tempId, resolvedConversationId);
        }

        if (pendingPv.mediaCreation && resolvedConversationId) {
          pendingPv.mediaCreation.creatorMessageHandled = false;
          pendingPv.mediaCreation.resolveConversation(resolvedConversationId);
          pendingPvRef.current = null;
          return;
        }

        if (socket && socket.connected && resolvedConversationId) {
          if (pendingPv.repliedTo) {
            socket.emit(SOCKET_EVENTS.MESSAGE_SEND_REPLY, {
              conversation_id: resolvedConversationId,
              message_text: pendingPv.messageText,
              reply_to: pendingPv.repliedTo,
              track_id: pendingTrackId,
              message_type: pendingPv.messageType || 'text',
              attachment_key: pendingPv.attachmentKey || '',
            });
          } else {
            socket.emit(SOCKET_EVENTS.MESSAGE_SEND, {
              conversation_id: resolvedConversationId,
              message_text: pendingPv.messageText,
              track_id: pendingTrackId,
              message_type: pendingPv.messageType || 'text',
              attachment_key: pendingPv.attachmentKey || '',
            });
          }
        }

        pendingPvRef.current = null;
        return;
      }

      if (pendingPv?.mediaCreation && !trackId) {
        pendingPv.mediaCreation.rejectConversation(
          new Error(errorMessage || 'Unable to create conversation.')
        );
        pendingPvRef.current = null;
        return;
      }

      if (pendingPv?.trackId && !trackId) {
        const pendingTrackId = pendingPv.trackId;
        const pending = pendingSendMapRef.current[pendingTrackId]
          || pendingReplyMapRef.current[pendingTrackId];
        delete pendingSendMapRef.current[pendingTrackId];
        delete pendingReplyMapRef.current[pendingTrackId];
        if (pendingAckTimersRef.current[pendingTrackId]) {
          clearTimeout(pendingAckTimersRef.current[pendingTrackId]);
          delete pendingAckTimersRef.current[pendingTrackId];
        }
        if (pending?.tempId) {
          setMessages((currentMessages) => currentMessages.map((message) => (
            getMessageId(message) === pending.tempId
              ? { ...message, status: 'error' }
              : message
          )));
        }
        pendingPvRef.current = null;
        toast.error(errorMessage || 'Unable to create conversation.');
        return;
      }

      if (!trackId) return;
      const pending = pendingSendMapRef.current[trackId]
        || pendingReplyMapRef.current[trackId];
      if (!pending?.tempId) return;
      delete pendingSendMapRef.current[trackId];
      delete pendingReplyMapRef.current[trackId];
      if (pendingAckTimersRef.current[pending.tempId]) {
        clearTimeout(pendingAckTimersRef.current[pending.tempId]);
        delete pendingAckTimersRef.current[pending.tempId];
      }
      setMessages((prev) =>
        prev.map((m) =>
          getMessageId(m) === pending.tempId ? { ...m, status: 'error' } : m
        )
      );
    };
  return { handleMessageReceiveReply, handleMessageSendAck, handleMessageSendError, handleMessageSendReplyAck, handleMessageSendReplyError };
}
