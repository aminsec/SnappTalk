import toast from 'react-hot-toast';
import { getConversationId, getMessageId } from '../../../../utils/chatHelpers';

export function createDeleteHandlers({ activeConversationIdRef, contactsRef, deleteConversationTimeoutRef, messagesRef, navigate, pendingDeleteRef, pendingMessagesRef, refreshContacts, setContacts, setDeleteConfirm, setIsDeletingConversation, setIsMobileChatOpen, setMessages, setSelectedChat, setUnreadCount, setUnreadCounts, unreadCountsRef }: any) {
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
  return { handleConversationDeleteAck, handleConversationDeleteError, handleConversationDeleted, handleMessageDeleteAck, handleMessageDeleteError, handleMessageDeleted };
}
