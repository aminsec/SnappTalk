import { useState, useEffect } from 'react';
import { useMemo } from 'react';
import { wallpapers, WALLPAPER_STORAGE_KEY } from '@/shared/utils/wallpapers';
import {
  getMessageSize,
  getMessageSizeOption,
  MESSAGE_SIZE_KEY,
} from '@/shared/utils/messagePreferences';
import {
  getAutoDownloadMedia,
  MEDIA_AUTO_DOWNLOAD_KEY,
} from '@/shared/utils/mediaPreferences';

export function useChatTheme({ setAutoDownloadMedia }: any) {
  const [wallpaperId, setWallpaperId] = useState(() => {
    if (typeof window === 'undefined') {
      return 'aurora';
    }
    return localStorage.getItem(WALLPAPER_STORAGE_KEY) || 'aurora';
  });

  const [messageSize, setMessageSize] = useState(getMessageSize);

  useEffect(() => {
    const syncMediaPreferences = (event) => {
      const changedKey = event?.detail?.key || event?.key;
      if (!changedKey || changedKey === MEDIA_AUTO_DOWNLOAD_KEY) {
        setAutoDownloadMedia(getAutoDownloadMedia());
      }
      if (!changedKey || changedKey === MESSAGE_SIZE_KEY) {
        setMessageSize(getMessageSize());
      }
    };

    window.addEventListener('storage', syncMediaPreferences);
    window.addEventListener('media-preferences-change', syncMediaPreferences);
    window.addEventListener('message-preferences-change', syncMediaPreferences);
    return () => {
      window.removeEventListener('storage', syncMediaPreferences);
      window.removeEventListener('media-preferences-change', syncMediaPreferences);
      window.removeEventListener('message-preferences-change', syncMediaPreferences);
    };
  }, []);

  const resolvedWallpaper = useMemo(() => {
    return wallpapers.find((wallpaper) => wallpaper.id === wallpaperId)
      || wallpapers.find((wallpaper) => wallpaper.id === 'aurora');
  }, [wallpaperId]);

  const hasWallpaper = Boolean(resolvedWallpaper?.src);

  const messageSizeOption = getMessageSizeOption(messageSize);

  const chatThemeStyle = useMemo(() => ({
    '--chat-accent': resolvedWallpaper?.accent || '#3390ec',
    '--chat-accent-hover': resolvedWallpaper?.accentHover || '#2678c7',
    '--chat-bubble-start': resolvedWallpaper?.bubbleStart || '#3390ec',
    '--chat-bubble-end': resolvedWallpaper?.bubbleEnd || '#2476c5',
    '--btn-color': resolvedWallpaper?.accent || '#3390ec',
    '--btn-hover': resolvedWallpaper?.accentHover || '#2678c7',
    '--notification-badge': resolvedWallpaper?.accent || '#3390ec',
    '--icon-active-bg': resolvedWallpaper?.accent || '#3390ec',
    '--text-link': resolvedWallpaper?.accent || '#3390ec',
    '--chat-message-font-size': messageSizeOption.fontSize,
    '--chat-message-line-height': messageSizeOption.lineHeight,
    '--chat-bubble-padding-y': messageSizeOption.bubblePaddingY,
    '--chat-bubble-padding-x': messageSizeOption.bubblePaddingX,
    '--chat-bubble-gap': messageSizeOption.bubbleGap,
    '--chat-bubble-radius': messageSizeOption.bubbleRadius,
    '--chat-caption-font-size': messageSizeOption.captionFontSize,
  }), [resolvedWallpaper, messageSizeOption]);

  const wallpaperStyle = resolvedWallpaper?.src
    ? { backgroundImage: `url(${resolvedWallpaper.src})` }
    : undefined;

  useEffect(() => {
    if (!wallpaperId || !wallpapers.some((wallpaper) => wallpaper.id === wallpaperId)) {
      setWallpaperId('aurora');
      localStorage.setItem(WALLPAPER_STORAGE_KEY, 'aurora');
    }
  }, [wallpaperId]);

  return { chatThemeStyle, hasWallpaper, setWallpaperId, wallpaperId, wallpaperStyle };
}
