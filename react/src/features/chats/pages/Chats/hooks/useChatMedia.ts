import { useState, useEffect, useRef } from 'react';
import { useCallback } from 'react';
import toast from 'react-hot-toast';
import { getMessageId, getMediaStateKey, getMessageDownloadUrl, getMessageFileName, mediaUrlCache, resolveAttachmentUrl, getRenderableMediaType, resolveAttachmentPreview, waitForVisualMediaReady, sniffMediaDimensions } from '../../../utils/chatHelpers';

export function useChatMedia({ autoDownloadMedia, messages, messagesRef, setMessageContextMenu }: any) {
  const [manualMediaLoading, setManualMediaLoading] = useState({});

  const manualMediaLoadingRef = useRef({});

  const [mediaDownloadProgress, setMediaDownloadProgress] = useState({});

  const mediaDownloadTasksRef = useRef(new Map());

  const cancelMediaDownload = useCallback((messageId) => {
    const id = messageId?.toString();
    if (!id) return;
    const task = mediaDownloadTasksRef.current.get(id);
    if (!task?.active) return;
    task.controller?.abort();
  }, []);

  const clearMediaDownloadState = useCallback((messageId, { keepProgress = false } = {}) => {
    const id = messageId?.toString();
    if (!id) return;
    delete manualMediaLoadingRef.current[id];
    setManualMediaLoading((current) => {
      if (!current[id]) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
    if (!keepProgress) {
      setMediaDownloadProgress((current) => {
        if (current[id] === undefined) return current;
        const next = { ...current };
        delete next[id];
        return next;
      });
    }
  }, []);

  const downloadMediaBlob = useCallback(async (message: any, preferredUrl = '', options: { keepLoading?: boolean } = {}) => {
    const { keepLoading = false } = options;
    const mediaStateKey = getMediaStateKey(message);
    if (!mediaStateKey) throw new Error('Media message is missing a download key.');

    const existingTask = mediaDownloadTasksRef.current.get(mediaStateKey);
    if (existingTask?.active) return null;

    const task = existingTask || {
      url: '',
      chunks: [],
      loaded: 0,
      total: Number(message?.file_size) || 0,
      mimeType: message?.mime_type || '',
    };
    task.url = task.url || preferredUrl || getMessageDownloadUrl(message);
    task.active = true;
    task.controller = new AbortController();
    mediaDownloadTasksRef.current.set(mediaStateKey, task);
    manualMediaLoadingRef.current[mediaStateKey] = true;
    setManualMediaLoading((current) => ({ ...current, [mediaStateKey]: true }));
    setMediaDownloadProgress((current) => ({
      ...current,
      [mediaStateKey]: task.total > 0 ? (task.loaded / task.total) * 100 : 0,
    }));

    try {
      if (!task.url && message?.attachment_key) {
        task.url = await resolveAttachmentUrl(message.attachment_key);
      }
      if (task.controller.signal.aborted) {
        const abortError = new Error('Download cancelled.');
        abortError.name = 'AbortError';
        throw abortError;
      }
      if (!task.url) throw new Error('File is not ready yet.');

      const headers = task.loaded > 0 ? { Range: `bytes=${task.loaded}-` } : undefined;
      const response = await fetch(task.url, {
        headers,
        signal: task.controller.signal,
      });
      if (!response.ok || !response.body) throw new Error('Download failed');

      // A resumable response must be 206. If storage ignores Range, restart
      // cleanly because appending a full 200 response would corrupt the file.
      if (task.loaded > 0 && response.status !== 206) {
        task.chunks = [];
        task.loaded = 0;
        setMediaDownloadProgress((current) => ({ ...current, [mediaStateKey]: 0 }));
      }

      const contentRange = response.headers.get('content-range');
      const rangeTotal = contentRange?.match(/\/(\d+)$/)?.[1];
      const contentLength = Number(response.headers.get('content-length')) || 0;
      task.total = Number(rangeTotal) || (contentLength ? task.loaded + contentLength : task.total);
      task.mimeType = response.headers.get('content-type') || task.mimeType;

      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        task.chunks.push(value);
        task.loaded += value.byteLength;
        const progress = task.total > 0 ? Math.min(100, (task.loaded / task.total) * 100) : 0;
        setMediaDownloadProgress((current) => ({ ...current, [mediaStateKey]: progress }));
      }

      const blob = new Blob(task.chunks, { type: task.mimeType || message?.mime_type || '' });
      if (!blob.size) throw new Error('Downloaded media is empty.');
      mediaDownloadTasksRef.current.delete(mediaStateKey);
      if (!keepLoading) clearMediaDownloadState(mediaStateKey);
      return blob;
    } catch (error) {
      const wasAborted = error?.name === 'AbortError' || task.controller?.signal.aborted;
      task.active = false;
      task.controller = null;
      if (wasAborted) {
        clearMediaDownloadState(mediaStateKey, { keepProgress: true });
        return null;
      }
      // The stored URL may be a stale pre-signed signature (403 after expiry).
      // Drop it so a retry resolves a fresh one instead of replaying the dead
      // URL forever.
      mediaDownloadTasksRef.current.delete(mediaStateKey);
      if (task.url && message?.attachment_key) {
        mediaUrlCache.delete(message.attachment_key.toString());
        task.url = '';
      }
      clearMediaDownloadState(mediaStateKey);
      throw error;
    }
  }, [clearMediaDownloadState]);

  const handleDownloadMessage = useCallback(async (message, preferredUrl = '') => {
    if (!message) return;
    setMessageContextMenu(null);
    const mediaStateKey = getMediaStateKey(message);
    if (mediaStateKey && manualMediaLoadingRef.current[mediaStateKey]) {
      cancelMediaDownload(mediaStateKey);
      return;
    }

    try {
      const blob = await downloadMediaBlob(message, preferredUrl);
      if (!blob) return;
      const fileName = getMessageFileName(message) || 'attachment';
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      console.error('Failed to download media:', error);
      toast.error(error?.message || 'Unable to download this file.');
    }
  }, [cancelMediaDownload, downloadMediaBlob]);

  // A completed blob belongs to the attachment, not to a message instance.
  // The server can replace an optimistic message id after sending, while the
  // attachment_key remains stable.
  const [resolvedMediaUrls, setResolvedMediaUrls] = useState({});

  const resolvedMediaUrlsRef = useRef({});

  const [mediaPreviewUrls, setMediaPreviewUrls] = useState({});

  const mediaPreviewUrlsRef = useRef({});

  const mediaPreviewRequestsRef = useRef(new Map());

  // Intrinsic media sizes keyed by media state key. Shared by the blurred
  // preview and the loaded media so both occupy the same box (no size jump
  // when the user downloads). Session-scoped: keyed by attachment_key, which
  // survives optimistic-id → real-id promotion.
  const [mediaDimensions, setMediaDimensions] = useState({});

  const mediaDimensionsRef = useRef({});

  const rememberMediaDimensions = useCallback((mediaStateKey, dimensions) => {
    if (!mediaStateKey || !dimensions?.width || !dimensions?.height) return;
    if (mediaDimensionsRef.current[mediaStateKey]) return;
    mediaDimensionsRef.current[mediaStateKey] = dimensions;
    setMediaDimensions((current) => ({ ...current, [mediaStateKey]: dimensions }));
  }, []);

  const loadMediaMessage = useCallback(async (message) => {
    const mediaStateKey = getMediaStateKey(message);
    const attachmentKey = message?.attachment_key;
    if (!mediaStateKey || !attachmentKey) return;
    if (manualMediaLoadingRef.current[mediaStateKey]) {
      cancelMediaDownload(mediaStateKey);
      return;
    }

    const mediaType = getRenderableMediaType(message);
    if (['document', 'file'].includes(mediaType)) {
      await handleDownloadMessage(message);
      return;
    }

    manualMediaLoadingRef.current[mediaStateKey] = true;
    setManualMediaLoading((current) => ({ ...current, [mediaStateKey]: true }));
    let downloadedUrl = '';
    try {
      const blob = await downloadMediaBlob(message, '', { keepLoading: true });
      if (!blob) return;
      downloadedUrl = URL.createObjectURL(blob);

      try {
        await waitForVisualMediaReady(downloadedUrl, mediaType);
      } catch (prepareError) {
        // The complete blob is already available. Do not throw it away when
        // an optional browser decode/preparation step fails; rendering the
        // blob lets the media element perform its normal decode and avoids
        // forcing the user to download the same bytes a second time.
        console.warn('Media preparation failed; rendering the downloaded blob:', prepareError);
      }

      // Lock the loaded media's box before it first paints (covers the case
      // where the blurred preview never produced dimensions).
      rememberMediaDimensions(
        mediaStateKey,
        await sniffMediaDimensions(downloadedUrl, mediaType)
      );

      const previousUrl = resolvedMediaUrlsRef.current[mediaStateKey];
      if (previousUrl?.startsWith('blob:') && previousUrl !== downloadedUrl) {
        URL.revokeObjectURL(previousUrl);
      }
      resolvedMediaUrlsRef.current[mediaStateKey] = downloadedUrl;
      // Capture the URL in an immutable local BEFORE the updater runs. A
      // functional updater closes over the *variable*, not its value, and
      // `downloadedUrl` is reset to '' below — so React would flush the update
      // reading '' instead of the blob URL, reverting the media to "Tap to load".
      const finalDownloadedUrl = downloadedUrl;
      setResolvedMediaUrls((current) => ({ ...current, [mediaStateKey]: finalDownloadedUrl }));

      const previewUrl = mediaPreviewUrlsRef.current[mediaStateKey];
      if (previewUrl?.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
      delete mediaPreviewUrlsRef.current[mediaStateKey];
      setMediaPreviewUrls((current) => {
        if (!current[mediaStateKey]) return current;
        const next = { ...current };
        delete next[mediaStateKey];
        return next;
      });
      clearMediaDownloadState(mediaStateKey);
      downloadedUrl = '';
    } catch (error) {
      if (downloadedUrl?.startsWith('blob:')) URL.revokeObjectURL(downloadedUrl);
      clearMediaDownloadState(mediaStateKey);
      toast.error(error?.message || 'Unable to load media.');
    } finally {
      delete manualMediaLoadingRef.current[mediaStateKey];
      setManualMediaLoading((current) => {
        const next = { ...current };
        delete next[mediaStateKey];
        return next;
      });
    }
  }, [cancelMediaDownload, clearMediaDownloadState, downloadMediaBlob, handleDownloadMessage, rememberMediaDimensions]);

  // Resolve pre-signed URLs for any message that has an attachment_key
  // but no resolved URL yet (received/loaded media messages).
  useEffect(() => {
    if (!autoDownloadMedia) return undefined;
    const pending = [];
    messages.forEach((message) => {
      const id = getMessageId(message)?.toString();
      const key = message?.attachment_key;
      const mediaStateKey = getMediaStateKey(message);
      if (!id || !key || !mediaStateKey) return;
      if (resolvedMediaUrlsRef.current[mediaStateKey]) return;
      if (mediaDownloadTasksRef.current.has(key.toString())
        || manualMediaLoadingRef.current[key.toString()]) return;
      if (message?.local_preview && message?.status === 'pending') return;
      const mediaType = getRenderableMediaType(message);
      pending.push({ id, key, mediaType });
    });
    if (pending.length === 0) return;

    pending.forEach(({ id, key, mediaType }) => {
      void (async () => {
        try {
          const blob = await downloadMediaBlob({
            ...messagesRef.current.find((message) => getMessageId(message)?.toString() === id),
            _id: id,
            id,
            attachment_key: key,
            type: mediaType,
          }, '', { keepLoading: true });
          if (!blob) return;

          const readyUrl = URL.createObjectURL(blob);
          try {
            await waitForVisualMediaReady(readyUrl, mediaType);
          } catch (prepareError) {
            console.warn('Auto-downloaded media preparation failed; rendering the blob:', prepareError);
          }

          // Sniff before the resolved URL state lands so the first paint of
          // the loaded media is already exactly sized.
          if (['image', 'gif', 'video'].includes(mediaType)) {
            rememberMediaDimensions(key, await sniffMediaDimensions(readyUrl, mediaType));
          }

          const currentMessage = messagesRef.current.find((message) => (
            getMessageId(message)?.toString() === id
            || message?.attachment_key === key
          ));
          if (!currentMessage) {
            URL.revokeObjectURL(readyUrl);
            clearMediaDownloadState(key);
            return;
          }
          const currentMediaStateKey = getMediaStateKey(currentMessage) || key.toString();
          const previousUrl = resolvedMediaUrlsRef.current[currentMediaStateKey];
          if (previousUrl?.startsWith('blob:') && previousUrl !== readyUrl) {
            URL.revokeObjectURL(previousUrl);
          }
          resolvedMediaUrlsRef.current[currentMediaStateKey] = readyUrl;
          setResolvedMediaUrls((prev) => ({ ...prev, [currentMediaStateKey]: readyUrl }));

          const previewUrl = mediaPreviewUrlsRef.current[currentMediaStateKey]
            || mediaPreviewUrlsRef.current[key.toString()]
            || mediaPreviewUrlsRef.current[id];
          if (previewUrl?.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
          delete mediaPreviewUrlsRef.current[currentMediaStateKey];
          delete mediaPreviewUrlsRef.current[key.toString()];
          delete mediaPreviewUrlsRef.current[id];
          setMediaPreviewUrls((current) => {
            if (!current[currentMediaStateKey] && !current[key.toString()] && !current[id]) return current;
            const next = { ...current };
            delete next[currentMediaStateKey];
            delete next[key.toString()];
            delete next[id];
            return next;
          });
          clearMediaDownloadState(key);
        } catch (error) {
          clearMediaDownloadState(key);
          console.error('Failed to auto-download media:', error);
        }
      })();
    });
    return undefined;
  }, [autoDownloadMedia, clearMediaDownloadState, downloadMediaBlob, messages, rememberMediaDimensions]);

  useEffect(() => {
    const activeMediaStateKeys = new Set(
      messages.map((message) => getMediaStateKey(message)).filter(Boolean)
    );

    mediaDownloadTasksRef.current.forEach((task, messageId) => {
      if (!activeMediaStateKeys.has(messageId)) {
        task.controller?.abort();
        mediaDownloadTasksRef.current.delete(messageId);
        clearMediaDownloadState(messageId);
      }
    });

    Object.keys(manualMediaLoadingRef.current).forEach((messageId) => {
      if (!activeMediaStateKeys.has(messageId)) clearMediaDownloadState(messageId);
    });

    setMediaDownloadProgress((current) => {
      const next = Object.fromEntries(
        Object.entries(current).filter(([messageId]) => activeMediaStateKeys.has(messageId))
      );
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });

    Object.entries(mediaPreviewUrlsRef.current).forEach(([mediaStateKey, previewUrl]) => {
      if (!activeMediaStateKeys.has(mediaStateKey)) {
        if (typeof previewUrl === 'string' && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
        delete mediaPreviewUrlsRef.current[mediaStateKey];
        mediaPreviewRequestsRef.current.delete(mediaStateKey);
      }
    });

    Object.entries(resolvedMediaUrlsRef.current).forEach(([mediaStateKey, mediaUrl]) => {
      if (!activeMediaStateKeys.has(mediaStateKey)) {
        if (typeof mediaUrl === 'string' && mediaUrl.startsWith('blob:')) {
          URL.revokeObjectURL(mediaUrl);
        }
        delete resolvedMediaUrlsRef.current[mediaStateKey];
      }
    });

    Object.keys(mediaDimensionsRef.current).forEach((mediaStateKey) => {
      if (!activeMediaStateKeys.has(mediaStateKey)) {
        delete mediaDimensionsRef.current[mediaStateKey];
      }
    });
    setMediaDimensions((current) => {
      const next = Object.fromEntries(
        Object.entries(current).filter(([mediaStateKey]) => activeMediaStateKeys.has(mediaStateKey))
      );
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });

    setResolvedMediaUrls((current) => {
      const next = Object.fromEntries(
        Object.entries(current).filter(([mediaStateKey]) => activeMediaStateKeys.has(mediaStateKey))
      );
      return Object.keys(next).length === Object.keys(current).length ? current : next;
    });

    messages.forEach((message) => {
      const mediaStateKey = getMediaStateKey(message);
      const attachmentKey = message?.attachment_key;
      const mediaType = getRenderableMediaType(message);
      const isVisualMedia = ['image', 'gif', 'sticker', 'video'].includes(mediaType);
      if (!mediaStateKey || !attachmentKey || !isVisualMedia) return;
      if (mediaPreviewUrlsRef.current[mediaStateKey]
        || mediaPreviewRequestsRef.current.has(mediaStateKey)) return;

      const request = resolveAttachmentPreview(attachmentKey, mediaType)
        .then(async (previewUrl) => {
          if (!previewUrl || resolvedMediaUrlsRef.current[mediaStateKey]) {
            if (previewUrl?.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
            return;
          }
          // Sniff the intrinsic size BEFORE the preview paints so the blurred
          // card is already in the box the loaded media will occupy.
          if (['image', 'gif', 'video'].includes(mediaType)) {
            rememberMediaDimensions(mediaStateKey, await sniffMediaDimensions(previewUrl, mediaType));
          }
          mediaPreviewUrlsRef.current[mediaStateKey] = previewUrl;
          setMediaPreviewUrls((current) => ({ ...current, [mediaStateKey]: previewUrl }));
        })
        .finally(() => {
          mediaPreviewRequestsRef.current.delete(mediaStateKey);
        });
      mediaPreviewRequestsRef.current.set(mediaStateKey, request);
    });

    return undefined;
  }, [autoDownloadMedia, clearMediaDownloadState, messages, rememberMediaDimensions]);

  useEffect(() => () => {
    mediaDownloadTasksRef.current.forEach((task) => task.controller?.abort());
    mediaDownloadTasksRef.current.clear();
    Object.values(mediaPreviewUrlsRef.current).forEach((previewUrl) => {
      if (typeof previewUrl === 'string' && previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
    });
    mediaPreviewUrlsRef.current = {};
    mediaPreviewRequestsRef.current.clear();
    const resolvedUrls = new Set(Object.values(resolvedMediaUrlsRef.current));
    resolvedUrls.forEach((mediaUrl) => {
      if (typeof mediaUrl === 'string' && mediaUrl.startsWith('blob:')) URL.revokeObjectURL(mediaUrl);
    });
    resolvedMediaUrlsRef.current = {};
  }, []);

  return {
    handleDownloadMessage,
    loadMediaMessage,
    manualMediaLoading,
    mediaDimensions,
    mediaDimensionsRef,
    mediaDownloadProgress,
    mediaPreviewUrls,
    rememberMediaDimensions,
    resolvedMediaUrls,
  };
}
