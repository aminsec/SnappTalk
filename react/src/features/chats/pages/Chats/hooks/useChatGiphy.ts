import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import { GIPHY_API_KEY, GIPHY_LIMIT } from '../../../utils/chatHelpers';

export function useChatGiphy({ isMediaPickerOpen }: any) {
  const [mediaTab, setMediaTab] = useState('gifs');

  const [gifQuery, setGifQuery] = useState('');

  const [giphyGifs, setGiphyGifs] = useState([]);

  const [isGiphyLoading, setIsGiphyLoading] = useState(false);

  const [giphyError, setGiphyError] = useState('');

  useEffect(() => {
    if (!isMediaPickerOpen || mediaTab !== 'gifs') {
      return;
    }

    const controller = new AbortController();
    const query = gifQuery.trim();
    const endpoint = query
      ? 'https://api.giphy.com/v1/gifs/search'
      : 'https://api.giphy.com/v1/gifs/trending';
    const params = new URLSearchParams({
      api_key: GIPHY_API_KEY,
      limit: `${GIPHY_LIMIT}`,
      rating: 'pg-13',
    });

    if (query) {
      params.set('q', query);
    }

    const timeout = setTimeout(() => {
      setIsGiphyLoading(true);
      setGiphyError('');

      fetch(`${endpoint}?${params.toString()}`, { signal: controller.signal })
        .then(async (response) => {
          if (response.status === 429) {
            throw new Error('GIPHY_LIMIT_REACHED');
          }
          if (!response.ok) {
            throw new Error('Unable to load GIFs right now.');
          }
          return response.json();
        })
        .then((payload) => {
          const items = payload?.data || [];
          const normalized = items.map((item) => ({
            id: item.id,
            name: item.title || 'gif',
            url: item.images?.original?.url
              || item.images?.fixed_height?.url
              || item.images?.fixed_height_small?.url,
            preview: item.images?.fixed_width_small?.url
              || item.images?.fixed_height_small?.url
              || item.images?.preview_gif?.url
              || item.images?.fixed_height_small_still?.url
              || item.images?.original_still?.url,
          }));
          setGiphyGifs(normalized.filter((gif) => gif.url));
        })
        .catch((error) => {
          if (error?.name === 'AbortError') {
            return;
          }
          if (error?.message === 'GIPHY_LIMIT_REACHED') {
            const message = 'Giphy API rate limit reached. Please try again later.';
            setGiphyError(message);
            toast.error(message);
            return;
          }
          const message = error?.message || 'Unable to load GIFs right now.';
          setGiphyError(message);
        })
        .finally(() => {
          setIsGiphyLoading(false);
        });
    }, 350);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [gifQuery, isMediaPickerOpen, mediaTab]);

  const activeMediaItems = giphyGifs;

  return { activeMediaItems, gifQuery, giphyError, isGiphyLoading, mediaTab, setGifQuery, setMediaTab };
}
