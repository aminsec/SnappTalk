import { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useCallback } from 'react';
import { MESSAGES_LIMIT, getMessagePreviewText, getConversationId, getMessageId, getSenderId, normalizeMessage } from '../../../utils/chatHelpers';
import styles from '../Chat.module.css';
import { reconcileMessages } from '../../../utils/chatPageHelpers';

export function useChatMessages({
  activeConversationIdRef,
  conversationAliasRef,
  conversationMessagesCacheRef,
  emitSeenForMessage,
  isChatViewVisible,
  isNearBottomRef,
  messageRefs,
  messagesEndRef,
  pendingMessagesRef,
  previousSelectedChatIdRef,
  selectedChat,
  selectedChatIdStr,
  selectedChatRef,
  senderInfoCache,
  setContacts,
  setSenderInfoCache,
  setUnreadCount,
  shouldAutoScrollRef,
  user,
  userRef,
}: any) {
  const isAtBottomRef = useRef(false);

  const isJumpingToLatestRef = useRef(false);

  const [showJumpToLatest, setShowJumpToLatest] = useState(false);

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

  useEffect(() => {
    hasMoreMessagesRef.current = hasMoreMessages;
  }, [hasMoreMessages]);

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
    for (const [id, node] of Array.from((messageRefs.current as Map<string, any>).entries())) {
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

  return {
    flushPendingMessages,
    handleJumpToLatest,
    handleScroll,
    isInitialLoadRef,
    isLoadingMessages,
    isLoadingOlderMessages,
    loadMoreSentinelRef,
    messages,
    messagesContainerRef,
    messagesConversationId,
    messagesRef,
    scrollFrameRef,
    scrollToBottom,
    scrollToMessage,
    setIsLoadingMessages,
    setMessages,
    setMessagesConversationId,
    showJumpToLatest,
  };
}
