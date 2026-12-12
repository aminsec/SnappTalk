import React, { useEffect, useRef, useLayoutEffect } from 'react';
import { useCallback } from 'react';
import toast from 'react-hot-toast';

export function useChatMenus({
  conversationContextMenu,
  isChatMenuOpen,
  isMediaPickerOpen,
  isOptionsMenuOpen,
  messageContextMenu,
  navigate,
  setConversationContextMenu,
  setIsChatMenuOpen,
  setIsMediaPickerOpen,
  setIsOptionsMenuOpen,
  setMessageContextMenu,
}: any) {
  const optionsMenuRef = useRef(null);

  const chatMenuRef = useRef(null);

  const mediaPickerRef = useRef(null);

  const justOpenedContextMenuRef = useRef(false);

  const messageContextMenuRef = useRef(null);

  const handleOpenConversationContextMenu = useCallback((x: number, y: number, chat: any) => {
    justOpenedContextMenuRef.current = true;
    setConversationContextMenu({
      x,
      y,
      conversation: chat,
    });
    setTimeout(() => {
      justOpenedContextMenuRef.current = false;
    }, 300);
  }, []);

  const openMessageContextMenu = useCallback((x: number, y: number, msg: any, isMine: boolean) => {
    justOpenedContextMenuRef.current = true;
    setMessageContextMenu({ x, y, message: msg, isMyMessage: isMine });
    setTimeout(() => {
      justOpenedContextMenuRef.current = false;
    }, 300);
  }, []);

  const handleBubbleContextMenu = useCallback((e: React.MouseEvent, msg: any, isMine: boolean) => {
    e.preventDefault();
    openMessageContextMenu(e.clientX, e.clientY, msg, isMine);
  }, [openMessageContextMenu]);

  const handleCopyMessageText = useCallback((msg: any) => {
    const text = msg?.content || msg?.text || '';
    if (!text) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => toast.success('Copied to clipboard'))
        .catch(() => toast.error('Failed to copy'));
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      try {
        document.execCommand('copy');
        toast.success('Copied to clipboard');
      } catch {
        toast.error('Failed to copy');
      }
      document.body.removeChild(textarea);
    }
    setMessageContextMenu(null);
  }, []);

  const handleMemberClick = useCallback((memberId: string) => {
    navigate(`/members/${memberId}`);
  }, [navigate]);

  // Close menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: any) => {
      if (justOpenedContextMenuRef.current) {
        return;
      }
      if (event.button === 2) {
        return;
      }
      if (chatMenuRef.current && !chatMenuRef.current.contains(event.target)) {
        setIsChatMenuOpen(false);
      }
      if (messageContextMenu && event.target?.closest && event.target.closest('[data-message-context-menu]') === null) {
        setMessageContextMenu(null);
      }
      if (conversationContextMenu && event.target?.closest && event.target.closest('[data-conversation-context-menu]') === null) {
        setConversationContextMenu(null);
      }
    };

    if (isChatMenuOpen || messageContextMenu || conversationContextMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isChatMenuOpen, messageContextMenu, conversationContextMenu]);

  useLayoutEffect(() => {
    if (!messageContextMenu || !messageContextMenuRef.current) {
      return;
    }

    const menuEl = messageContextMenuRef.current;
    const { innerWidth, innerHeight } = window;
    const margin = 8;
    const menuWidth = menuEl.offsetWidth || 0;
    const menuHeight = menuEl.offsetHeight || 0;
    const nextX = Math.min(
      Math.max(messageContextMenu.x, margin),
      Math.max(margin, innerWidth - menuWidth - margin)
    );
    const nextY = Math.min(
      Math.max(messageContextMenu.y, margin),
      Math.max(margin, innerHeight - menuHeight - margin)
    );

    if (nextX !== messageContextMenu.x || nextY !== messageContextMenu.y) {
      setMessageContextMenu((prev) =>
        prev ? { ...prev, x: nextX, y: nextY } : prev
      );
    }
  }, [messageContextMenu]);

  // Handle click outside options menu
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (optionsMenuRef.current && !optionsMenuRef.current.contains(event.target)) {
        setIsOptionsMenuOpen(false);
      }
    };

    if (isOptionsMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOptionsMenuOpen]);

  // Handle click outside media picker
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (!target || !document.contains(target)) {
        return;
      }
      if (mediaPickerRef.current && !mediaPickerRef.current.contains(target)) {
        setIsMediaPickerOpen(false);
      }
    };

    if (isMediaPickerOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside, { passive: true });
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isMediaPickerOpen]);

  // Handle options menu toggle
  const handleOptionsMenuToggle = useCallback(() => {
    setIsOptionsMenuOpen((prev) => !prev);
  }, []);

  return {
    chatMenuRef,
    handleBubbleContextMenu,
    handleCopyMessageText,
    handleMemberClick,
    handleOpenConversationContextMenu,
    handleOptionsMenuToggle,
    mediaPickerRef,
    messageContextMenuRef,
    openMessageContextMenu,
    optionsMenuRef,
  };
}
