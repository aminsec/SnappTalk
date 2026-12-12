import { useState, useEffect, useRef } from 'react';
import { monoIcons } from '../../../utils/chatHelpers';

export function useChatViewport({  }: any) {
  const [randomIcon, setRandomIcon] = useState(null);

  // Mobile responsive states
  const [isMobileChatOpen, setIsMobileChatOpen] = useState(() => {
    // If arriving via a deep link, open the chat pane immediately
    // so it doesn't slide in from the right on first render.
    const params = new URLSearchParams(window.location.search);
    return Boolean(params.get('startUser') || window.location.pathname !== '/chats');
  });

  // Whether the conversation pane is actually on screen right now.
  // On desktop (>768px) both panes render side-by-side, so it's always visible.
  // On mobile the chat list and the conversation swap places, driven by isMobileChatOpen.
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => window.matchMedia('(max-width: 768px)').matches
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 768px)');
    const handleChange = (event) => setIsMobileViewport(event.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const isChatViewVisible = !isMobileViewport || isMobileChatOpen;

  const isChatViewVisibleRef = useRef(isChatViewVisible);

  useEffect(() => {
    isChatViewVisibleRef.current = isChatViewVisible;
  }, [isChatViewVisible]);

  // Set random welcome icon on mount
  useEffect(() => {
    const randomIndex = Math.floor(Math.random() * monoIcons.length);
    setRandomIcon(monoIcons[randomIndex]);
  }, []);

  return { isChatViewVisible, isChatViewVisibleRef, isMobileChatOpen, randomIcon, setIsMobileChatOpen };
}
