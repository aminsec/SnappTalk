import { useState, useRef } from 'react';
import { useMemo } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/shared/state/useAuth';
import { useSocket } from '@/shared/state/useSocket';
import { getConversationId } from '../../../utils/chatHelpers';
import { getAutoDownloadMedia } from '@/shared/utils/mediaPreferences';

export function useChatSharedState({  }: any) {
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

  const [deleteLastMessageAlert, setDeleteLastMessageAlert] = useState({
    open: false,
    message: null,
    contactName: '',
  });

  const [editingMessage, setEditingMessage] = useState(null);

  const [replyingToMessage, setReplyingToMessage] = useState(null);

  const [messageContextMenu, setMessageContextMenu] = useState(null);

  const selectedChatIdStr = useMemo(
    () => getConversationId(selectedChat)?.toString() || null,
    [selectedChat]
  );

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

  const conversationAliasRef = useRef(new Map());

  const previousSelectedChatIdRef = useRef(null);

  const conversationMessagesCacheRef = useRef<Map<string, any[]>>(new Map());

  const startConversationRef = useRef(null);

  // Cache for sender info in group chats (senderId -> {username, profile_pic})
  const [senderInfoCache, setSenderInfoCache] = useState({});

  const activeConversationIdRef = useRef(null);

  const mediaUploadRequestsRef = useRef(new Map());

  const mediaUploadTasksRef = useRef(new Map());

  const pendingPvMediaCreationsRef = useRef(new Map());

  const pendingPvMediaCreationQueueRef = useRef(Promise.resolve());

  const sendMediaMessageRef = useRef(null);

  return {
    activeConversationIdRef,
    activeTab,
    animatedMessageCleanupTimeoutsRef,
    animatedMessageIdsRef,
    autoDownloadMedia,
    contacts,
    contactsRef,
    conversationAliasRef,
    conversationContextMenu,
    conversationMessagesCacheRef,
    deleteConfirm,
    deleteConversationTimeoutRef,
    deleteForEveryone,
    deleteLastMessageAlert,
    deleteMessageForEveryone,
    editingMessage,
    hasLoadedContacts,
    isChatMenuOpen,
    isDeletingConversation,
    isMediaPickerOpen,
    isMobileMenuOpen,
    isNearBottomRef,
    isNewConversationModalOpen,
    isOptionsMenuOpen,
    location,
    mediaUploadRequestsRef,
    mediaUploadTasksRef,
    mediaViewer,
    messageContextMenu,
    messageDeleteConfirm,
    messageInput,
    messageInputRef,
    messageInputValueRef,
    messageRefs,
    messagesEndRef,
    navigate,
    pendingAckTimersRef,
    pendingDeleteRef,
    pendingEditRef,
    pendingMessagesRef,
    pendingPvMediaCreationQueueRef,
    pendingPvMediaCreationsRef,
    pendingPvRef,
    pendingReplyMapRef,
    pendingRouteIdRef,
    pendingSendMapRef,
    previousSelectedChatIdRef,
    recentReceiveRef,
    refreshTimeoutsRef,
    replyingToMessage,
    routeConversationId,
    searchQuery,
    seenSentRef,
    selectedChat,
    selectedChatIdStr,
    sendMediaMessageRef,
    senderInfoCache,
    setActiveTab,
    setAutoDownloadMedia,
    setContacts,
    setConversationContextMenu,
    setDeleteConfirm,
    setDeleteForEveryone,
    setDeleteLastMessageAlert,
    setDeleteMessageForEveryone,
    setEditingMessage,
    setHasLoadedContacts,
    setIsChatMenuOpen,
    setIsDeletingConversation,
    setIsMediaPickerOpen,
    setIsMobileMenuOpen,
    setIsNewConversationModalOpen,
    setIsOptionsMenuOpen,
    setMediaViewer,
    setMessageContextMenu,
    setMessageDeleteConfirm,
    setMessageInput,
    setReplyingToMessage,
    setSearchQuery,
    setSelectedChat,
    setSenderInfoCache,
    shouldAutoScrollRef,
    socket,
    socketStatus,
    startConversationRef,
    statusOfflineTimersRef,
    user,
  };
}
