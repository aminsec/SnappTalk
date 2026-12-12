import React, { useState, useEffect, useRef } from 'react';
import { useCallback } from 'react';
import toast from 'react-hot-toast';
import { SOCKET_EVENTS } from '@/shared/state/socketEvents';
import { MAX_FILE_SIZE, MAX_MEDIA_BATCH, createOptimisticId, getMessagePreviewText, getConversationId, getMessageId, uploadMediaFile, getBackendMessageType, getMediaTypeFromFile, isAudioFile, buildReplyPreview, sniffMediaDimensions } from '../../../utils/chatHelpers';

export function useChatMediaUpload({ conversationAliasRef, markMessageAsEntering, mediaDimensionsRef, messagesRef, pendingAckTimersRef, pendingPvRef, pendingReplyMapRef, pendingSendMapRef, refreshContacts, rememberMediaDimensions, replyingToMessage, scrollToBottom, selectedChat, setContacts, setIsMediaPickerOpen, setIsOptionsMenuOpen, setMessages, setReplyingToMessage, shouldAutoScrollRef, socket, user }: any) {
  // Per-message upload progress (optimisticId -> 0..100) for media messages
  const [mediaUploadProgress, setMediaUploadProgress] = useState({});

  const [pendingMediaItems, setPendingMediaItems] = useState([]);

  const [selectedPendingMediaId, setSelectedPendingMediaId] = useState(null);

  const pendingPvMediaCreationsRef = useRef(new Map());

  const pendingPvMediaCreationQueueRef = useRef(Promise.resolve());

  const mediaUploadRequestsRef = useRef(new Map());

  const mediaUploadTasksRef = useRef(new Map());

  const sendMediaMessageRef = useRef(null);

  const isDispatchingPendingMediaRef = useRef(false);

  const openAttachmentPicker = useCallback((inputId) => {
    document.getElementById(inputId)?.click();
    setIsOptionsMenuOpen(false);
  }, []);

  const handleUploadMediaClick = useCallback(() => {
    openAttachmentPicker('media-upload');
  }, [openAttachmentPicker]);

  const handleUploadFileClick = useCallback(() => {
    openAttachmentPicker('file-upload');
  }, [openAttachmentPicker]);

  const handleUploadMusicClick = useCallback(() => {
    openAttachmentPicker('audio-upload');
  }, [openAttachmentPicker]);

  // Location sharing needs a backend message contract before the browser permission is useful.
  const handleSendLocationClick = useCallback(() => {
    setIsOptionsMenuOpen(false);
    toast('Location sharing will be available soon.');
  }, []);

  const handleCancelMediaUpload = useCallback((optimisticId) => {
    if (!optimisticId) return;

    const request = mediaUploadRequestsRef.current.get(optimisticId);
    const task = mediaUploadTasksRef.current.get(optimisticId);
    request?.abort();

    mediaUploadRequestsRef.current.delete(optimisticId);
    mediaUploadTasksRef.current.delete(optimisticId);
    delete pendingSendMapRef.current[optimisticId];
    delete pendingReplyMapRef.current[optimisticId];

    if (pendingAckTimersRef.current[optimisticId]) {
      clearTimeout(pendingAckTimersRef.current[optimisticId]);
      delete pendingAckTimersRef.current[optimisticId];
    }

    if (pendingPvRef.current?.trackId === optimisticId) {
      pendingPvRef.current = null;
    }

    setMessages((currentMessages) => currentMessages.filter(
      (message) => getMessageId(message)?.toString() !== optimisticId.toString()
    ));
    setMediaUploadProgress((currentProgress) => {
      const nextProgress = { ...currentProgress };
      delete nextProgress[optimisticId];
      return nextProgress;
    });

    if (task?.previewUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(task.previewUrl);
    }

    refreshContacts();
  }, [refreshContacts]);

  const sendMediaMessage = useCallback(
    async ({
      file,
      prepareFile,
      type,
      previewUrl,
      caption,
      replyTo: replyToOverride,
      fileName,
      mimeType,
      fileSize,
      attachmentKey: attachmentKeyOverride,
      optimisticId: optimisticIdOverride,
    }: {
      file?: File;
      prepareFile?: () => Promise<File>;
      type: string;
      previewUrl?: string;
      caption?: string;
      replyTo?: any;
      fileName?: string;
      mimeType?: string;
      fileSize?: number;
      attachmentKey?: string;
      optimisticId?: string;
    }) => {
      if (!file && typeof prepareFile !== 'function' && !attachmentKeyOverride) return;

      if (!selectedChat) {
        toast.error('Please select a chat before sending media.');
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

      if (file?.size > MAX_FILE_SIZE || fileSize > MAX_FILE_SIZE) {
        toast.error('File size must be less than 20MB.');
        return;
      }

      const replyTo = replyToOverride !== undefined
        ? buildReplyPreview(replyToOverride)
        : replyingToMessage
          ? buildReplyPreview(replyingToMessage)
          : null;

      setReplyingToMessage(null);

      const optimisticId = optimisticIdOverride || createOptimisticId();
      const backendType = getBackendMessageType(type);
      const existingMessage = messagesRef.current.find(
        (message) => getMessageId(message)?.toString() === optimisticId.toString()
      );
      const resolvedFileName = fileName
        || file?.name
        || existingMessage?.file_name
        || `${backendType || 'media'}`;
      const resolvedMimeType = mimeType
        || file?.type
        || existingMessage?.mime_type
        || '';
      const resolvedFileSize = fileSize ?? file?.size ?? existingMessage?.file_size ?? 0;
      const optimisticMessage = {
        ...existingMessage,
        _id: optimisticId,
        id: optimisticId,
        client_id: optimisticId,
        conversation_id: existingMessage?.conversation_id || conversationId,
        sender: user?._id || user?.id,
        type: backendType,
        content: caption ?? existingMessage?.content ?? '',
        created_at: existingMessage?.created_at || new Date().toISOString(),
        edited: false,
        reply_to: replyTo,
        local_preview: previewUrl,
        file_name: resolvedFileName,
        mime_type: resolvedMimeType,
        file_size: resolvedFileSize,
        status: 'pending',
        seen: false,
      };

      // Sniff media dimensions immediately so optimistic message has proper locked box
      if (previewUrl && ['image', 'video', 'gif'].includes(type)) {
        void sniffMediaDimensions(previewUrl, type).then((dims) => {
          if (dims) {
            rememberMediaDimensions(optimisticId, dims);
            if (attachmentKeyOverride) {
              rememberMediaDimensions(attachmentKeyOverride, dims);
            }
          }
        });
      }

      // Track this message's upload progress (starts at 0)
      setMediaUploadProgress((prev) => ({ ...prev, [optimisticId]: 0 }));
      mediaUploadTasksRef.current.set(optimisticId, {
        conversationId: conversationId.toString(),
        previewUrl,
        file,
        prepareFile,
        type,
        caption: optimisticMessage.content,
        replyTo,
        fileName: resolvedFileName,
        mimeType: resolvedMimeType,
        fileSize: resolvedFileSize,
        attachmentKey: attachmentKeyOverride || '',
      });

      markMessageAsEntering(optimisticId);
      setMessages((prev) => {
        const existingIndex = prev.findIndex(
          (message) => getMessageId(message)?.toString() === optimisticId.toString()
        );
        if (existingIndex === -1) return [...prev, optimisticMessage];
        const next = [...prev];
        next[existingIndex] = optimisticMessage;
        return next;
      });
      shouldAutoScrollRef.current = true;
      scrollToBottom();

      const conversationIdStr = conversationId.toString();
      setContacts((prev) => {
        const next = [...prev];
        const idx = next.findIndex(
          (c) => getConversationId(c)?.toString() === conversationIdStr
        );
        if (idx === -1) return prev;
        const chat = next[idx];
        next[idx] = {
          ...chat,
          last_message: {
            content: getMessagePreviewText(optimisticMessage),
            type: backendType,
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

      const updateProgress = (value) => {
        setMediaUploadProgress((prev) => ({ ...prev, [optimisticId]: value }));
      };

      let uploadCompleted = false;
      try {
        let attachmentKey = attachmentKeyOverride || '';
        if (!attachmentKey) {
          const uploadFile = file || await prepareFile?.();
          if (!uploadFile) {
            throw new Error('Unable to prepare media for upload.');
          }
          if (uploadFile.size > MAX_FILE_SIZE) {
            throw new Error('File size must be less than 20MB.');
          }
          mediaUploadTasksRef.current.set(optimisticId, {
            ...mediaUploadTasksRef.current.get(optimisticId),
            file: uploadFile,
            fileName: uploadFile.name,
            mimeType: uploadFile.type,
            fileSize: uploadFile.size,
          });
          attachmentKey = await uploadMediaFile(uploadFile, {
            onProgress: (value) => updateProgress(Math.min(value, 99)),
            onRequest: (request) => {
              mediaUploadRequestsRef.current.set(optimisticId, request);
            },
          });
          mediaUploadRequestsRef.current.delete(optimisticId);
          if (!attachmentKey) {
            throw new Error('Upload did not return a file key.');
          }
        }
        mediaUploadTasksRef.current.set(optimisticId, {
          ...mediaUploadTasksRef.current.get(optimisticId),
          attachmentKey,
        });
        if (attachmentKey && mediaDimensionsRef.current[optimisticId]) {
          rememberMediaDimensions(attachmentKey, mediaDimensionsRef.current[optimisticId]);
        }
        setMessages((prev) => prev.map((message) => (
          getMessageId(message)?.toString() === optimisticId.toString()
            ? { ...message, attachment_key: attachmentKey }
            : message
        )));
        uploadCompleted = true;
        updateProgress(100);

        if (!socket || !socket.connected) {
          throw new Error('Not connected.');
        }

        // Register pending ack so the optimistic message gets its real id
        // A temporary PV is created by the regular send event. Once the
        // conversation exists, media replies use the reply event so the
        // recipient receives the replied_to relationship as well.
        const pendingMap = replyTo && !isPendingPv ? pendingReplyMapRef : pendingSendMapRef;
        pendingMap.current[optimisticId] = {
          tempId: optimisticId,
          conversationId: conversationId.toString(),
          ...(replyTo ? { replyToId: replyTo.messageId } : {}),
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

        if (isPendingPv) {
          if (!contactUserId) {
            throw new Error('Unable to start this conversation.');
          }

          const tempConversationId = conversationId.toString();
          let resolvedConversationId = conversationAliasRef.current.get(tempConversationId);
          let mediaCreation = null;

          if (!resolvedConversationId || resolvedConversationId === tempConversationId) {
            mediaCreation = pendingPvMediaCreationsRef.current.get(tempConversationId);

            if (!mediaCreation) {
              let resolveConversation;
              let rejectConversation;
              const conversationPromise = new Promise((resolve, reject) => {
                resolveConversation = resolve;
                rejectConversation = reject;
              });
              const waitForPreviousCreation = pendingPvMediaCreationQueueRef.current
                .catch(() => undefined);
              let releaseCreationTurn;
              const creationTurn = new Promise((resolve) => {
                releaseCreationTurn = resolve;
              });
              pendingPvMediaCreationQueueRef.current = (waitForPreviousCreation
                .then(() => creationTurn) as Promise<any>);

                mediaCreation = {
                tempId: tempConversationId,
                contactUserId,
                creatorTrackId: optimisticId,
                creatorMessageHandled: false,
                canceled: false,
                conversationPromise,
                resolveConversation,
                rejectConversation,
                releaseCreationTurn,
              };
              pendingPvMediaCreationsRef.current.set(tempConversationId, mediaCreation);

              const queuedCreation = mediaCreation;
              const waitForConversationSlot = () => new Promise((resolve, reject) => {
                const timeoutAt = Date.now() + 60000;
                const checkSlot = () => {
                  const aliasedConversationId = conversationAliasRef.current.get(tempConversationId);
                  if (aliasedConversationId && aliasedConversationId !== tempConversationId) {
                    resolve(aliasedConversationId);
                    return;
                  }
                  if (!pendingPvRef.current) {
                    resolve(null);
                    return;
                  }
                  if (Date.now() >= timeoutAt) {
                    reject(new Error('Timed out while creating conversation.'));
                    return;
                  }
                  setTimeout(checkSlot, 50);
                };
                checkSlot();
              });
              void waitForPreviousCreation.then(waitForConversationSlot).then((existingConversationId) => {
                if (queuedCreation.canceled) {
                  return;
                }
                if (existingConversationId) {
                  queuedCreation.resolveConversation(existingConversationId);
                  return;
                }
                const aliasedConversationId = conversationAliasRef.current.get(tempConversationId);
                if (aliasedConversationId && aliasedConversationId !== tempConversationId) {
                  queuedCreation.resolveConversation(aliasedConversationId);
                  return;
                }
                if (!socket || !socket.connected) {
                  queuedCreation.rejectConversation(new Error('Not connected.'));
                  return;
                }

                pendingPvRef.current = {
                  tempId: tempConversationId,
                  contactUserId,
                  trackId: optimisticId,
                  messageText: caption || '',
                  messageType: backendType,
                  attachmentKey,
                  repliedTo: replyTo?.messageId || null,
                  mediaCreation: queuedCreation,
                };
                socket.emit(SOCKET_EVENTS.NEW_PV_CONVERSATION, {
                  new_user_id: contactUserId,
                  message_text: caption || '',
                  date: new Date().toISOString(),
                  track_id: optimisticId,
                  message_type: backendType,
                  attachment_key: attachmentKey,
                });
              }).catch(queuedCreation.rejectConversation);

              void conversationPromise.finally(() => {
                if (pendingPvMediaCreationsRef.current.get(tempConversationId) === queuedCreation) {
                  pendingPvMediaCreationsRef.current.delete(tempConversationId);
                }
                if (pendingPvRef.current?.mediaCreation === queuedCreation) {
                  pendingPvRef.current = null;
                }
                queuedCreation.releaseCreationTurn();
              }).catch(() => undefined);
            }

            resolvedConversationId = await mediaCreation.conversationPromise;
          }

          const creatorMessageWasSent = mediaCreation
            && mediaCreation.creatorTrackId === optimisticId
            && mediaCreation.creatorMessageHandled;
          if (!creatorMessageWasSent) {
            socket.emit(SOCKET_EVENTS.MESSAGE_SEND, {
              conversation_id: resolvedConversationId,
              message_text: caption || '',
              track_id: optimisticId,
              message_type: backendType,
              attachment_key: attachmentKey,
            });
          }
          return;
        }

        const event = replyTo
          ? SOCKET_EVENTS.MESSAGE_SEND_REPLY
          : SOCKET_EVENTS.MESSAGE_SEND;
        socket.emit(event, replyTo
          ? {
              conversation_id: conversationId.toString(),
              message_text: caption || '',
              reply_to: replyTo.messageId,
              track_id: optimisticId,
              message_type: backendType,
              attachment_key: attachmentKey,
            }
          : {
              conversation_id: conversationId,
              message_text: caption || '',
              track_id: optimisticId,
              message_type: backendType,
              attachment_key: attachmentKey,
            });
      } catch (error) {
        const uploadWasCanceled = error?.name === 'AbortError';
        if (!uploadWasCanceled) {
          console.error('Failed to send media:', error);
          if (!error.mediaUploadToastShown) {
            error.mediaUploadToastShown = true;
            toast.error(error?.message || 'Unable to send media right now.');
          }
        }
        delete pendingSendMapRef.current[optimisticId];
        delete pendingReplyMapRef.current[optimisticId];
        if (pendingAckTimersRef.current[optimisticId]) {
          clearTimeout(pendingAckTimersRef.current[optimisticId]);
          delete pendingAckTimersRef.current[optimisticId];
        }
        setMessages((prev) => prev.map((message) => (
          getMessageId(message)?.toString() === optimisticId.toString()
            ? { ...message, status: 'error' }
            : message
        )));
        setMediaUploadProgress((prev) => {
          const next = { ...prev };
          delete next[optimisticId];
          return next;
        });
        if (!uploadWasCanceled) {
          refreshContacts();
        }
      } finally {
        mediaUploadRequestsRef.current.delete(optimisticId);
        if (uploadCompleted) {
          setTimeout(() => {
            setMediaUploadProgress((prev) => {
              const next = { ...prev };
              delete next[optimisticId];
              return next;
            });
          }, 450);
        }
      }
    },
    [markMessageAsEntering, replyingToMessage, refreshContacts, scrollToBottom, selectedChat, socket, user?.id]
  );

  sendMediaMessageRef.current = sendMediaMessage;

  const handleFileChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []) as File[];
    const isAudioPicker = event.target.id === 'audio-upload';
    event.target.value = '';
    if (files.length === 0) return;

    const sizeValidFiles = files.filter((file) => file.size <= MAX_FILE_SIZE);
    const oversizedCount = files.length - sizeValidFiles.length;
    const validFiles = isAudioPicker
      ? sizeValidFiles.filter(isAudioFile)
      : sizeValidFiles;
    const invalidAudioCount = isAudioPicker ? sizeValidFiles.length - validFiles.length : 0;
    const rejectedCount = oversizedCount + invalidAudioCount;
    if (invalidAudioCount > 0) {
      toast.error(`${invalidAudioCount} ${invalidAudioCount === 1 ? 'file is' : 'files are'} not audio files.`);
    }
    if (rejectedCount > 0) {
      if (oversizedCount > 0) {
        toast.error(`${oversizedCount} ${oversizedCount === 1 ? 'file is' : 'files are'} larger than 20 MB.`);
      }
    }

    const availableSlots = Math.max(0, MAX_MEDIA_BATCH - pendingMediaItems.length);
    const acceptedFiles = validFiles.slice(0, availableSlots);
    if (validFiles.length > availableSlots) {
      toast.error(`You can send up to ${MAX_MEDIA_BATCH} files at once.`);
    }

    const nextItems = acceptedFiles.map((file, index) => ({
      id: `${Date.now()}-${index}-${file.name}`,
      file,
      type: getMediaTypeFromFile(file),
      previewUrl: URL.createObjectURL(file),
      caption: '',
    }));

    if (nextItems.length > 0) {
      setPendingMediaItems((currentItems) => [...currentItems, ...nextItems]);
      setSelectedPendingMediaId((currentId) => currentId || nextItems[0].id);
    }
  }, [pendingMediaItems.length]);

  const updatePendingMediaCaption = useCallback((itemId, caption) => {
    setPendingMediaItems((currentItems) => currentItems.map((item) => (
      item.id === itemId ? { ...item, caption } : item
    )));
  }, []);

  const removePendingMedia = useCallback((itemId) => {
    const removedItem = pendingMediaItems.find((item) => item.id === itemId);
    if (removedItem?.previewUrl) {
      URL.revokeObjectURL(removedItem.previewUrl);
    }
    const nextItems = pendingMediaItems.filter((item) => item.id !== itemId);
    setPendingMediaItems(nextItems);
    if (selectedPendingMediaId === itemId) {
      setSelectedPendingMediaId(nextItems[0]?.id || null);
    }
  }, [pendingMediaItems, selectedPendingMediaId]);

  const closePendingMedia = useCallback(() => {
    pendingMediaItems.forEach((item) => URL.revokeObjectURL(item.previewUrl));
    setPendingMediaItems([]);
    setSelectedPendingMediaId(null);
  }, [pendingMediaItems]);

  const handleSendPendingMedia = useCallback(() => {
    if (pendingMediaItems.length === 0 || isDispatchingPendingMediaRef.current) return;

    isDispatchingPendingMediaRef.current = true;
    const itemsToSend = [...pendingMediaItems];
    setPendingMediaItems([]);
    setSelectedPendingMediaId(null);

    itemsToSend.forEach((item) => {
      void sendMediaMessage({
        file: item.file,
        type: item.type,
        previewUrl: item.previewUrl,
        caption: item.caption.trim(),
      });
    });

    queueMicrotask(() => {
      isDispatchingPendingMediaRef.current = false;
    });
  }, [pendingMediaItems, sendMediaMessage]);

  useEffect(() => {
    if (pendingMediaItems.length === 0) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        closePendingMedia();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [closePendingMedia, pendingMediaItems.length]);

  const handleSendMedia = useCallback(
    (media) => {
      if (!selectedChat) {
        toast.error('Please select a chat before sending media.');
        return;
      }

      const mediaUrl = media?.url;
      if (!mediaUrl) return;

      const fileName = `${media.name || 'gif'}.gif`;
      const prepareFile = async () => {
        const response = await fetch(mediaUrl);
        if (!response.ok) {
          throw new Error('Unable to fetch GIF.');
        }

        const blob = await response.blob();
        const rawExtension = blob.type?.split('/')[1] || 'gif';
        const extension = rawExtension.includes('svg') ? 'svg' : rawExtension;
        return new File([blob], `${media.name || 'gif'}.${extension}`, {
          type: blob.type || 'image/gif',
        });
      };

      void sendMediaMessage({
        type: 'gif',
        previewUrl: mediaUrl,
        prepareFile,
        fileName,
        mimeType: 'image/gif',
      });
      setIsMediaPickerOpen(false);
    },
    [selectedChat, sendMediaMessage]
  );

  return { closePendingMedia, handleCancelMediaUpload, handleFileChange, handleSendLocationClick, handleSendMedia, handleSendPendingMedia, handleUploadFileClick, handleUploadMediaClick, handleUploadMusicClick, mediaUploadProgress, mediaUploadRequestsRef, mediaUploadTasksRef, openAttachmentPicker, pendingMediaItems, pendingPvMediaCreationsRef, removePendingMedia, selectedPendingMediaId, sendMediaMessage, sendMediaMessageRef, setSelectedPendingMediaId, updatePendingMediaCaption };
}
