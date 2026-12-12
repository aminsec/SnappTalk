import toast from 'react-hot-toast';
import { getMessagePreviewText, getConversationId, getMessageId, getSenderId } from '../../../../utils/chatHelpers';

export function createMessageHandlers({ hasRecentReceive, storeRecentReceive, activeConversationIdRef, isNearBottomRef, markMessageAsEntering, mediaUploadTasksRef, messagesRef, pendingAckTimersRef, pendingEditRef, pendingMessagesRef, pendingSendMapRef, seenSentRef, setContacts, setMessages, setUnreadCount, shouldAutoScrollRef, userRef }: any) {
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
  return { handleMessageEditAck, handleMessageEditError, handleMessageEdited, handleMessageNew, handleMessageSeen };
}
