import { useCallback } from 'react';
import toast from 'react-hot-toast';
import { SOCKET_EVENTS } from '@/shared/state/socketEvents';
import { MAX_MESSAGE_LENGTH, createOptimisticId, getConversationId, getMessageId, buildReplyPreview } from '../../../utils/chatHelpers';

export function useChatMessaging({
  activeConversationIdRef,
  contactsRef,
  deleteLastMessageAlert,
  deleteMessageForEveryone,
  editingMessage,
  markMessageAsEntering,
  mediaDimensionsRef,
  mediaUploadTasksRef,
  messageDeleteConfirm,
  messageInput,
  messageInputRef,
  messagesRef,
  pendingAckTimersRef,
  pendingDeleteRef,
  pendingEditRef,
  pendingPvMediaCreationsRef,
  pendingPvRef,
  pendingReplyMapRef,
  pendingSendMapRef,
  promotePendingConversation,
  refreshContacts,
  rememberMediaDimensions,
  replyingToMessage,
  scrollToBottom,
  selectedChat,
  selectedChatRef,
  sendMediaMessageRef,
  setContacts,
  setDeleteLastMessageAlert,
  setDeleteMessageForEveryone,
  setEditingMessage,
  setMessageContextMenu,
  setMessageDeleteConfirm,
  setMessages,
  setMessagesConversationId,
  setReplyingToMessage,
  shouldAutoScrollRef,
  socket,
  updateMessageInput,
  user,
}: any) {
  const handleSendMessage = useCallback(() => {
    const content = messageInput.trim();
    if (!content) {
      return;
    }
    if (content.length > MAX_MESSAGE_LENGTH) {
      return;
    }

    if (!selectedChat) {
      toast.error('Please select a chat first.');
      return;
    }

    const conversationId = getConversationId(selectedChat);
    if (!conversationId) {
      toast.error('Invalid conversation.');
      return;
    }

    const isPendingPv = selectedChat?.type === 'pv'
      && conversationId.toString().startsWith('temp-');
    const contactUserId = selectedChat?.contact_info?._id
      || selectedChat?.contact_info?.id;

    if (!socket?.connected) {
      toast.error('Not connected. Your message is still in the composer.');
      return;
    }
    if (isPendingPv && !contactUserId) {
      toast.error('Unable to start this conversation.');
      return;
    }

    // Clear reply immediately once the message is ready to send.
    setReplyingToMessage(null);

    const optimisticId = createOptimisticId();
    const replyTo = replyingToMessage
      ? buildReplyPreview(replyingToMessage)
      : null;
    const optimisticMessage = {
      _id: optimisticId,
      id: optimisticId,
      client_id: optimisticId,
      conversation_id: conversationId,
      sender: user?._id || user?.id,
      type: 'text',
      content,
      created_at: new Date().toISOString(),
      edited: false,
      reply_to: replyTo,
      status: 'pending',
      seen: false,
    };

    markMessageAsEntering(optimisticId);
    if (replyTo) {
      pendingReplyMapRef.current[optimisticId] = {
        tempId: optimisticId,
        conversationId: conversationId.toString(),
        replyToId: replyTo.messageId,
      };
      if (pendingAckTimersRef.current[optimisticId]) {
        clearTimeout(pendingAckTimersRef.current[optimisticId]);
      }
      pendingAckTimersRef.current[optimisticId] = setTimeout(() => {
        setMessages((prev) =>
          prev.map((m) =>
            getMessageId(m) === optimisticId ? { ...m, status: 'error' } : m
          )
        );
      }, 60000);
    } else {
      pendingSendMapRef.current[optimisticId] = {
        tempId: optimisticId,
        conversationId: conversationId.toString(),
      };
      if (pendingAckTimersRef.current[optimisticId]) {
        clearTimeout(pendingAckTimersRef.current[optimisticId]);
      }
      pendingAckTimersRef.current[optimisticId] = setTimeout(() => {
        setMessages((prev) =>
          prev.map((m) =>
            getMessageId(m) === optimisticId ? { ...m, status: 'error' } : m
          )
        );
      }, 60000);
    }

    const conversationIdStr = conversationId.toString();
    setContacts((prev) => {
      const next = [...prev];
      const idx = next.findIndex((c) => getConversationId(c)?.toString() === conversationIdStr);
      if (idx === -1) return prev;

      const chat = next[idx];
      next[idx] = {
        ...chat,
        last_message: {
          content,
          type: 'text',
          sender: user?.username || chat?.last_message?.sender || '',
          when: optimisticMessage.created_at,
          message_id: optimisticId,
          sender_id: user?._id || user?.id,
        },
      };

      const [moved] = next.splice(idx, 1);
      next.unshift(moved);
      return next;
    });

    setMessages((prev) => [...prev, optimisticMessage]);
    updateMessageInput('');
    shouldAutoScrollRef.current = true;
    setMessagesConversationId(conversationId.toString());
    scrollToBottom();

    try {
      if (!socket || !socket.connected) {
        throw new Error('Not connected.');
      }

      if (isPendingPv && !contactUserId) {
        throw new Error('Unable to start this conversation.');
      }

      if (isPendingPv && contactUserId) {
        const pendingMediaCreation = pendingPvMediaCreationsRef.current.get(
          conversationId.toString()
        );
        if (pendingMediaCreation) {
          void pendingMediaCreation.conversationPromise
            .then((resolvedConversationId) => {
              if (!socket || !socket.connected) {
                throw new Error('Not connected.');
              }
              if (pendingSendMapRef.current[optimisticId]) {
                pendingSendMapRef.current[optimisticId].conversationId = resolvedConversationId;
              }
              if (pendingReplyMapRef.current[optimisticId]) {
                pendingReplyMapRef.current[optimisticId].conversationId = resolvedConversationId;
              }
              if (replyTo) {
                socket.emit(SOCKET_EVENTS.MESSAGE_SEND_REPLY, {
                  conversation_id: resolvedConversationId,
                  message_text: content,
                  reply_to: replyTo.messageId,
                  track_id: optimisticId,
                  message_type: 'text',
                });
                return;
              }
              socket.emit(SOCKET_EVENTS.MESSAGE_SEND, {
                conversation_id: resolvedConversationId,
                message_text: content,
                track_id: optimisticId,
                message_type: 'text',
              });
            })
            .catch((error) => {
              console.error('Failed to send message after creating conversation:', error);
              delete pendingSendMapRef.current[optimisticId];
              delete pendingReplyMapRef.current[optimisticId];
              if (pendingAckTimersRef.current[optimisticId]) {
                clearTimeout(pendingAckTimersRef.current[optimisticId]);
                delete pendingAckTimersRef.current[optimisticId];
              }
              setMessages((currentMessages) => currentMessages.map((message) => (
                getMessageId(message) === optimisticId
                  ? { ...message, status: 'error' }
                  : message
              )));
              toast.error('Unable to send message right now.');
            });
          return;
        }

        pendingPvRef.current = {
          tempId: conversationId,
          contactUserId,
          trackId: optimisticId,
          messageText: content,
        };
        socket.emit(
          SOCKET_EVENTS.NEW_PV_CONVERSATION,
          {
            new_user_id: contactUserId,
            message_text: content,
            date: new Date().toISOString(),
            track_id: optimisticId,
            message_type: 'text',
          },
          (ack) => {
            if (!ack?.ok) {
              delete pendingSendMapRef.current[optimisticId];
              delete pendingReplyMapRef.current[optimisticId];
              clearTimeout(pendingAckTimersRef.current[optimisticId]);
              delete pendingAckTimersRef.current[optimisticId];
              setMessages((currentMessages) => currentMessages.map((message) => (
                getMessageId(message) === optimisticId
                  ? { ...message, status: 'error' }
                  : message
              )));
              toast.error(ack?.error || 'Unable to send message.');
              return;
            }

            const newConversationId = ack?.conversationId || ack?.conversation?._id || ack?.conversation?.id;
            if (newConversationId) {
              promotePendingConversation(conversationId, newConversationId);
            } else {
              refreshContacts();
            }

            const serverMessage = ack?.message;
            const serverMessageId = getMessageId(serverMessage);
            if (!serverMessage || !serverMessageId) {
              return;
            }

            if (serverMessage?.attachment_key && mediaDimensionsRef.current[optimisticId]) {
              rememberMediaDimensions(serverMessage.attachment_key, mediaDimensionsRef.current[optimisticId]);
            }
            setMessages((prev) =>
              prev.map((m) => {
                const mid = getMessageId(m);
                if (mid === optimisticId) {
                  return {
                    ...serverMessage,
                    local_preview: m.local_preview || serverMessage.local_preview,
                    client_id: m.client_id || optimisticId,
                  };
                }
                return m;
              })
            );
          }
        );
        return;
      }

      if (replyTo) {
        socket.emit(
          SOCKET_EVENTS.MESSAGE_SEND_REPLY,
          {
            conversation_id: conversationId.toString(),
            message_text: content,
            reply_to: replyTo.messageId,
            track_id: optimisticId,
            message_type: 'text',
          }
        );
      } else {
        socket.emit(
          SOCKET_EVENTS.MESSAGE_SEND,
          {
            conversation_id: conversationId,
            message_text: content,
            track_id: optimisticId,
            message_type: 'text',
          }
        );
      }
    } catch (err) {
      console.error('Failed to emit socket message:', err);
      delete pendingSendMapRef.current[optimisticId];
      delete pendingReplyMapRef.current[optimisticId];
      clearTimeout(pendingAckTimersRef.current[optimisticId]);
      delete pendingAckTimersRef.current[optimisticId];
      setMessages((currentMessages) => currentMessages.map((message) => (
        getMessageId(message) === optimisticId ? { ...message, status: 'error' } : message
      )));
      toast.error('Unable to send message right now.');
    }
  }, [
    messageInput,
    promotePendingConversation,
    replyingToMessage,
    scrollToBottom,
    selectedChat,
    markMessageAsEntering,
    updateMessageInput,
    socket,
    user?.id,
  ]);

  const handleEditSubmit = useCallback(() => {
    const content = messageInput.trim();
    const msg = editingMessage;
    if (!msg) return;
    if (!content) {
      toast.error('Message cannot be empty.');
      return;
    }
    if (content.length > MAX_MESSAGE_LENGTH) {
      return;
    }

    const messageId = getMessageId(msg);
    const conversationId = getConversationId(selectedChat);
    if (!socket || !socket.connected || !messageId || !conversationId) {
      toast.error('Not connected.');
      return;
    }

    // Optimistic UI update
    setMessages((prev) =>
      prev.map((m) => (getMessageId(m) === messageId ? { ...m, content, edited: true } : m))
    );

    pendingEditRef.current = {
      messageId,
      previousContent: msg?.content || msg?.text || '',
    };

    socket.emit(SOCKET_EVENTS.MESSAGE_EDIT, {
      message_id: messageId,
      new_message: content,
    });

    setEditingMessage(null);
    updateMessageInput('');
  }, [editingMessage, messageInput, selectedChat, socket, updateMessageInput]);

  const handleEditCancel = useCallback(() => {
    setEditingMessage(null);
    updateMessageInput('');
    requestAnimationFrame(() => messageInputRef.current?.focus());
  }, [updateMessageInput]);

  const performDeleteMessage = useCallback(
    (message, scope = 'me') => {
      const messageId = getMessageId(message);
      if (!messageId) return;
      if (!socket?.connected) {
        toast.error('Not connected. The message was not deleted.');
        return;
      }

      // Optimistic remove
      setMessages((prev) => {
        const index = prev.findIndex((m) => getMessageId(m) === messageId);
        if (index !== -1) {
          const isLastMessage = index === prev.length - 1;
          const nextLastMessage = isLastMessage ? prev[prev.length - 2] : null;
          const conversationId = (prev[index]?.conversation_id || prev[index]?.conversationId)?.toString()
            || getConversationId(selectedChatRef.current)?.toString();
          const previousLastMessage = conversationId
            ? contactsRef.current.find(
                (chat) => getConversationId(chat)?.toString() === conversationId
              )?.last_message
            : null;
          pendingDeleteRef.current.set(messageId.toString(), {
            message: prev[index],
            index,
            conversationId,
            wasLast: isLastMessage,
            nextLastMessage,
            previousLastMessage,
          });
        }
        return prev.filter((m) => getMessageId(m) !== messageId);
      });
      setMessageContextMenu(null);

      if (!socket || !socket.connected) {
        toast.error('Not connected.');
        return;
      }

      if (scope === 'all') {
        socket.emit(SOCKET_EVENTS.MESSAGE_DELETE_FOR_ALL, {
          message_id: messageId,
        });
      } else {
        socket.emit(SOCKET_EVENTS.MESSAGE_DELETE_FOR_ME, {
          message_id: messageId,
        });
      }
    },
    [selectedChat, socket]
  );

  const handleDeleteMessage = useCallback(
    (message) => {
      if (!message) return;
      const activeConversationIdStr = activeConversationIdRef.current?.toString();
      const messageConversationId = (message?.conversation_id || message?.conversationId)?.toString();
      const conversationIdStr = messageConversationId || activeConversationIdStr;
      const isActiveConversation = conversationIdStr
        && activeConversationIdStr
        && conversationIdStr === activeConversationIdStr;
      const totalMessages = isActiveConversation ? messagesRef.current.length : 0;
      const isOnlyMessage = isActiveConversation && totalMessages === 1;
      const contactName = selectedChatRef.current?.type === 'pv'
        ? (selectedChatRef.current?.contact_info?.username || 'contact')
        : (selectedChatRef.current?.group_name || 'this conversation');

      if (isOnlyMessage) {
        setDeleteLastMessageAlert({
          open: true,
          message,
          contactName,
        });
        setMessageContextMenu(null);
        return;
      }

      // Ask the user whether to delete for themselves or for everyone
      setMessageDeleteConfirm({ open: true, message });
      setDeleteMessageForEveryone(false);
      setMessageContextMenu(null);
    },
    []
  );

  const handleConfirmDeleteMessage = useCallback(() => {
    if (messageDeleteConfirm?.message) {
      performDeleteMessage(
        messageDeleteConfirm.message,
        deleteMessageForEveryone ? 'all' : 'me'
      );
    }
    setMessageDeleteConfirm({ open: false, message: null });
    setDeleteMessageForEveryone(false);
  }, [messageDeleteConfirm, deleteMessageForEveryone, performDeleteMessage]);

  const handleCancelDeleteMessage = useCallback(() => {
    setMessageDeleteConfirm({ open: false, message: null });
    setDeleteMessageForEveryone(false);
  }, []);

  const handleConfirmDeleteLastMessage = useCallback(() => {
    if (deleteLastMessageAlert?.message) {
      performDeleteMessage(deleteLastMessageAlert.message);
    }
    setDeleteLastMessageAlert({ open: false, message: null, contactName: '' });
  }, [deleteLastMessageAlert, performDeleteMessage]);

  const handleCancelDeleteLastMessage = useCallback(() => {
    setDeleteLastMessageAlert({ open: false, message: null, contactName: '' });
  }, []);

  const handleReplyToMessage = useCallback((message) => {
    setReplyingToMessage(message);
    setMessageContextMenu(null);
    requestAnimationFrame(() => messageInputRef.current?.focus());
  }, []);

  const handleResendMessage = useCallback((message) => {
    const conversationId = message?.conversation_id;
    const content = message?.content || message?.text;
    if (!conversationId) {
      toast.error('Unable to resend message.');
      return;
    }

    if (!socket || !socket.connected) {
      toast.error('Not connected.');
      return;
    }

    const messageId = getMessageId(message);
    const replyToId = message?.reply_to?.messageId
      || message?.reply_to?.message_id
      || message?.reply_to
      || message?.replyTo?.messageId
      || null;
    const attachmentKey = message?.attachment_key;
    const messageType = message?.type || 'text';
    const mediaTask = messageId
      ? mediaUploadTasksRef.current.get(messageId.toString())
      : null;
    const isMedia = Boolean(attachmentKey || message?.local_preview || mediaTask);

    if (isMedia && messageId) {
      if (mediaTask && sendMediaMessageRef.current) {
        void sendMediaMessageRef.current({
          file: mediaTask.file || null,
          prepareFile: mediaTask.prepareFile,
          type: mediaTask.type || messageType,
          previewUrl: mediaTask.previewUrl || message?.local_preview,
          caption: mediaTask.caption ?? content ?? '',
          replyTo: mediaTask.replyTo,
          fileName: mediaTask.fileName || message?.file_name,
          mimeType: mediaTask.mimeType || message?.mime_type,
          fileSize: mediaTask.fileSize || message?.file_size,
          attachmentKey: mediaTask.attachmentKey || '',
          optimisticId: messageId,
        });
        return;
      }
    }

    if (messageId) {
      setMessages((prev) =>
        prev.map((m) =>
          getMessageId(m) === messageId ? { ...m, status: 'pending' } : m
        )
      );
      if (replyToId) {
        pendingReplyMapRef.current[messageId] = {
          tempId: messageId,
          conversationId: conversationId.toString(),
          replyToId,
        };
        if (pendingAckTimersRef.current[messageId]) {
          clearTimeout(pendingAckTimersRef.current[messageId]);
        }
        pendingAckTimersRef.current[messageId] = setTimeout(() => {
          setMessages((prev) =>
            prev.map((m) =>
              getMessageId(m) === messageId ? { ...m, status: 'error' } : m
            )
          );
        }, 60000);
      } else {
        pendingSendMapRef.current[messageId] = {
          tempId: messageId,
          conversationId: conversationId.toString(),
        };
        if (pendingAckTimersRef.current[messageId]) {
          clearTimeout(pendingAckTimersRef.current[messageId]);
        }
        pendingAckTimersRef.current[messageId] = setTimeout(() => {
          setMessages((prev) =>
            prev.map((m) =>
              getMessageId(m) === messageId ? { ...m, status: 'error' } : m
            )
          );
        }, 60000);
      }
    }

    if (isMedia && replyToId) {
      socket.emit(SOCKET_EVENTS.MESSAGE_SEND_REPLY, {
        conversation_id: conversationId.toString(),
        message_text: content || '',
        reply_to: replyToId,
        track_id: messageId,
        message_type: messageType,
        attachment_key: attachmentKey,
      });
    } else if (isMedia) {
      socket.emit(SOCKET_EVENTS.MESSAGE_SEND, {
        conversation_id: conversationId,
        message_text: content || '',
        track_id: messageId,
        message_type: messageType,
        attachment_key: attachmentKey,
      });
    } else if (replyToId) {
      socket.emit(SOCKET_EVENTS.MESSAGE_SEND_REPLY, {
        conversation_id: conversationId.toString(),
        message_text: content,
        reply_to: replyToId,
        track_id: messageId,
        message_type: 'text',
      });
    } else {
      socket.emit(SOCKET_EVENTS.MESSAGE_SEND, {
        conversation_id: conversationId,
        message_text: content,
        track_id: messageId,
        message_type: 'text',
      });
    }
  }, [socket]);

  return {
    handleCancelDeleteLastMessage,
    handleCancelDeleteMessage,
    handleConfirmDeleteLastMessage,
    handleConfirmDeleteMessage,
    handleDeleteMessage,
    handleEditCancel,
    handleEditSubmit,
    handleReplyToMessage,
    handleResendMessage,
    handleSendMessage,
  };
}
