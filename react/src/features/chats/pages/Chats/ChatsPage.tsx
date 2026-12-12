import React, { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faArrowDown,
  faCheck,
  faCheckDouble,
} from '@fortawesome/free-solid-svg-icons';
import { Sidebar, MobileMenu } from '@/shared/components';
import { useAuth } from '@/shared/state/useAuth';
import toast from 'react-hot-toast';
import { useSocket } from '@/shared/state/useSocket';
import { SOCKET_EVENTS } from '@/shared/state/socketEvents';
import sentIcon from "@/shared/assets/icons/sent.svg";
import seenIcon from "@/shared/assets/icons/seen.svg";
import {
  monoIcons,
  GIPHY_API_KEY,
  GIPHY_LIMIT,
  MAX_FILE_SIZE,
  MAX_MEDIA_BATCH,
  MESSAGES_LIMIT,
  MAX_MESSAGE_LENGTH,
  createOptimisticId,
  convertISOtoLocal,
  getMessagePreviewText,
  getConversationId,
  getMessageId,
  getMediaStateKey,
  getReplyMessageId,
  getMessageDownloadUrl,
  getSenderId,
  normalizeMessage,
  uploadMediaFile,
  getBackendMessageType,
  getMediaTypeFromFile,
  isAudioFile,
  getMessageFileName,
  buildReplyPreview,
  mediaUrlCache,
  resolveAttachmentUrl,
  getRenderableMediaType,
  resolveAttachmentPreview,
  waitForVisualMediaReady,
  sniffMediaDimensions,
  formatDateSeparator,
} from '../../utils/chatHelpers';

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
import NewConversationModal from '../../components/NewConversationModal/NewConversationModal';
import { MessageBubble } from '../../components/MessageBubble';
import { MediaViewerModal } from '../../components/MediaViewerModal';
import { PendingMediaComposer } from '../../components/PendingMediaComposer';
import { ChatInputBar } from '../../components/ChatInputBar';
import {
  DeleteConversationModal,
  DeleteLastMessageAlertModal,
  DeleteMessageModal,
} from '../../components/DeleteConfirmModals';
import styles from './Chat.module.css';

import {
  reconcileMessages,
  isPersonalTabChat,
  isGroupTabChat,
  getChatUnreadCount,
} from '../../utils/chatPageHelpers';
import { ChatListSidebar } from '../../components/ChatListSidebar';
import { ChatHeader } from '../../components/ChatHeader';
import { MessageContextMenu } from '../../components/MessageContextMenu';
import { ConversationContextMenu } from '../../components/ConversationContextMenu';
import { useChatMediaRecording } from './hooks/useChatMediaRecording';

import { useChatMedia } from './hooks/useChatMedia';

import { useChatMediaUpload } from './hooks/useChatMediaUpload';

import { useChatMessaging } from './hooks/useChatMessaging';

import { useChatConversations } from './hooks/useChatConversations';

import { useChatRealtime } from './hooks/useChatRealtime';

function ChatsPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { conversationId: routeConversationId } = useParams();
  const pendingRouteIdRef = useRef<string | null>(null);
  const { user } = useAuth();
  const { socket, status: socketStatus } = useSocket();
  const [contacts, setContacts] = useState([]);
  const [hasLoadedContacts, setHasLoadedContacts] = useState(false);
  const contactsRef = useRef([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedChat, setSelectedChat] = useState(null);
  const [messageInput, setMessageInput] = useState('');
  const messageInputRef = useRef<HTMLTextAreaElement | null>(null);
  const messageInputValueRef = useRef('');
  const [mediaViewer, setMediaViewer] = useState(null);
  const [autoDownloadMedia, setAutoDownloadMedia] = useState(getAutoDownloadMedia);
  const [isNewConversationModalOpen, setIsNewConversationModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('all');
  const [isOptionsMenuOpen, setIsOptionsMenuOpen] = useState(false);
  const [isChatMenuOpen, setIsChatMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState({ open: false, conversationId: null });
  const [isDeletingConversation, setIsDeletingConversation] = useState(false);
  const [deleteForEveryone, setDeleteForEveryone] = useState(false);
  const [messageDeleteConfirm, setMessageDeleteConfirm] = useState({ open: false, message: null });
  const [deleteMessageForEveryone, setDeleteMessageForEveryone] = useState(false);
  const [conversationContextMenu, setConversationContextMenu] = useState(null);
  const [isMediaPickerOpen, setIsMediaPickerOpen] = useState(false);
  const [mediaTab, setMediaTab] = useState('gifs');
  const [gifQuery, setGifQuery] = useState('');
  const [giphyGifs, setGiphyGifs] = useState([]);
  const [isGiphyLoading, setIsGiphyLoading] = useState(false);
  const [giphyError, setGiphyError] = useState('');
  const [deleteLastMessageAlert, setDeleteLastMessageAlert] = useState({
    open: false,
    message: null,
    contactName: '',
  });
  const [wallpaperId, setWallpaperId] = useState(() => {
    if (typeof window === 'undefined') {
      return 'aurora';
    }
    return localStorage.getItem(WALLPAPER_STORAGE_KEY) || 'aurora';
  });
  const [messageSize, setMessageSize] = useState(getMessageSize);
  const [editingMessage, setEditingMessage] = useState(null);
  const [replyingToMessage, setReplyingToMessage] = useState(null);
  const [messageContextMenu, setMessageContextMenu] = useState(null);
  const [randomIcon, setRandomIcon] = useState(null);
  const selectedChatIdStr = useMemo(
    () => getConversationId(selectedChat)?.toString() || null,
    [selectedChat]
  );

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

  const optionsMenuRef = useRef(null);
  const chatMenuRef = useRef(null);
  const mediaPickerRef = useRef(null);
  const messageRefs = useRef(new Map());
  const refreshTimeoutsRef = useRef([]);
  const messagesEndRef = useRef(null);
  const shouldAutoScrollRef = useRef(false);
  const isNearBottomRef = useRef(true);
  const animatedMessageIdsRef = useRef(new Set());
  const pendingPvRef = useRef(null);
  const pendingMessagesRef = useRef({});
  const pendingSendMapRef = useRef({});
  const pendingReplyMapRef = useRef({});
  const pendingAckTimersRef = useRef({});
  const recentReceiveRef = useRef({});
  const seenSentRef = useRef({});
  const animatedMessageCleanupTimeoutsRef = useRef(new Map());
  const pendingEditRef = useRef(null);
  const pendingDeleteRef = useRef(new Map());
  const deleteConversationTimeoutRef = useRef(null);
  const statusOfflineTimersRef = useRef({});
  const justOpenedContextMenuRef = useRef(false);
  const messageContextMenuRef = useRef(null);
  const conversationAliasRef = useRef(new Map());
  const previousSelectedChatIdRef = useRef(null);
  const conversationMessagesCacheRef = useRef<Map<string, any[]>>(new Map());

  const updateMessageInput = useCallback((value: string) => {
    messageInputValueRef.current = value;
    setMessageInput(value);
  }, []);

  const markMessageAsEntering = useCallback((messageId) => {
    const id = messageId?.toString();
    if (!id) return;
    animatedMessageIdsRef.current.add(id);
    const existingTimeout = animatedMessageCleanupTimeoutsRef.current.get(id);
    if (existingTimeout) clearTimeout(existingTimeout);
    const timeout = window.setTimeout(() => {
      animatedMessageIdsRef.current.delete(id);
      animatedMessageCleanupTimeoutsRef.current.delete(id);
    }, 300);
    animatedMessageCleanupTimeoutsRef.current.set(id, timeout);
  }, []);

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

  const [unreadCounts, setUnreadCounts] = useState({});
  const unreadCountsRef = useRef({});
  const hasFetchedContactsRef = useRef(false);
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
  const isAtBottomRef = useRef(false);
  const isJumpingToLatestRef = useRef(false);
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const startConversationRef = useRef(null);
  
  const scrollToBottom = useCallback((behavior = 'auto') => {
    const el = messagesEndRef.current;
    const container = messagesContainerRef.current;
    if (container) {
      if (behavior === 'smooth') {
        container.scrollTo({ top: container.scrollHeight, behavior });
      } else {
        container.scrollTop = container.scrollHeight;
      }
    } else if (el) {
      el.scrollIntoView({ behavior, block: 'end' });
    }
    isNearBottomRef.current = true;
    isAtBottomRef.current = true;
    setShowJumpToLatest(false);
  }, []);

  const handleJumpToLatest = useCallback(() => {
    isJumpingToLatestRef.current = true;
    scrollToBottom('smooth');
  }, [scrollToBottom]);

  const scrollToMessage = useCallback((messageId) => {
    if (!messageId) return;
    const target = messageRefs.current.get(messageId.toString());
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => {
        target.classList.add(styles.messageHighlight);
        setTimeout(() => {
          target.classList.remove(styles.messageHighlight);
        }, 1400);
      }, 350);
    }
  }, []);






















  
  // Messages state
  const [messages, setMessages] = useState([]);
  const messagesRef = useRef([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [isLoadingOlderMessages, setIsLoadingOlderMessages] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(true);
  const [messagesOffset, setMessagesOffset] = useState(0);
  const [messagesConversationId, setMessagesConversationId] = useState(null);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const prependAnchorRef = useRef<{ id: string; offset: number; ts: number } | null>(null);
  const stabilizeAnchorRef = useRef<{ id: string; offset: number; until: number } | null>(null);
  const isLoadingMoreRef = useRef(false);
  const fetchRequestIdRef = useRef(0);
  const messagesOffsetRef = useRef(0);
  const hasMoreMessagesRef = useRef(true);
  const isInitialLoadRef = useRef(true);
  const loadMoreSentinelRef = useRef(null);
  const scrollFrameRef = useRef(null);

  useEffect(() => {
    messagesOffsetRef.current = messagesOffset;
  }, [messagesOffset]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);



  const { handleDownloadMessage, loadMediaMessage, manualMediaLoading, mediaDimensions, mediaDimensionsRef, mediaDownloadProgress, mediaPreviewUrls, rememberMediaDimensions, resolvedMediaUrls } = useChatMedia({ autoDownloadMedia, messages, messagesRef, setMessageContextMenu });

  useEffect(() => {
    hasMoreMessagesRef.current = hasMoreMessages;
  }, [hasMoreMessages]);

  useEffect(() => {
    unreadCountsRef.current = unreadCounts;
  }, [unreadCounts]);

  const setUnreadCount = useCallback((conversationIdStr, updater) => {
    if (!conversationIdStr) return;
    setUnreadCounts((prev) => {
      const current = prev[conversationIdStr] || 0;
      const nextValue = typeof updater === 'function' ? updater(current) : updater;
      const next = {
        ...prev,
        [conversationIdStr]: Math.max(0, nextValue),
      };
      unreadCountsRef.current = next;
      return next;
    });
  }, []);

  const updateContactStatus = useCallback((userId, status) => {
    if (!userId) return;
    const userIdStr = userId.toString();
    setContacts((prev) =>
      prev.map((chat) => {
        if (chat?.type !== 'pv') return chat;
        const contactId = (chat.contact_info?._id || chat.contact_info?.id)?.toString();
        if (!contactId || contactId !== userIdStr) return chat;
        if (chat.contact_info?.status === status) return chat;
        return {
          ...chat,
          contact_info: {
            ...chat.contact_info,
            status,
          },
        };
      })
    );
    setSelectedChat((prev) => {
      if (!prev || prev?.type !== 'pv') return prev;
      const contactId = (prev.contact_info?._id || prev.contact_info?.id)?.toString();
      if (!contactId || contactId !== userIdStr) return prev;
      if (prev.contact_info?.status === status) return prev;
      return {
        ...prev,
        contact_info: {
          ...prev.contact_info,
          status,
        },
      };
    });
  }, []);

  const fetchContactStatus = useCallback(async (userId) => {
    if (!userId) return;
    try {
    const cacheBuster = `cb=${Date.now()}`;
    const response = await fetch(`/api/v1/members/${userId}/info?${cacheBuster}`, {
        method: 'GET',
        credentials: 'include',
      });
      if (!response.ok) return;
      const data = await response.json();
      const status = data?.userInfo?.status || data?.status;
      if (!status) return;
      updateContactStatus(userId, status);
    } catch (error) {
      console.error('Failed to fetch user status:', error);
    }
  }, [updateContactStatus]);

  const emitSeenForMessage = useCallback(
    (message, conversationIdStr) => {
      if (!socket || !socket.connected) return;
      if (selectedChatRef.current?.type !== 'pv') return;
      // Only mark messages as seen while the conversation pane is actually
      // visible — on mobile the pane can be "selected" but closed (chat list shown).
      if (!isChatViewVisibleRef.current) return;
      if (!message || !conversationIdStr) return;

      const messageId = getMessageId(message);
      if (!messageId) return;
      // Never emit `seen` for messages that don't have a server id yet —
      // optimistic/pending messages only exist client-side.
      if (message?.status === 'pending' || message?.status === 'error') return;
      if (typeof messageId === 'string'
        && (messageId.startsWith('optimistic-') || messageId.startsWith('receive-') || messageId.startsWith('temp-'))) {
        return;
      }
      if (message?.seen) return;

      const currentUserId = userRef.current?.id?.toString();
      const senderId = getSenderId(message)?.toString();
      if (!senderId || senderId === currentUserId) return;

      const seenSet = seenSentRef.current[conversationIdStr] || new Set();
      if (seenSet.has(messageId)) return;

      socket.emit(SOCKET_EVENTS.SEEN_SEND, {
        conversation_id: conversationIdStr,
        message_id: messageId,
      });
      seenSet.add(messageId);
      seenSentRef.current[conversationIdStr] = seenSet;
    },
    [socket]
  );
  
  // Cache for sender info in group chats (senderId -> {username, profile_pic})
  const [senderInfoCache, setSenderInfoCache] = useState({});

  const selectedChatRef = useRef(null);
  const userRef = useRef(null);
  const activeConversationIdRef = useRef(null);

  useEffect(() => {
    selectedChatRef.current = selectedChat;
  }, [selectedChat]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    contactsRef.current = contacts;
  }, [contacts]);


  useEffect(() => {
    const nextConversationIdStr = selectedChatIdStr;
    const prevConversationIdStr = activeConversationIdRef.current;

    if (socket && socket.connected && prevConversationIdStr && prevConversationIdStr !== nextConversationIdStr) {
      socket.emit(SOCKET_EVENTS.CONVERSATION_LEAVE, { conversationId: prevConversationIdStr });
    }

    activeConversationIdRef.current = nextConversationIdStr;

    if (!socket || !socket.connected || !nextConversationIdStr) {
      return;
    }

    socket.emit(SOCKET_EVENTS.CONVERSATION_JOIN, { conversationId: nextConversationIdStr });
    setUnreadCount(nextConversationIdStr, 0);
    setContacts((prev) =>
      prev.map((chat) => {
        const chatId = getConversationId(chat)?.toString();
        if (chatId !== nextConversationIdStr) return chat;
        return {
          ...chat,
          unread_messages_count: 0,
          unread_count: 0,
        };
      })
    );

    const contactId = selectedChatRef.current?.type === 'pv'
      ? (selectedChatRef.current?.contact_info?._id || selectedChatRef.current?.contact_info?.id)
      : null;
    if (contactId) {
      fetchContactStatus(contactId);
    }

  }, [selectedChatIdStr, setUnreadCount, socket, socketStatus, fetchContactStatus]);

  useEffect(() => {
    const routeId = routeConversationId?.toString();
    if (pendingRouteIdRef.current !== null) {
      if ((routeId ?? '') !== pendingRouteIdRef.current) {
        return;
      }
      pendingRouteIdRef.current = null;
    }

    if (!routeId) {
      if (selectedChatRef.current) {
        setSelectedChat(null);
        setIsMobileChatOpen(false);
      }
      return;
    }

    const resolvedRouteId = conversationAliasRef.current.get(routeId) || routeId;
    const selectedId = getConversationId(selectedChatRef.current)?.toString();
    const resolvedSelectedId = selectedId
      ? (conversationAliasRef.current.get(selectedId) || selectedId)
      : null;
    const matchingChat = contacts.find((chat) => {
      const chatId = getConversationId(chat)?.toString();
      if (!chatId) return false;
      return (conversationAliasRef.current.get(chatId) || chatId) === resolvedRouteId;
    });
    if (matchingChat) {
      if (selectedChatRef.current !== matchingChat && resolvedSelectedId !== resolvedRouteId) {
        setSelectedChat(matchingChat);
        setMessagesConversationId(resolvedRouteId);
        const cached = conversationMessagesCacheRef.current.get(resolvedRouteId);
        if (cached && cached.length > 0) {
          setMessages(cached);
          setIsLoadingMessages(false);
        } else {
          setMessages([]);
          setIsLoadingMessages(!resolvedRouteId.startsWith('temp-'));
        }
        isInitialLoadRef.current = true;
      }
      setIsMobileChatOpen(true);
      if (resolvedRouteId !== routeId) {
        navigate(`/chats/${encodeURIComponent(resolvedRouteId)}`, { replace: true });
      }
      return;
    }

    if (resolvedSelectedId === resolvedRouteId) {
      setIsMobileChatOpen(true);
      return;
    }

    if (routeId.startsWith('temp-')) {
      return;
    }

    if (hasLoadedContacts) {
      navigate('/chats', { replace: true });
    }
  }, [contacts, hasLoadedContacts, navigate, routeConversationId]);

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
    if (!shouldAutoScrollRef.current) {
      return;
    }

    // Ensure DOM is painted with the new message before scrolling.
    requestAnimationFrame(() => {
      scrollToBottom();
    });

    shouldAutoScrollRef.current = false;
  }, [messages.length, scrollToBottom, selectedChat]);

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

  // Fetch contacts on mount
  useEffect(() => {
    if (import.meta.env.DEV && hasFetchedContactsRef.current) {
      return undefined;
    }

    hasFetchedContactsRef.current = true;
    const fetchContacts = async () => {
      try {
        const response = await fetch('/api/v1/user/conversations', {
          method: "GET",
          credentials: "include"
        });

        if (response.ok) {
          const data = await response.json();
          const serverChats = data.conversations || [];
          setContacts((prev) => {
            const serverIds = new Set(
              serverChats.map((chat) => getConversationId(chat)?.toString()).filter(Boolean)
            );
            const selectedId = getConversationId(selectedChatRef.current)?.toString();
            const tempChats = prev.filter((chat) => {
              const id = getConversationId(chat)?.toString();
              if (!id) return false;
              const isTemp = id.startsWith('temp-');
              const aliasedId = conversationAliasRef.current.get(id);
              const isPromoted = aliasedId && aliasedId !== id;
              const missingOnServer = !serverIds.has(id);
              const isSelected = selectedId && selectedId === id;
              const hasPending = (pendingMessagesRef.current[id] || []).length > 0;
              const isEmpty = !chat.last_message?.content;
              return !isPromoted && (isTemp
                || (missingOnServer && (isEmpty || isSelected || hasPending)));
            });
            const tempContactIds = new Set(
              tempChats
                .map((chat) => (chat.contact_info?._id || chat.contact_info?.id)?.toString())
                .filter(Boolean)
            );
            const filteredServerChats = tempContactIds.size === 0
              ? serverChats
              : serverChats.filter((chat) => {
                  if (chat.type !== 'pv') return true;
                  const contactId = (chat.contact_info?._id || chat.contact_info?.id)?.toString();
                  return !contactId || !tempContactIds.has(contactId);
                });
            const mergedServerChats = filteredServerChats.map((chat) => {
              const id = getConversationId(chat)?.toString();
              const existing = id
                ? prev.find((c) => getConversationId(c)?.toString() === id)
                : null;
              const existingByContact = !existing && chat.type === 'pv'
                ? prev.find((c) => {
                    if (c.type !== 'pv') return false;
                    const contactId = (c.contact_info?._id || c.contact_info?.id)?.toString();
                    const serverContactId = (chat.contact_info?._id || chat.contact_info?.id)?.toString();
                    return contactId && serverContactId && contactId === serverContactId;
                  })
                : null;
              const mergedExisting = existing || existingByContact;
              const serverLast = chat?.last_message;
              const existingLast = mergedExisting?.last_message;
              const serverHasLast = Boolean(
                serverLast?.content || serverLast?.text || serverLast?.when || serverLast?.message_id || serverLast?._id || serverLast?.id
              );
              const existingHasLast = Boolean(
                existingLast?.content || existingLast?.text || existingLast?.when || existingLast?.message_id || existingLast?._id || existingLast?.id
              );
              const serverText = serverLast?.content || serverLast?.text || '';
              const existingText = existingLast?.content || existingLast?.text || '';
              const serverTime = new Date(serverLast?.when || serverLast?.created_at || 0).getTime();
              const existingTime = new Date(existingLast?.when || existingLast?.created_at || 0).getTime();
              const keepExistingWhen = serverHasLast
                && existingHasLast
                && serverText
                && existingText
                && serverText === existingText
                && existingTime
                && serverTime
                && existingTime > serverTime;
              const mergedLast = keepExistingWhen
                ? {
                    ...serverLast,
                    ...existingLast,
                    when: existingLast?.when || serverLast?.when,
                    message_id: serverLast?.message_id || serverLast?._id || serverLast?.id || existingLast?.message_id,
                  }
                : serverLast;
              return {
                ...(serverHasLast || !existingHasLast
                  ? { ...chat, last_message: mergedLast }
                  : { ...chat, last_message: existingLast }),
                client_id: mergedExisting?.client_id || chat.client_id,
              };
            });
            return [...tempChats, ...mergedServerChats];
          });
          setHasLoadedContacts(true);
        }
      } catch (error) {
        console.error('Failed to fetch conversations:', error);
        setHasLoadedContacts(true);
      }
    };

    fetchContacts();
  }, []);


  // Set random welcome icon on mount
  useEffect(() => {
    const randomIndex = Math.floor(Math.random() * monoIcons.length);
    setRandomIcon(monoIcons[randomIndex]);
  }, []);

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

  function flushPendingMessages(conversationId) {
    const conversationIdStr = conversationId?.toString();
    if (!conversationIdStr) return;

    const pending = pendingMessagesRef.current[conversationIdStr];
    if (!pending || pending.length === 0) return;

    pendingMessagesRef.current[conversationIdStr] = [];
    setMessages((prev) => {
      const makeSignature = (msg) => {
        const senderId = getSenderId(msg)?.toString() || '';
        const content = msg?.content || msg?.text || '';
        return `${senderId}|${content}`;
      };
      const matchesContentOnly = (msg, candidate) => {
        const content = msg?.content || msg?.text || '';
        const candidateContent = candidate?.content || candidate?.text || '';
        if (!content || !candidateContent || content !== candidateContent) return false;
        const msgTime = new Date(msg?.created_at || msg?.when || 0).getTime();
        const candidateTime = new Date(candidate?.created_at || candidate?.when || 0).getTime();
        if (!msgTime || !candidateTime) return true;
        return Math.abs(msgTime - candidateTime) < 60000;
      };
      const existingSignatures = new Set(prev.map(makeSignature));
      const existingIds = new Set(
        prev.map((msg) => getMessageId(msg)?.toString()).filter(Boolean)
      );
      const merged = [...prev];
      pending.forEach((msg) => {
        const mid = getMessageId(msg)?.toString();
        if (mid) {
          if (existingIds.has(mid)) return;
          merged.push(msg);
          existingIds.add(mid);
          return;
        }

        const signature = makeSignature(msg);
        if (existingSignatures.has(signature)) {
          const pendingTime = new Date(msg?.created_at || msg?.when || 0).getTime();
          const hasCloseMatch = prev.some((m) => {
            const mSignature = makeSignature(m);
            if (mSignature !== signature) return false;
            const mTime = new Date(m?.created_at || m?.when || 0).getTime();
            if (!pendingTime || !mTime) return true;
            return Math.abs(mTime - pendingTime) < 60000;
          });
          if (hasCloseMatch) return;
        }
        if (!getSenderId(msg)) {
          const hasContentMatch = prev.some((m) => matchesContentOnly(m, msg));
          if (hasContentMatch) return;
        }
        merged.push(msg);
        existingSignatures.add(signature);
      });
      return merged;
    });
  }

  const captureScrollAnchor = useCallback(() => {
    const container = messagesContainerRef.current as HTMLElement | null;
    if (!container) return null;
    const containerTop = container.getBoundingClientRect().top;
    let best: { id: string; offset: number } | null = null;
    for (const [id, node] of Array.from(messageRefs.current.entries())) {
      if (!node || !(node as HTMLElement).isConnected) continue;
      const rect = (node as HTMLElement).getBoundingClientRect();
      if (rect.bottom <= containerTop + 1) continue;
      const offset = rect.top - containerTop;
      if (!best || offset < best.offset) best = { id, offset };
    }
    return best ? { ...best, ts: Date.now() } : null;
  }, []);

  const restoreScrollAnchor = useCallback((anchor: { id: string; offset: number }) => {
    const container = messagesContainerRef.current as HTMLElement | null;
    const node = messageRefs.current.get(anchor.id) as HTMLElement | undefined;
    if (!container || !node) return false;
    const delta =
      node.getBoundingClientRect().top - container.getBoundingClientRect().top - anchor.offset;
    if (Math.abs(delta) >= 1) container.scrollTop += delta;
    return true;
  }, []);

  // Fetch messages function - implements lazy loading
  // Initial load: offset=0, limit=10 → fetches last 10 messages (newest)
  // Scroll up: offset=10,20,30... → fetches next 10 older messages each time
  const fetchMessages = useCallback(async (conversationId, offset = 0, append = false) => {
    if (!conversationId || (append && isLoadingMoreRef.current)) return;
    if (conversationId.toString().startsWith('temp-')) {
      return;
    }

    const requestId = append ? fetchRequestIdRef.current : ++fetchRequestIdRef.current;
    const isStale = () => requestId !== fetchRequestIdRef.current;

    if (!append && offset === 0) {
      setIsLoadingMessages(true);
    } else if (append) {
      setIsLoadingOlderMessages(true);
    }
    isLoadingMoreRef.current = true;

    try {
      const limit = MESSAGES_LIMIT;
      const url = `/api/v1/user/messages/${conversationId}?limit=${limit}&offset=${offset}`;
      
      const response = await fetch(url, {
        method: 'GET',
        credentials: 'include',
      });

      if (isStale()) return;

      if (response.ok) {
        const data = await response.json();
        if (isStale()) return;

        const fetchedMessages = data.messages || [];
        
        // Backend returns messages sorted newest first (created_at: -1)
        // We need to reverse them to show oldest first for display
        // Sort messages by date (created_at) - ascending order (oldest first)
        const sortMessagesByDate = (messages) => {
          return [...messages].sort((a, b) => {
            const dateA = new Date(a.created_at || a.when || a.timestamp || 0);
            const dateB = new Date(b.created_at || b.when || b.timestamp || 0);
            return dateA.getTime() - dateB.getTime();
          });
        };
        
        const sortedFetchedMessages = sortMessagesByDate(fetchedMessages);
        
        const activeConversationId = getConversationId(selectedChatRef.current);
        if (activeConversationId?.toString() !== conversationId.toString()) {
          return;
        }
        const currentUserId = userRef.current?.id?.toString();
        const normalizedFetchedMessages = sortedFetchedMessages.map((message) =>
          normalizeMessage(message, selectedChatRef.current, currentUserId)
        );

        if (append) {
          const existingIds = new Set(
            messagesRef.current.map((msg) => getMessageId(msg)?.toString()).filter(Boolean)
          );
          const olderMessages = normalizedFetchedMessages.filter((msg) => {
            const id = getMessageId(msg)?.toString();
            return id && !existingIds.has(id);
          });

          if (olderMessages.length > 0) {
            prependAnchorRef.current = captureScrollAnchor();
            setMessages((prevMessages) => {
              const ids = new Set(
                prevMessages.map((msg) => getMessageId(msg)?.toString()).filter(Boolean)
              );
              const fresh = olderMessages.filter((msg) => !ids.has(getMessageId(msg)?.toString()));
              return fresh.length ? [...fresh, ...prevMessages] : prevMessages;
            });
          }
          flushPendingMessages(conversationId);
        } else {
          // Initial load: replace messages with the last 10 messages (newest)
          // Already sorted oldest->newest
          if (sortedFetchedMessages.length === 0) {
            const currentChat = selectedChatRef.current;
            const lastMessage = currentChat?.last_message;
            const lastMsgText = lastMessage?.content || lastMessage?.text || getMessagePreviewText(lastMessage);
            if (lastMsgText) {
              const fallbackMessage = {
                _id: `fallback-${conversationId}`,
                id: `fallback-${conversationId}`,
                conversation_id: conversationId,
                sender: lastMessage.sender || '',
                type: lastMessage.type || 'text',
                content: lastMsgText,
                created_at: lastMessage.when || lastMessage.created_at || new Date().toISOString(),
                edited: false,
              };
              setMessages([fallbackMessage]);
            } else {
              setMessages([]);
            }
          } else {
            setMessages((prev) => reconcileMessages(prev, normalizedFetchedMessages));
          }
          flushPendingMessages(conversationId);
          isInitialLoadRef.current = true;
        }

        setMessagesConversationId(conversationId.toString());
        // Check if there are more messages to load
        // If we got exactly limit (10) messages, there might be more
        // If we got fewer than limit, we've reached the end (no more messages)
        setHasMoreMessages(fetchedMessages.length === limit);
        // Update offset for next fetch (increment by number of messages fetched)
        // This ensures we skip already-loaded messages on next fetch
        setMessagesOffset(offset + fetchedMessages.length);
        
        // Mark that we're no longer on initial load after first fetch
        if (append) {
          isInitialLoadRef.current = false;
        }
      } else {
        console.error('Failed to fetch messages:', response.status);
        setHasMoreMessages(false);
      }
    } catch (error) {
      console.error('Error fetching messages:', error);
      setHasMoreMessages(false);
    } finally {
      if (!isStale()) {
        setIsLoadingMessages(false);
        setIsLoadingOlderMessages(false);
        isLoadingMoreRef.current = false;
      }
    }
  }, [captureScrollAnchor]);

  // Reopen refresh: when the conversation pane becomes visible again while a
  // conversation is already selected (mobile back-button return), messages may
  // have arrived while the pane was hidden. Re-fetch from the server so the
  // view includes them — the selectedChatIdStr effect won't fire because the
  // selection never changed.
  const wasChatViewVisibleRef = useRef(isChatViewVisible);
  useEffect(() => {
    const wasVisible = wasChatViewVisibleRef.current;
    wasChatViewVisibleRef.current = isChatViewVisible;
    if (!isChatViewVisible || wasVisible) return;

    const conversationIdStr = activeConversationIdRef.current?.toString();
    if (!conversationIdStr || conversationIdStr.startsWith('temp-')) return;
    if (previousSelectedChatIdRef.current !== conversationIdStr) return;

    setUnreadCount(conversationIdStr, 0);
    setContacts((prev) =>
      prev.map((chat) =>
        getConversationId(chat)?.toString() === conversationIdStr
          ? { ...chat, unread_messages_count: 0, unread_count: 0 }
          : chat
      )
    );
    isInitialLoadRef.current = true;
    fetchMessages(conversationIdStr, 0, false);
  }, [isChatViewVisible, fetchMessages, setUnreadCount]);

  const loadOlderMessages = useCallback(() => {
    if (!selectedChat || isLoadingMoreRef.current || !hasMoreMessagesRef.current) return;

    const conversationId = selectedChat?._id || selectedChat?.id;
    if (!conversationId) return;

    fetchMessages(conversationId, messagesOffsetRef.current, true);
  }, [fetchMessages, selectedChat]);

  useEffect(() => {
    const root = messagesContainerRef.current;
    const target = loadMoreSentinelRef.current;
    if (!root || !target || !selectedChatIdStr || messages.length === 0 || isInitialLoadRef.current) {
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && hasMoreMessagesRef.current && !isLoadingMoreRef.current) {
          if (root.scrollTop <= 120) {
            loadOlderMessages();
          }
        }
      },
      {
        root,
        threshold: 0,
      }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [loadOlderMessages, messages.length, selectedChatIdStr]);

  // Fetch messages when selectedChat changes
  useEffect(() => {
    if (!selectedChatIdStr) {
      setMessages([]);
      isJumpingToLatestRef.current = false;
      setShowJumpToLatest(false);
      setMessagesOffset(0);
      setHasMoreMessages(true);
      setMessagesConversationId(null);
      isInitialLoadRef.current = true;
      previousSelectedChatIdRef.current = null;
      return;
    }

    const conversationId = selectedChatIdStr;
    const prevId = previousSelectedChatIdRef.current;
    const resolvedPrev = prevId
      ? (conversationAliasRef.current.get(prevId) || prevId)
      : null;
    const resolvedNext = conversationAliasRef.current.get(conversationId) || conversationId;
    const isSameConversation = resolvedPrev && resolvedNext && resolvedPrev === resolvedNext;

    if (!isSameConversation) {
      // Check cache first to avoid blank screen flash and lag when switching chats
      const cached = conversationMessagesCacheRef.current.get(resolvedNext.toString());
      if (cached && cached.length > 0) {
        setMessages(cached);
        setIsLoadingMessages(false);
      } else {
        setMessages([]);
        setIsLoadingMessages(!conversationId.toString().startsWith('temp-'));
      }
      isInitialLoadRef.current = true;
      isJumpingToLatestRef.current = false;
      setShowJumpToLatest(false);
      setMessagesOffset(0);
      setHasMoreMessages(true);
      setMessagesConversationId(conversationId);
      if (!conversationId.toString().startsWith('temp-')) {
        fetchMessages(conversationId, 0, false);
      }
    } else {
      // Keep messages when temp id is replaced by real id.
      setMessagesConversationId(resolvedNext);
    }
    previousSelectedChatIdRef.current = conversationId;
  }, [selectedChatIdStr, fetchMessages]);

  // Keep messages cache up to date for instant reopening
  useEffect(() => {
    if (messagesConversationId && messages.length > 0) {
      conversationMessagesCacheRef.current.set(messagesConversationId.toString(), messages);
    }
  }, [messagesConversationId, messages]);

  // Fetch sender info for group messages
  useEffect(() => {
    const isGroupChat = selectedChat?.type === 'group';
    if (!isGroupChat || messages.length === 0) return;

    const currentUserId = user?.id?.toString() || user?.id;
    
    // Get unique sender IDs from received messages
    const uniqueSenderIds = [...new Set(
      messages
        .filter((msg) => {
          const messageSenderId = msg.sender?.toString() || msg.sender;
          return messageSenderId && messageSenderId !== currentUserId; // Only received messages
        })
        .map((msg) => msg.sender?.toString() || msg.sender)
        .filter(Boolean)
    )];

    // Fetch sender info for each unique sender that's not in cache
    // Backend endpoint /api/v1/members/<userid>/info accepts user ID directly
    uniqueSenderIds.forEach((senderId) => {
      const senderIdStr = senderId.toString();
      // Skip if already in cache
      if (senderInfoCache[senderIdStr]) {
        return;
      }

      // Fetch member info using sender ID directly
      const cacheBuster = `cb=${Date.now()}`;
      fetch(`/api/v1/members/${senderIdStr}/info?${cacheBuster}`, {
        method: 'GET',
        credentials: 'include',
      })
        .then((response) => {
          if (response.ok) {
            return response.json();
          }
          throw new Error('Failed to fetch member info');
        })
        .then((data) => {
          // Backend returns: { state: "success", member_info: { username, profile_pic, ... } }
          const memberInfo = data.member_info || {};
          const senderInfo = {
            username: memberInfo.username || 'Unknown',
            profile_pic: memberInfo.profile_pic || null,
          };
          
          setSenderInfoCache((prev) => ({
            ...prev,
            [senderIdStr]: senderInfo,
          }));
        })
        .catch((error) => {
          console.error('Failed to fetch member info for sender ID', senderIdStr, error);
        });
    });
  }, [messages, selectedChat, senderInfoCache, user?.id]);

  // Keep only lightweight position tracking in the scroll event. Older-page loading
  // is driven by the sentinel observer above, avoiding timer churn during momentum scroll.
  const handleScroll = useCallback((event) => {
    const container = event.currentTarget;
    if (scrollFrameRef.current) return;

    scrollFrameRef.current = requestAnimationFrame(() => {
      const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
      isNearBottomRef.current = distanceFromBottom < 120;
      isAtBottomRef.current = distanceFromBottom < 6;
      if (isJumpingToLatestRef.current) {
        setShowJumpToLatest(false);
        if (distanceFromBottom < 6) {
          isJumpingToLatestRef.current = false;
        }
      } else {
        const shouldShowJumpButton = distanceFromBottom > 120;
        setShowJumpToLatest((current) => (
          current === shouldShowJumpButton ? current : shouldShowJumpButton
        ));
      }
      scrollFrameRef.current = null;
    });
  }, []);

  // Handle scroll position after messages update
  useLayoutEffect(() => {
    const container = messagesContainerRef.current as HTMLElement | null;
    if (!container) return;

    if (isInitialLoadRef.current && messages.length > 0) {
      container.scrollTop = container.scrollHeight;
      isInitialLoadRef.current = false;
      prependAnchorRef.current = null;
      return;
    }

    const anchor = prependAnchorRef.current;
    if (anchor) {
      prependAnchorRef.current = null;
      if (Date.now() - anchor.ts < 3000) {
        restoreScrollAnchor(anchor);
        stabilizeAnchorRef.current = {
          id: anchor.id,
          offset: anchor.offset,
          until: Date.now() + 1200,
        };
      }
    }
  }, [messages, messagesConversationId, restoreScrollAnchor]);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    // While the conversation pane is hidden (mobile chat list shown), don't
    // observe anything — visibility of an off-screen pane means nothing.
    if (!isChatViewVisible) return undefined;

    const conversationIdStr = activeConversationIdRef.current?.toString();
    if (!conversationIdStr) return;

    const messageById = new Map<string, any>();
    messages.forEach((msg: any) => {
      const id = getMessageId(msg)?.toString();
      if (id) messageById.set(id, msg);
    });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const messageId = entry.target.getAttribute('data-message-id');
          if (!messageId) return;
          const message = messageById.get(messageId);
          if (!message) return;
          emitSeenForMessage(message, conversationIdStr);
        });
      },
      {
        root: container,
        threshold: 0.6,
      }
    );

    messageRefs.current.forEach((node, key) => {
      if (node && key) {
        node.setAttribute('data-message-id', key);
        observer.observe(node);
      }
    });

    return () => {
      observer.disconnect();
    };
  }, [emitSeenForMessage, messages, selectedChat, isChatViewVisible]);

  // Filter chats based on search query
  const filteredChats = useMemo(() => {
    if (!searchQuery.trim()) return contacts;
    
    const query = searchQuery.toLowerCase();
    return contacts.filter((chat) => {
      if (chat.type === "pv") {
        return chat.contact_info?.username?.toLowerCase().includes(query);
      }
      return chat.group_name?.toLowerCase().includes(query);
    });
  }, [searchQuery, contacts]);

  const sortedChats = useMemo(() => {
    const getTime = (chat) => {
      const when = chat?.last_message?.created_at
        || chat?.last_message?.when
        || chat?.last_message?.time
        || chat?.last_message?.timestamp
        || chat?.updated_at
        || chat?.created_at;
      const timestamp = when ? new Date(when).getTime() : 0;
      return Number.isFinite(timestamp) ? timestamp : 0;
    };
    // Conversations with unread messages first, then the rest. Each group is newest first.
    return [...filteredChats].sort((a, b) => {
      const aHasUnread = getChatUnreadCount(a, unreadCounts) > 0;
      const bHasUnread = getChatUnreadCount(b, unreadCounts) > 0;
      if (aHasUnread !== bHasUnread) return aHasUnread ? -1 : 1;
      return getTime(b) - getTime(a);
    });
  }, [filteredChats, unreadCounts]);

  const tabbedChats = useMemo(() => {
    if (activeTab === 'personal') {
      return sortedChats.filter(isPersonalTabChat);
    }
    if (activeTab === 'groups') {
      return sortedChats.filter(isGroupTabChat);
    }
    return sortedChats;
  }, [activeTab, sortedChats]);

  // Unread message totals for each tab. Built from the full list, not the
  // search-filtered one, so typing in search does not change the tab numbers.
  const tabUnreadCounts = useMemo(() => {
    const totals = { all: 0, personal: 0, groups: 0 };
    contacts.forEach((chat) => {
      const unread = getChatUnreadCount(chat, unreadCounts);
      if (unread <= 0) return;
      totals.all += unread;
      if (isPersonalTabChat(chat)) totals.personal += unread;
      if (isGroupTabChat(chat)) totals.groups += unread;
    });
    return totals;
  }, [contacts, unreadCounts]);





  // Handle options menu toggle
  const handleOptionsMenuToggle = useCallback(() => {
    setIsOptionsMenuOpen((prev) => !prev);
  }, []);















  const mediaUploadRequestsRef = useRef(new Map());
  const mediaUploadTasksRef = useRef(new Map());
  const { deleteTargetName, handleCloseChat, handleCloseModal, handleDeleteConversation, handleNewConversation, handleOpenDeleteConversation, handleSelectChat, handleSelectUser, promotePendingConversation, refreshContacts, setConversationAlias } = useChatConversations({ contacts, contactsRef, conversationAliasRef, conversationMessagesCacheRef, deleteConfirm, deleteConversationTimeoutRef, isDeletingConversation, isInitialLoadRef, mediaUploadTasksRef, navigate, pendingMessagesRef, pendingReplyMapRef, pendingRouteIdRef, pendingSendMapRef, routeConversationId, selectedChat, selectedChatRef, setContacts, setConversationContextMenu, setDeleteConfirm, setDeleteForEveryone, setHasLoadedContacts, setIsChatMenuOpen, setIsDeletingConversation, setIsLoadingMessages, setIsMobileChatOpen, setIsNewConversationModalOpen, setMessages, setMessagesConversationId, setSelectedChat, setUnreadCounts, socket, unreadCountsRef, user });
  useChatRealtime({ activeConversationIdRef, contacts, contactsRef, deleteConversationTimeoutRef, emitSeenForMessage, flushPendingMessages, isChatViewVisibleRef, isNearBottomRef, location, markMessageAsEntering, mediaDimensionsRef, mediaUploadTasksRef, messagesRef, navigate, pendingAckTimersRef, pendingDeleteRef, pendingEditRef, pendingMessagesRef, pendingPvRef, pendingReplyMapRef, pendingRouteIdRef, pendingSendMapRef, promotePendingConversation, recentReceiveRef, refreshContacts, refreshTimeoutsRef, rememberMediaDimensions, seenSentRef, selectedChatRef, setContacts, setConversationAlias, setDeleteConfirm, setIsDeletingConversation, setIsMobileChatOpen, setMessages, setMessagesConversationId, setSelectedChat, setUnreadCount, setUnreadCounts, shouldAutoScrollRef, socket, startConversationRef, statusOfflineTimersRef, unreadCountsRef, updateContactStatus, user, userRef });
  const pendingPvMediaCreationsRef = useRef(new Map());
  const pendingPvMediaCreationQueueRef = useRef(Promise.resolve());
  const sendMediaMessageRef = useRef(null);
  const { closePendingMedia, handleCancelMediaUpload, handleFileChange, handleSendLocationClick, handleSendMedia, handleSendPendingMedia, handleUploadFileClick, handleUploadMediaClick, handleUploadMusicClick, mediaUploadProgress, openAttachmentPicker, pendingMediaItems, removePendingMedia, selectedPendingMediaId, sendMediaMessage, setSelectedPendingMediaId, updatePendingMediaCaption } = useChatMediaUpload({ mediaUploadRequestsRef, mediaUploadTasksRef, pendingPvMediaCreationsRef, pendingPvMediaCreationQueueRef, sendMediaMessageRef, conversationAliasRef, markMessageAsEntering, mediaDimensionsRef, messagesRef, pendingAckTimersRef, pendingPvRef, pendingReplyMapRef, pendingSendMapRef, refreshContacts, rememberMediaDimensions, replyingToMessage, scrollToBottom, selectedChat, setContacts, setIsMediaPickerOpen, setIsOptionsMenuOpen, setMessages, setReplyingToMessage, shouldAutoScrollRef, socket, user });
  const { handleCancelDeleteLastMessage, handleCancelDeleteMessage, handleConfirmDeleteLastMessage, handleConfirmDeleteMessage, handleDeleteMessage, handleEditCancel, handleEditSubmit, handleReplyToMessage, handleResendMessage, handleSendMessage } = useChatMessaging({ activeConversationIdRef, contactsRef, deleteLastMessageAlert, deleteMessageForEveryone, editingMessage, markMessageAsEntering, mediaDimensionsRef, mediaUploadTasksRef, messageDeleteConfirm, messageInput, messageInputRef, messagesRef, pendingAckTimersRef, pendingDeleteRef, pendingEditRef, pendingPvMediaCreationsRef, pendingPvRef, pendingReplyMapRef, pendingSendMapRef, promotePendingConversation, refreshContacts, rememberMediaDimensions, replyingToMessage, scrollToBottom, selectedChat, selectedChatRef, sendMediaMessageRef, setContacts, setDeleteLastMessageAlert, setDeleteMessageForEveryone, setEditingMessage, setMessageContextMenu, setMessageDeleteConfirm, setMessages, setMessagesConversationId, setReplyingToMessage, shouldAutoScrollRef, socket, updateMessageInput, user });



  const { isRecording, mediaRecorderRef, recordingDuration, recordingStreamRef, recordingTimerRef, startRecording, stopRecording } = useChatMediaRecording({ sendMediaMessage });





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

  const activeMediaItems = giphyGifs;

  useEffect(() => {
    if (!mediaViewer) return undefined;
    const handleViewerKeyDown = (event) => {
      if (event.key === 'Escape') setMediaViewer(null);
    };
    window.addEventListener('keydown', handleViewerKeyDown);
    return () => window.removeEventListener('keydown', handleViewerKeyDown);
  }, [mediaViewer]);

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

  const activeChatId = getConversationId(selectedChat);
  const activeChatIdStr = activeChatId?.toString();
  const messagesConversationIdStr = messagesConversationId?.toString();
  const resolvedActiveId = activeChatIdStr
    ? (conversationAliasRef.current.get(activeChatIdStr) || activeChatIdStr)
    : null;
  const resolvedMessagesId = messagesConversationIdStr
    ? (conversationAliasRef.current.get(messagesConversationIdStr) || messagesConversationIdStr)
    : null;
  const shouldRenderMessages = resolvedActiveId && resolvedMessagesId && resolvedActiveId === resolvedMessagesId;
  const visibleMessages = shouldRenderMessages ? messages : [];
  const messagesById = useMemo(() => {
    const byId = new Map<string, any>();
    messages.forEach((message) => {
      const id = getMessageId(message)?.toString();
      if (id) byId.set(id, message);
    });
    return byId;
  }, [messages]);

  return (
    <div
      className={`${styles.chatsPageContainer} ${isMobileChatOpen ? styles.mobileChatOpen : ''}`}
      style={chatThemeStyle as React.CSSProperties}
    >
      <Sidebar className={styles.sidebar} />

      <MobileMenu open={isMobileMenuOpen} onClose={() => setIsMobileMenuOpen(false)} />

      <ChatListSidebar
        user={user}
        contacts={contacts}
        tabbedChats={tabbedChats}
        tabUnreadCounts={tabUnreadCounts}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        selectedChat={selectedChat}
        unreadCounts={unreadCounts}
        senderInfoCache={senderInfoCache}
        onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
        onSelectChat={handleSelectChat}
        onOpenConversationContextMenu={handleOpenConversationContextMenu}
        onNewConversation={handleNewConversation}
      />
  
      <main
        className={`${styles.chatMain} ${hasWallpaper ? styles.chatMainWallpaper : ''}`}
        style={wallpaperStyle}
      >
        {selectedChat ? (
          <>
            <ChatHeader
              chat={selectedChat}
              isMenuOpen={isChatMenuOpen}
              menuRef={chatMenuRef}
              onBack={handleCloseChat}
              onOpenMember={(memberId) => navigate(`/members/${memberId}`)}
              onToggleMenu={() => setIsChatMenuOpen((prev) => !prev)}
              onDeleteConversation={handleOpenDeleteConversation}
            />
  
            <div 
              className={styles.messagesContainer}
              ref={messagesContainerRef}
              onScroll={handleScroll}
            >
              {isLoadingMessages && visibleMessages.length === 0 && (
                <div className={styles.loadingMessages}>
                  <div className={styles.loadingCenter}>
                    <div className={styles.loadingPulse}>
                      <span />
                      <span />
                      <span />
                    </div>
                  </div>
                </div>
              )}
              <div ref={loadMoreSentinelRef} className={styles.loadMoreSentinel} aria-hidden="true" />
              {!isLoadingMessages && visibleMessages.length === 0 && !selectedChat?.last_message && (
                <div className={styles.emptyMessages}>
                  <p>No messages yet. Start the conversation!</p>
                </div>
              )}
              {isLoadingOlderMessages && (
                <div className={styles.loadingMore} role="status">
                  <span className={styles.lazyLoadSpinner} />
                  <span>Loading older messages</span>
                </div>
              )}
              <div className={styles.messagesWrapper}>
              {visibleMessages.map((message, index) => {
                const currentMsgDate = message.created_at || message.when;
                const prevMsgDate = index > 0 ? (visibleMessages[index - 1].created_at || visibleMessages[index - 1].when) : null;
                const currentDateObj = new Date(currentMsgDate).toDateString();
                const prevDateObj = prevMsgDate ? new Date(prevMsgDate).toDateString() : null;
                const showDateSeparator = !prevDateObj || currentDateObj !== prevDateObj;

                const messageSenderId = getSenderId(message)?.toString();
                const messageId = message._id || message.id || `msg-${index}`;
                const mediaStateKey = getMediaStateKey(message);
                const replyReference = message.reply_to
                  || message.replyTo
                  || message.reply_to_message
                  || message.replied_to;
                const replyTargetId = getReplyMessageId(replyReference)?.toString();
                const replyTarget = replyTargetId
                  ? messagesById.get(replyTargetId)
                  : null;
                const replyPreview = buildReplyPreview(replyTarget || replyReference);
                const messageRenderKey = message?.client_id || messageId;
                const messageAnimKey = (message?.client_id || messageId)?.toString();
                const isEntering = Boolean(
                  (messageAnimKey && animatedMessageIdsRef.current.has(messageAnimKey))
                );

                return (
                  <MessageBubble
                    key={messageRenderKey}
                    message={message}
                    index={index}
                    user={user}
                    selectedChat={selectedChat}
                    showDateSeparator={showDateSeparator}
                    dateSeparatorText={formatDateSeparator(currentMsgDate)}
                    isEntering={isEntering}
                    replyPreview={replyPreview}
                    senderInfo={messageSenderId ? senderInfoCache[messageSenderId] : null}
                    resolvedMediaUrl={resolvedMediaUrls[mediaStateKey]}
                    mediaPreviewUrl={mediaPreviewUrls[mediaStateKey]}
                    isManualMediaLoading={Boolean(manualMediaLoading[mediaStateKey])}
                    downloadProgress={mediaDownloadProgress[mediaStateKey]}
                    uploadProgress={mediaUploadProgress[messageId]}
                    mediaDimensions={mediaDimensions[mediaStateKey]}
                    onSetRef={(el) => {
                      const id = messageId?.toString();
                      if (!id) return;
                      if (el) {
                        messageRefs.current.set(id, el);
                      } else {
                        messageRefs.current.delete(id);
                      }
                    }}
                    onContextMenu={handleBubbleContextMenu}
                    onLongPress={(message, isMine, x, y) => openMessageContextMenu(x, y, message, isMine)}
                    onDoubleClick={handleReplyToMessage}
                    onMemberClick={handleMemberClick}
                    onScrollToMessage={scrollToMessage}
                    onResendMessage={handleResendMessage}
                    onCancelMediaUpload={handleCancelMediaUpload}
                    onLoadMediaMessage={loadMediaMessage}
                    onDownloadMessage={handleDownloadMessage}
                    onOpenMediaViewer={setMediaViewer}
                    onRememberMediaDimensions={(dims) => {
                      if (mediaStateKey) rememberMediaDimensions(mediaStateKey, dims);
                    }}
                  />
                );
              })}
                <div ref={messagesEndRef} />
              </div>
            </div>

            {showJumpToLatest && visibleMessages.length > 0 && (
              <button
                type="button"
                className={styles.jumpToLatestButton}
                onClick={handleJumpToLatest}
                aria-label="Jump to latest message"
                title="Jump to latest message"
              >
                <FontAwesomeIcon icon={faArrowDown} aria-hidden="true" />
              </button>
            )}
  
            <MediaViewerModal
              media={mediaViewer}
              onClose={() => setMediaViewer(null)}
              onDownload={handleDownloadMessage}
            />

            <PendingMediaComposer
              items={pendingMediaItems}
              selectedId={selectedPendingMediaId}
              onSelectId={setSelectedPendingMediaId}
              onRemove={removePendingMedia}
              onUpdateCaption={updatePendingMediaCaption}
              onSend={handleSendPendingMedia}
              onClose={closePendingMedia}
              onAddMore={() => openAttachmentPicker('file-upload')}
            />

            <ChatInputBar
              onFileChange={handleFileChange}
              isOptionsMenuOpen={isOptionsMenuOpen}
              optionsMenuRef={optionsMenuRef}
              onOptionsMenuToggle={handleOptionsMenuToggle}
              onUploadMediaClick={handleUploadMediaClick}
              onUploadFileClick={handleUploadFileClick}
              onUploadMusicClick={handleUploadMusicClick}
              onSendLocationClick={handleSendLocationClick}
              replyingToMessage={replyingToMessage}
              onCancelReply={() => setReplyingToMessage(null)}
              user={user}
              selectedChat={selectedChat}
              messageInput={messageInput}
              messageInputRef={messageInputRef}
              onMessageInputChange={updateMessageInput}
              editingMessage={editingMessage}
              onEditSubmit={handleEditSubmit}
              onEditCancel={handleEditCancel}
              onSendMessage={handleSendMessage}
              isMediaPickerOpen={isMediaPickerOpen}
              mediaPickerRef={mediaPickerRef}
              onToggleMediaPicker={() => setIsMediaPickerOpen((prev) => !prev)}
              mediaTab={mediaTab}
              onTabChange={setMediaTab}
              gifQuery={gifQuery}
              onGifQueryChange={setGifQuery}
              giphyError={giphyError}
              isGiphyLoading={isGiphyLoading}
              activeMediaItems={activeMediaItems}
              onSendMedia={handleSendMedia}
              onEmojiClick={(emoji) => updateMessageInput(`${messageInputValueRef.current}${emoji}`)}
              isRecording={isRecording}
              recordingDuration={recordingDuration}
              onStartRecording={startRecording}
              onStopRecording={stopRecording}
            />

        {messageContextMenu && (
          <MessageContextMenu
            menu={messageContextMenu}
            menuRef={messageContextMenuRef}
            onCopy={handleCopyMessageText}
            onReply={handleReplyToMessage}
            onDownload={handleDownloadMessage}
            onEdit={(m) => {
              setEditingMessage(m);
              updateMessageInput(m?.content || m?.text || '');
              setMessageContextMenu(null);
              setReplyingToMessage(null);
            }}
            onDelete={handleDeleteMessage}
            onResend={(m) => {
              handleResendMessage(m);
              setMessageContextMenu(null);
            }}
          />
        )}
          </>
        ) : (
          <div className={styles.noChatSelected}>
            <div className={styles.emptyChatMessage}>
              <p className={styles.emptyChatTitle}>
                {randomIcon && <img src={randomIcon} alt="Welcome" className={styles.welcomeIcon} />}
                Welcome back
              </p>
              <p className={styles.emptyChatSubtitle}>Pick a conversation to start talking</p>
            </div>
          </div>
        )}
        {conversationContextMenu && (
          <ConversationContextMenu
            menu={conversationContextMenu}
            onClose={() => setConversationContextMenu(null)}
            onDelete={handleOpenDeleteConversation}
          />
        )}
        <DeleteConversationModal
          isOpen={deleteConfirm.open}
          targetName={deleteTargetName}
          deleteForEveryone={deleteForEveryone}
          onToggleDeleteForEveryone={setDeleteForEveryone}
          isDeleting={isDeletingConversation}
          onConfirm={() => handleDeleteConversation(deleteForEveryone ? 'all' : 'me')}
          onCancel={() => setDeleteConfirm({ open: false, conversationId: null })}
        />

        <DeleteLastMessageAlertModal
          isOpen={deleteLastMessageAlert.open}
          onConfirm={handleConfirmDeleteLastMessage}
          onCancel={handleCancelDeleteLastMessage}
        />

        <DeleteMessageModal
          isOpen={messageDeleteConfirm.open}
          deleteForEveryone={deleteMessageForEveryone}
          onToggleDeleteForEveryone={setDeleteMessageForEveryone}
          onConfirm={handleConfirmDeleteMessage}
          onCancel={handleCancelDeleteMessage}
        />
      </main>
  
      <NewConversationModal
        isOpen={isNewConversationModalOpen}
        onClose={handleCloseModal}
        onSelectUser={handleSelectUser}
      />
    </div>
  );
}

export default ChatsPage;
