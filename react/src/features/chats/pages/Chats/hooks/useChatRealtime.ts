import { useEffect } from 'react';
import toast from 'react-hot-toast';
import { SOCKET_EVENTS } from '@/shared/state/socketEvents';
import { getMessagePreviewText, getConversationId, getMessageId, getReplyMessageId, getSenderId, buildReplyPreview } from '../../../utils/chatHelpers';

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

    const storeRecentReceive = (conversationIdStr, signature) => {
      if (!conversationIdStr || !signature) return;
      const now = Date.now();
      const list = recentReceiveRef.current[conversationIdStr] || [];
      recentReceiveRef.current[conversationIdStr] = [...list, { signature, ts: now }]
        .filter((item) => now - item.ts < 4000);
    };

    const hasRecentReceive = (conversationIdStr, signature) => {
      if (!conversationIdStr || !signature) return false;
      const now = Date.now();
      const list = recentReceiveRef.current[conversationIdStr] || [];
      const match = list.some((item) => item.signature === signature && now - item.ts < 4000);
      if (!match) {
        recentReceiveRef.current[conversationIdStr] = list.filter(
          (item) => now - item.ts < 4000
        );
      }
      return match;
    };

    const handleMessageReceive = (payload) => {
      const conversationId = payload?.conversation_id || payload?.conversationId;
      const messageText = payload?.message_text || payload?.message || '';
      const messageType = payload?.message_type || payload?.type || 'text';
      if (!conversationId) {
        return;
      }
      const conversationIdStr = conversationId?.toString();
      const messageId = payload?.message_id;
      const senderId = payload?.sender_id || payload?.sender || payload?.from_user_id || payload?.user_id;
      const when = payload?.when;
      const signature = messageId
        ? `id:${messageId}`
        : (when && senderId
          ? `alt:${senderId}|${messageText}|${when}`
          : '');
      if (hasRecentReceive(conversationIdStr, signature)) {
        return;
      }
      storeRecentReceive(conversationIdStr, signature);

      const resolvedMessageId = messageId || `receive-${Date.now()}`;
      const senderInfo = payload?.sender_info || payload?.senderInfo || null;
      const messageSender = senderInfo?._id
        || senderInfo?.id
        || payload?.sender_id
        || payload?.sender
        || payload?.from_user_id
        || payload?.user_id
        || null;
      const messageWhen = payload?.when ? new Date(payload.when).toISOString() : new Date().toISOString();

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
        sender_info: senderInfo || undefined,
      };

    pendingMessagesRef.current[conversationIdStr] = [
      ...(pendingMessagesRef.current[conversationIdStr] || []),
      message,
    ];

      const selectedConversationId = getConversationId(selectedChatRef.current);
      const selectedConversationIdStr = selectedConversationId?.toString();
      // A conversation only counts as "active" (auto-read, no unread badge) when
      // its pane is actually visible — not merely selected behind a closed mobile pane.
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
        if (conversationIdStr) {
          const fallbackContactInfo = {
            _id: messageSender || undefined,
            id: messageSender || undefined,
            username: payload?.senderUsername || payload?.sender_name || 'New user',
            profile_pic: null,
            status: 'offline',
          };

          setContacts((prev) => {
            const exists = prev.some(
              (c) => getConversationId(c)?.toString() === conversationIdStr
            );
            if (exists) return prev;
            const contactInfo = senderInfo || fallbackContactInfo;
            const newChat = {
              _id: conversationIdStr,
              id: conversationIdStr,
              type: payload?.type === 'group' ? 'group' : 'pv',
              contact_info: contactInfo,
              group_name: payload?.group_name || null,
              group_avatar: payload?.group_avatar || null,
              last_message: {
                content: messageText,
                type: 'text',
                sender: contactInfo?.username || '',
                when: message.created_at,
                message_id: messageId,
                sender_id: messageSender || undefined,
              },
              unread_messages_count: 1,
            };
            return [newChat, ...prev];
          });

          if (!senderInfo && messageSender) {
            const cacheBuster = `cb=${Date.now()}`;
            fetch(`/api/v1/members/${messageSender}/info?${cacheBuster}`, {
              method: 'GET',
              credentials: 'include',
            })
              .then((response) => (response.ok ? response.json() : null))
              .then((data) => {
                const memberInfo = data?.member_info || null;
                if (!memberInfo) return;
                setContacts((prev) =>
                  prev.map((chat) => {
                    const chatId = getConversationId(chat)?.toString();
                    if (chatId !== conversationIdStr) return chat;
                    return {
                      ...chat,
                      contact_info: memberInfo,
                    };
                  })
                );
              })
              .catch(() => {});
          }
        }
        refreshContacts();
        return;
      }

      setContacts((prev) => {
        const next = [...prev];
        const idx = next.findIndex(
          (c) => getConversationId(c)?.toString() === conversationIdStr
        );
        if (idx === -1) {
          return prev;
        }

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
            when: message.created_at,
            message_id: messageId,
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

    const handleMessageSeen = (payload) => {
      const conversationId = payload?.conversation_id || payload?.conversationId;
      const messageId = payload?.message_id || payload?.messageId;
      if (!conversationId || !messageId) return;

      const activeConversationId = activeConversationIdRef.current?.toString();
      const isActiveConversation = activeConversationId === conversationId.toString();

      let seenMessage = null;
      if (isActiveConversation) {
        setMessages((prev) =>
          prev.map((m) => {
            if (getMessageId(m) === messageId) {
              seenMessage = m;
              return { ...m, seen: true };
            }
            return m;
          })
        );
      }
      const conversationIdStr = conversationId.toString();
      setContacts((prev) =>
        prev.map((chat) => {
          const chatId = getConversationId(chat)?.toString();
          if (chatId !== conversationIdStr) return chat;
          const last = chat?.last_message;
          if (!last) return chat;
          const lastId = (last.message_id || last._id || last.id)?.toString();
          const seenId = messageId.toString();
          const lastText = last?.content || last?.text || '';
          const seenText = seenMessage?.content || seenMessage?.text || '';
          const lastTime = new Date(last?.when || last?.created_at || 0).getTime();
          const seenTime = new Date(seenMessage?.created_at || seenMessage?.when || 0).getTime();
          const matchesId = lastId && lastId === seenId;
          const matchesFallback = !matchesId
            && lastText
            && seenText
            && lastText === seenText
            && (!lastTime || !seenTime || Math.abs(lastTime - seenTime) < 60000);
          const isMineLast = last?.sender && last.sender === userRef.current?.username;
          const shouldMarkSeen = matchesId || matchesFallback || (!lastId && isMineLast);
          if (!shouldMarkSeen) return chat;
          return {
            ...chat,
            last_message: {
              ...last,
              seen: true,
              message_id: lastId || seenId,
            },
          };
        })
      );
      const seenSet = seenSentRef.current[conversationIdStr] || new Set();
      seenSet.add(messageId);
      seenSentRef.current[conversationIdStr] = seenSet;
    };

    const handleMessageNew = (payload) => {
      const message = payload?.message;
      const conversationId = payload?.conversationId || payload?.conversation_id || message?.conversation_id;
      const messageId = getMessageId(message);
      if (!message || !conversationId || !messageId) {
        return;
      }
      const conversationIdStr = conversationId?.toString();
      const messageText = message?.content || message?.text || '';
      const signature = messageId ? `id:${messageId}` : '';
      if (hasRecentReceive(conversationIdStr, signature)) {
        return;
      }
      storeRecentReceive(conversationIdStr, signature);

      setContacts((prev) => {
        const next = [...prev];
        const idx = next.findIndex((c) => getConversationId(c) === conversationId);
        if (idx === -1) return prev;

        const chat = next[idx];
        const existingLast = chat?.last_message;
        const existingText = existingLast?.content || existingLast?.text || '';
        const incomingText = getMessagePreviewText(message);
        const existingTime = new Date(existingLast?.when || existingLast?.created_at || 0).getTime();
        const incomingTime = new Date(message?.created_at || message?.when || 0).getTime();
        const shouldPreserveWhen = existingText
          && incomingText
          && existingText === incomingText
          && existingTime
          && incomingTime
          && existingTime > incomingTime;
        const resolvedWhen = shouldPreserveWhen
          ? existingLast?.when
          : (message?.created_at || new Date().toISOString());

        next[idx] = {
          ...chat,
          last_message: {
            content: incomingText,
            type: message?.type ?? 'text',
            sender: message?.sender_info?.username
              || payload?.senderUsername
              || payload?.sender_name
              || message?.sender_name
              || chat?.last_message?.sender
              || '',
            when: resolvedWhen,
            message_id: messageId,
            sender_id: getSenderId(message),
          },
        };

        const [moved] = next.splice(idx, 1);
        next.unshift(moved);
        return next;
      });

      const activeConversationId = activeConversationIdRef.current;
      if (activeConversationId && activeConversationId.toString() === conversationIdStr) {
        const incomingSenderId = getSenderId(message)?.toString();
        const currentUserId = userRef.current?.id?.toString();
        const isFromMe = currentUserId && incomingSenderId && currentUserId === incomingSenderId;
        const incomingTime = new Date(message?.created_at || message?.when || 0).getTime();
        let matchedTempId = null;
        let wasExisting = false;
        setMessages((prev) => {
          const exists = prev.some((m) => getMessageId(m) === messageId);
          if (exists) {
            wasExisting = true;
            return prev;
          }

          let replaced = false;
          const replacedList = prev.map((m) => {
            const mid = getMessageId(m)?.toString() || '';
            const content = m?.content || m?.text || '';
            const mTime = new Date(m?.created_at || m?.when || 0).getTime();
            const sameConv = m?.conversation_id?.toString() === conversationIdStr;
            if (!replaced && isFromMe && sameConv && content === messageText) {
              const isOptimistic = mid.startsWith('optimistic-') || m?.status === 'pending';
              const closeInTime = !incomingTime || !mTime || Math.abs(incomingTime - mTime) <= 60000;
              if (isOptimistic && closeInTime) {
                matchedTempId = mid;
                replaced = true;
                return {
                  ...message,
                  client_id: mid,
              local_preview: m.local_preview || message.local_preview,
              file_name: message.file_name || m.file_name,
              mime_type: message.mime_type || m.mime_type,
              file_size: message.file_size || m.file_size,
                };
              }
            }

            if (!mid.startsWith('receive-')) return m;
            const senderId = getSenderId(m)?.toString();
            if (!senderId || senderId !== incomingSenderId) return m;
            if (content !== messageText) return m;
            if (incomingTime && mTime && Math.abs(incomingTime - mTime) > 60000) return m;
            replaced = true;
            return message;
          });

          return replaced ? replacedList : [...replacedList, message];
        });
        if (matchedTempId) {
          if (pendingSendMapRef.current[matchedTempId]) {
            delete pendingSendMapRef.current[matchedTempId];
          }
          mediaUploadTasksRef.current.delete(matchedTempId);
          if (pendingAckTimersRef.current[matchedTempId]) {
            clearTimeout(pendingAckTimersRef.current[matchedTempId]);
            delete pendingAckTimersRef.current[matchedTempId];
          }
        }
        if (matchedTempId || wasExisting) {
          // Skip re-animating when we already rendered this message.
        } else {
          markMessageAsEntering(messageId);
        }
        const pending = pendingMessagesRef.current[conversationIdStr] || [];
        if (pending.length > 0) {
          pendingMessagesRef.current[conversationIdStr] = pending.filter((m) => {
            const senderId = getSenderId(m)?.toString();
            const content = m?.content || m?.text || '';
            if (!senderId || senderId !== getSenderId(message)?.toString()) return true;
            if (content !== messageText) return true;
            const mTime = new Date(m?.created_at || m?.when || 0).getTime();
            const messageTime = new Date(message?.created_at || message?.when || 0).getTime();
            if (messageTime && mTime && Math.abs(messageTime - mTime) > 60000) return true;
            return false;
          });
        }
        if (isNearBottomRef.current) {
          shouldAutoScrollRef.current = true;
        }
      } else {
        const conversationIdStr = conversationId?.toString();
        setUnreadCount(conversationIdStr, (count) => count + 1);
      }
    };

    const handleMessageEdited = (payload) => {
      const messageId = payload?.message_id || payload?.messageId;
      const newMessage = payload?.new_message || payload?.message?.content;
      const conversationId = payload?.conversation_id || payload?.conversationId;
      if (!messageId || typeof newMessage !== 'string') {
        return;
      }

      const conversationIdStr = conversationId?.toString();
      const messageIdStr = messageId.toString();
      const activeConversationIdStr = activeConversationIdRef.current?.toString();
      const isActiveConversation = conversationIdStr
        && activeConversationIdStr === conversationIdStr;
      const lastActiveMessage = messagesRef.current[messagesRef.current.length - 1];
      const isLastActiveMessage = isActiveConversation
        && lastActiveMessage
        && getMessageId(lastActiveMessage)?.toString() === messageIdStr;
      if (
        !conversationIdStr
        || isActiveConversation
      ) {
        setMessages((prev) =>
          prev.map((m) =>
            getMessageId(m) === messageId
              ? { ...m, content: newMessage, edited: true }
              : m
          )
        );
      }

      if (conversationIdStr) {
        setContacts((prev) =>
          prev.map((chat) => {
            const chatId = getConversationId(chat)?.toString();
            if (chatId !== conversationIdStr) {
              return chat;
            }
            const last = chat?.last_message;
            const lastId = (last?.message_id || last?._id || last?.id)?.toString();
            const shouldUpdateLast = last && (
              lastId === messageIdStr || isLastActiveMessage
            );
            if (!shouldUpdateLast) {
              return chat;
            }
            return {
              ...chat,
              last_message: {
                ...last,
                content: newMessage,
              },
            };
          })
        );
      }
    };

    const handleMessageEditAck = () => {
      pendingEditRef.current = null;
    };

    const handleMessageEditError = (payload) => {
      const message = payload?.message || payload?.error || 'Unable to edit message.';
      const messageId = payload?.message_id || payload?.messageId;
      toast.error(message);
      const pending = pendingEditRef.current;
      const targetId = messageId || pending?.messageId;
      if (targetId) {
        const previousContent = pending?.messageId === targetId
          ? pending?.previousContent
          : null;
        setMessages((prev) =>
          prev.map((m) =>
            getMessageId(m) === targetId
              ? { ...m, content: previousContent ?? m.content, edited: false }
              : m
          )
        );
      }
      pendingEditRef.current = null;
    };

    const handleMessageDeleted = (payload) => {
      const conversationId = payload?.conversationId || payload?.conversation_id;
      const messageId = payload?.message_id || payload?.messageId;
      const isLastMessage = payload?.is_last_message ?? payload?.isLastMessage;
      if (!conversationId || !messageId) return;
      const conversationIdStr = conversationId.toString();
      const isActive = activeConversationIdRef.current === conversationIdStr;
      const deletedIdStr = messageId.toString();
      const stripReplyIfDeleted = (msg) => {
        const reply = msg?.reply_to || msg?.replyTo || msg?.reply_to_message;
        const replyId = reply?.messageId
          || reply?.message_id
          || reply?._id
          || reply?.id;
        if (!replyId || replyId.toString() !== deletedIdStr) return msg;
        return { ...msg, reply_to: null };
      };
      setMessages((prev) =>
        prev
          .filter((m) => getMessageId(m) !== messageId)
          .map(stripReplyIfDeleted)
      );
      if (pendingMessagesRef.current[conversationIdStr]) {
        pendingMessagesRef.current[conversationIdStr] = pendingMessagesRef.current[
          conversationIdStr
        ]
          .filter((m) => getMessageId(m) !== messageId)
          .map(stripReplyIfDeleted);
      }

      if (!isActive && (unreadCountsRef.current[conversationIdStr] || 0) > 0) {
        setUnreadCount(conversationIdStr, (count) => Math.max(0, count - 1));
        setContacts((prev) =>
          prev.map((chat) => {
            const chatId = getConversationId(chat)?.toString();
            if (chatId !== conversationIdStr) return chat;
            const currentUnread = chat?.unread_messages_count ?? chat?.unread_count ?? 0;
            if (!currentUnread) return chat;
            return {
              ...chat,
              unread_messages_count: Math.max(0, currentUnread - 1),
            };
          })
        );
      }

      if (isLastMessage) {
        refreshContacts();
      }
    };

    const handleMessageDeleteAck = (payload) => {
      const messageId = payload?.message_id || payload?.messageId;
      if (!messageId) {
        return;
      }
      const deletedIdStr = messageId.toString();
      const stripReplyIfDeleted = (msg) => {
        const reply = msg?.reply_to || msg?.replyTo || msg?.reply_to_message;
        const replyId = reply?.messageId
          || reply?.message_id
          || reply?._id
          || reply?.id;
        if (!replyId || replyId.toString() !== deletedIdStr) return msg;
        return { ...msg, reply_to: null };
      };
      setMessages((prev) => prev.map(stripReplyIfDeleted));
      Object.keys(pendingMessagesRef.current || {}).forEach((convId) => {
        pendingMessagesRef.current[convId] = (pendingMessagesRef.current[convId] || [])
          .map(stripReplyIfDeleted);
      });
      const pending = pendingDeleteRef.current.get(messageId.toString());
      const conversationIdStr = pending?.conversationId
        || payload?.conversation_id?.toString()
        || payload?.conversationId?.toString();
      if (conversationIdStr) {
        const lastIsDeleted = contactsRef.current.some((chat) => {
          const chatId = getConversationId(chat)?.toString();
          if (chatId !== conversationIdStr) return false;
          const lastId = (chat.last_message?.message_id || chat.last_message?._id || chat.last_message?.id)?.toString();
          return lastId === messageId.toString();
        });
        if (lastIsDeleted || pending?.wasLast) {
          const activeConversationIdStr = activeConversationIdRef.current?.toString();
          if (activeConversationIdStr && activeConversationIdStr === conversationIdStr) {
            const lastMessage = pending?.nextLastMessage
              || messagesRef.current[messagesRef.current.length - 1];
            setContacts((prev) =>
              prev.map((chat) => {
                const chatId = getConversationId(chat)?.toString();
                if (chatId !== conversationIdStr) return chat;
                if (!lastMessage) {
                  return {
                    ...chat,
                    last_message: {
                      content: '',
                      type: 'text',
                      sender: chat?.last_message?.sender || '',
                      when: '',
                      message_id: null,
                    },
                  };
                }
                return {
                  ...chat,
                  last_message: {
                    content: lastMessage?.content || lastMessage?.text || '',
                    type: lastMessage?.type || 'text',
                    sender: lastMessage?.sender_username || lastMessage?.sender_name || lastMessage?.sender || chat?.last_message?.sender || '',
                    when: lastMessage?.created_at || lastMessage?.when || '',
                    message_id: getMessageId(lastMessage),
                    sender_id: lastMessage?.sender || lastMessage?.sender_id || lastMessage?.from_user_id,
                  },
                };
              })
            );
          } else {
            refreshContacts();
          }
        }
      }
      pendingDeleteRef.current.delete(messageId.toString());
    };

    const handleMessageDeleteError = (payload) => {
      const messageId = payload?.message_id || payload?.messageId;
      const errorMessage = payload?.message || payload?.error || 'Unable to delete message.';
      toast.error(errorMessage);
      if (!messageId) return;
      const pending = pendingDeleteRef.current.get(messageId.toString());
      if (pending?.message) {
        setMessages((prev) => {
          const next = [...prev];
          const insertIndex = Math.min(pending.index, next.length);
          next.splice(insertIndex, 0, pending.message);
          return next;
        });
        if (pending?.wasLast && pending?.conversationId) {
          setContacts((prev) =>
            prev.map((chat) => {
              const chatId = getConversationId(chat)?.toString();
              if (chatId !== pending.conversationId) return chat;
              if (!pending.previousLastMessage) return chat;
              return {
                ...chat,
                last_message: pending.previousLastMessage,
              };
            })
          );
        }
        pendingDeleteRef.current.delete(messageId.toString());
      }
    };

    const handleConversationDeleted = (payload) => {
      const conversationId = payload?.conversationId || payload?.conversation_id;
      if (!conversationId) return;

      setContacts((prev) => prev.filter((c) => getConversationId(c) !== conversationId));
      setUnreadCounts((prev) => {
        const next = { ...prev };
        delete next[conversationId];
        return next;
      });

      if (activeConversationIdRef.current?.toString() === conversationId.toString()) {
        setSelectedChat(null);
        setMessages([]);
        setIsMobileChatOpen(false);
        navigate('/chats', { replace: true });
      }
    };

    const handleConversationDeleteAck = (payload) => {
      const conversationId = payload?.conversation_id || payload?.conversationId;
      const message = payload?.message;
      if (!conversationId) {
        setIsDeletingConversation(false);
        return;
      }
      if (deleteConversationTimeoutRef.current) {
        clearTimeout(deleteConversationTimeoutRef.current);
        deleteConversationTimeoutRef.current = null;
      }
      handleConversationDeleted({ conversation_id: conversationId });
      toast.success(message || 'Conversation deleted.');
      setDeleteConfirm({ open: false, conversationId: null });
      setIsDeletingConversation(false);
    };

    const handleConversationDeleteError = (payload) => {
      const message = payload?.message || payload?.error || 'Unable to delete conversation.';
      toast.error(message);
      if (deleteConversationTimeoutRef.current) {
        clearTimeout(deleteConversationTimeoutRef.current);
        deleteConversationTimeoutRef.current = null;
      }
      setIsDeletingConversation(false);
    };

    const handleGenericMessage = (payload) => {
      const messageText = payload?.message;
      const newConversationId = payload?.conversationId || payload?.conversation_id;
      const pending = pendingPvRef.current;
      if (messageText !== 'Conversation created' || !newConversationId || !pending?.tempId) {
        return;
      }

      const tempId = pending.tempId;
      promotePendingConversation(tempId, newConversationId);
      if (pending.mediaCreation) {
        pending.mediaCreation.creatorMessageHandled = true;
        pending.mediaCreation.resolveConversation(newConversationId.toString());
      }
      pendingPvRef.current = null;
    };

    const handleNewPvConversation = (payload) => {
      const conversationId = payload?.conversation_id || payload?.conversationId;
      if (!conversationId) {
        return;
      }
      refreshContacts();
    };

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
    const handleStatusOnline = (payload) => {
      const userId = payload?.user_id;
      if (!userId) return;
      const timer = statusOfflineTimersRef.current[userId];
      if (timer) {
        clearTimeout(timer);
        delete statusOfflineTimersRef.current[userId];
      }
      updateContactStatus(userId, 'online');
    };
    const handleStatusOffline = (payload) => {
      const userId = payload?.user_id;
      if (!userId) return;
      const existing = statusOfflineTimersRef.current[userId];
      if (existing) {
        clearTimeout(existing);
      }
      statusOfflineTimersRef.current[userId] = setTimeout(() => {
        updateContactStatus(userId, 'offline');
        delete statusOfflineTimersRef.current[userId];
      }, 5000);
    };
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
