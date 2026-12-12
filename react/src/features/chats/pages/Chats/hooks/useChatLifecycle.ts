import { useEffect } from 'react';
import { WALLPAPER_STORAGE_KEY } from '@/shared/utils/wallpapers';

export function useChatLifecycle({
  animatedMessageCleanupTimeoutsRef,
  animatedMessageIdsRef,
  mediaRecorderRef,
  mediaUploadRequestsRef,
  mediaUploadTasksRef,
  mediaViewer,
  pendingPvMediaCreationsRef,
  recordingStreamRef,
  recordingTimerRef,
  scrollFrameRef,
  setMediaViewer,
  setWallpaperId,
  wallpaperId,
}: any) {
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (recordingStreamRef.current) {
        recordingStreamRef.current.getTracks().forEach((track) => track.stop());
      }
      mediaUploadRequestsRef.current.forEach((request) => request.abort());
      mediaUploadRequestsRef.current.clear();
      mediaUploadTasksRef.current.forEach((task) => {
        if (task?.previewUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(task.previewUrl);
        }
      });
      mediaUploadTasksRef.current.clear();
      const cancellationError = new Error('Upload canceled.');
      cancellationError.name = 'AbortError';
      pendingPvMediaCreationsRef.current.forEach((creation) => {
        creation.canceled = true;
        creation.rejectConversation(cancellationError);
      });
      pendingPvMediaCreationsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === WALLPAPER_STORAGE_KEY && event.newValue) {
        setWallpaperId(event.newValue);
      }
    };

    const handleCustomChange = (event: Event) => {
      const customEvent = event as CustomEvent<{ wallpaperId: string }>;
      if (customEvent.detail?.wallpaperId) {
        setWallpaperId(customEvent.detail.wallpaperId);
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('wallpaper-change', handleCustomChange);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('wallpaper-change', handleCustomChange);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (scrollFrameRef.current) {
        cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = null;
      }
      animatedMessageCleanupTimeoutsRef.current.forEach((timeoutId) => clearTimeout(timeoutId));
      animatedMessageCleanupTimeoutsRef.current.clear();
      animatedMessageIdsRef.current.clear();
    };
  }, []);

  useEffect(() => {
    if (!mediaViewer) return undefined;
    const handleViewerKeyDown = (event) => {
      if (event.key === 'Escape') setMediaViewer(null);
    };
    window.addEventListener('keydown', handleViewerKeyDown);
    return () => window.removeEventListener('keydown', handleViewerKeyDown);
  }, [mediaViewer]);
}
