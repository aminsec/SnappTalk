import { getMessagePreviewText, getConversationId } from '../../../../utils/chatHelpers';

export function createReceiveHandlers({ contactsRef, flushPendingMessages, isChatViewVisibleRef, isNearBottomRef, markMessageAsEntering, pendingMessagesRef, recentReceiveRef, refreshContacts, selectedChatRef, setContacts, setMessagesConversationId, setUnreadCount, shouldAutoScrollRef }: any) {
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
  return { handleMessageReceive, hasRecentReceive, storeRecentReceive };
}
