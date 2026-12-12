import React, { useRef } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faSearch, faBars, faAddressBook } from '@fortawesome/free-solid-svg-icons';
import { Input, ProfileAvatar } from '@/shared/components';
import {
  getSenderId,
  resolveMessageSeen,
  getConversationId,
  truncateMessage,
  getMessagePreviewText,
  formatChatListTime,
} from '../../utils/chatHelpers';
import { getChatUnreadCount } from '../../utils/chatPageHelpers';
import { CheckIcon } from '../CheckIcon/CheckIcon';
import { ChatTabBadge } from '../ChatTabBadge';
import styles from '../../pages/Chats/Chat.module.css';

export interface ChatListSidebarProps {
  user: any;
  contacts: any[];
  tabbedChats: any[];
  tabUnreadCounts: Record<string, number>;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  activeTab: string;
  onTabChange: (tab: string) => void;
  selectedChat: any;
  unreadCounts: Record<string, number>;
  senderInfoCache: Record<string, any>;
  onOpenMobileMenu: () => void;
  onSelectChat: (chat: any) => void;
  onOpenConversationContextMenu: (x: number, y: number, chat: any) => void;
  onNewConversation: () => void;
}

export function ChatListSidebar({
  user,
  contacts,
  tabbedChats,
  tabUnreadCounts,
  searchQuery,
  onSearchChange,
  activeTab,
  onTabChange,
  selectedChat,
  unreadCounts,
  senderInfoCache,
  onOpenMobileMenu,
  onSelectChat,
  onOpenConversationContextMenu,
  onNewConversation,
}: ChatListSidebarProps) {
  // Long-press state for touch devices. Only used by the chat list rows.
  const longPressTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);
  const longPressTouchStartRef = useRef<{ x: number; y: number } | null>(null);

  return (
  <aside className={styles.chatListSidebar}>
    <div className={styles.mobileChatHeader}>
      <button
        type="button"
        className={styles.mobileMenuButton}
        onClick={() => onOpenMobileMenu()}
        aria-label="Open menu"
      >
        <FontAwesomeIcon icon={faBars} />
      </button>
      <span className={styles.mobileChatHeaderTitle}>Odyssey</span>
    </div>
    <div className={styles.searchContainer}>
      <Input
        type="text"
        name="text"
        id="search"
        placeholder="Search conversations..."
        icon={faSearch}
        size="sm"
        fullWidth
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
      />
    </div>
    <div className={styles.chatTabs}>
      <button
        type="button"
        className={`${styles.chatTab} ${activeTab === 'all' ? styles.chatTabActive : ''}`}
        onClick={() => onTabChange('all')}
      >
        All
        <ChatTabBadge count={tabUnreadCounts.all} />
      </button>
      <button
        type="button"
        className={`${styles.chatTab} ${activeTab === 'personal' ? styles.chatTabActive : ''}`}
        onClick={() => onTabChange('personal')}
      >
        Personal
        <ChatTabBadge count={tabUnreadCounts.personal} />
      </button>
      <button
        type="button"
        className={`${styles.chatTab} ${activeTab === 'groups' ? styles.chatTabActive : ''}`}
        onClick={() => onTabChange('groups')}
      >
        Groups
        <ChatTabBadge count={tabUnreadCounts.groups} />
      </button>
    </div>
  
    <div className={styles.chatList}>
      {contacts.length === 0 ? (
        <div className={styles.emptyState}>
          <p>Start a conversation...</p>
        </div>
      ) : (
        tabbedChats.map((chat, index) => {
          const isPrivateChat = chat.type === "pv";
          const curUserId = (user?._id || user?.id)?.toString();
          const lastSenderId = getSenderId(chat.last_message);
          const hasLastMessage = Boolean(
            chat.last_message?.content ||
            chat.last_message?.text ||
            chat.last_message?.created_at ||
            chat.last_message?.when ||
            chat.last_message?.message_id ||
            chat.last_message?._id
          );
          const isMyMessage = hasLastMessage && Boolean(
            (lastSenderId && curUserId && lastSenderId === curUserId) ||
            (chat.last_message?.sender === user?.username) ||
            (lastSenderId && curUserId && lastSenderId.toLowerCase() === curUserId.toLowerCase())
          );
          const lastMessageSeen = isMyMessage
            ? resolveMessageSeen(chat.last_message, chat, curUserId)
            : false;
          const messageTimestamp =
            chat.last_message?.created_at ||
            chat.last_message?.when ||
            chat.last_message?.time ||
            chat.last_message?.timestamp ||
            chat.updated_at ||
            chat.created_at;
          const selectedId = getConversationId(selectedChat);
          const chatId = getConversationId(chat);
          const chatIdStr = chatId?.toString();
          const chatKey = chat.client_id || chatIdStr || chat._id || chat.id || index;
          const unreadCount = getChatUnreadCount(chat, unreadCounts);
          const avatarSrc = isPrivateChat 
            ? chat.contact_info?.profile_pic 
            : chat.group_avatar;
          const displayName = isPrivateChat 
            ? chat.contact_info?.username 
            : chat.group_name;
          const contactStatus = isPrivateChat ? chat.contact_info?.status : null;
          const statusClass = contactStatus === 'online'
            ? styles.statusDotOnline
            : styles.statusDotOffline;
  
          return (
            <div
              key={chatKey}
              className={`${styles.chatItem} ${selectedId && chatIdStr && selectedId.toString() === chatIdStr ? styles.active : ''}`}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectChat(chat);
                }
              }}
              onClick={() => {
                if (longPressTriggeredRef.current) {
                  longPressTriggeredRef.current = false;
                  return;
                }
                onSelectChat(chat);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                onOpenConversationContextMenu(event.clientX, event.clientY, chat);
              }}
              onTouchStart={(event) => {
                if (longPressTimeoutRef.current) {
                  clearTimeout(longPressTimeoutRef.current);
                }
                const touch = event.touches?.[0];
                if (!touch) return;
                const startX = touch.clientX;
                const startY = touch.clientY;
                longPressTouchStartRef.current = { x: startX, y: startY };
                longPressTimeoutRef.current = setTimeout(() => {
                  longPressTriggeredRef.current = true;
                  onOpenConversationContextMenu(startX, startY, chat);
                }, 450);
              }}
              onTouchMove={(event) => {
                const touch = event.touches?.[0];
                if (!touch || !longPressTimeoutRef.current || !longPressTouchStartRef.current) return;
                const deltaX = Math.abs(touch.clientX - longPressTouchStartRef.current.x);
                const deltaY = Math.abs(touch.clientY - longPressTouchStartRef.current.y);
                if (deltaX > 10 || deltaY > 10) {
                  clearTimeout(longPressTimeoutRef.current);
                  longPressTimeoutRef.current = null;
                }
              }}
              onTouchEnd={() => {
                if (longPressTimeoutRef.current) {
                  clearTimeout(longPressTimeoutRef.current);
                  longPressTimeoutRef.current = null;
                }
              }}
              onTouchCancel={() => {
                if (longPressTimeoutRef.current) {
                  clearTimeout(longPressTimeoutRef.current);
                  longPressTimeoutRef.current = null;
                }
              }}
            >
              <div className={`${styles.statusAvatar} ${styles.statusAvatarSmall}`}>
                <ProfileAvatar size="md" src={avatarSrc} />
                {isPrivateChat && (
                  <span className={`${styles.statusDot} ${statusClass}`} />
                )}
              </div>
              <div className={styles.chatInfo}>
                <div className={styles.chatInfoHeader}>
                  <h3>{displayName}</h3>
                  <p className={styles.lastMessage}>
                    {isMyMessage && (
                      <span className={styles.youText}>You: </span>
                    )}
                    {!isMyMessage && !isPrivateChat && (
                      <b>{chat.last_message?.sender_username || chat.last_message?.sender_name || (lastSenderId && senderInfoCache[lastSenderId]?.username) || 'Member'}: </b>
                    )}
                    {truncateMessage(getMessagePreviewText(chat.last_message))}
                  </p>
                </div>
                <div className={styles.chatInfoFooter}>
                  <span className={styles.chatTimestampRow}>
                    {hasLastMessage && isMyMessage && (
                      <span className={styles.chatStatusIcon} aria-hidden="true">
                        <CheckIcon
                          seen={Boolean(lastMessageSeen)}
                          className={lastMessageSeen ? styles.chatStatusSeen : styles.chatStatusSent}
                        />
                      </span>
                    )}
                    {hasLastMessage && messageTimestamp && (
                      <span className={styles.timestamp}>
                        {formatChatListTime(messageTimestamp)}
                      </span>
                    )}
                  </span>
                  {unreadCount > 0 && (
                    <span className={styles.notificationBadge}>
                      <p>{unreadCount}</p>
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
    <button
      onClick={onNewConversation}
      className={styles.newConversationButton}
      aria-label="New Conversation"
    >
      <FontAwesomeIcon icon={faAddressBook} />
    </button>
  </aside>
  );
}
