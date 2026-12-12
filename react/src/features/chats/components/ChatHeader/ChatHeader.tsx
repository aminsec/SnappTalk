import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faEllipsisVertical, faTrash, faArrowLeft } from '@fortawesome/free-solid-svg-icons';
import type { RefObject } from 'react';
import { ProfileAvatar } from '@/shared/components';
import styles from '../../pages/Chats/Chat.module.css';

export interface ChatHeaderProps {
  chat: any;
  isMenuOpen: boolean;
  menuRef: RefObject<HTMLDivElement | null>;
  onBack: () => void;
  onOpenMember: (memberId: string) => void;
  onToggleMenu: () => void;
  onDeleteConversation: (chat: any) => void;
}

export function ChatHeader({
  chat: selectedChat,
  isMenuOpen,
  menuRef,
  onBack,
  onOpenMember,
  onToggleMenu,
  onDeleteConversation,
}: ChatHeaderProps) {
  return (
    <div className={styles.chatHeader}>
      {/* Mobile back button */}
      <button
        type="button"
        className={styles.mobileBackButton}
        onClick={onBack}
        aria-label="Back to chats"
      >
        <FontAwesomeIcon icon={faArrowLeft} />
      </button>
      <div className={styles.UserStatus}>
        <div className={`${styles.statusAvatar} ${styles.statusAvatarLarge}`}>
          {selectedChat.type === "pv" ? (
            <button
              type="button"
              className={styles.profileAvatarButton}
              onClick={() => {
                const contactId = selectedChat.contact_info?._id || selectedChat.contact_info?.id;
                if (contactId) {
                  onOpenMember(contactId);
                }
              }}
            >
              <ProfileAvatar
                size="md"
                alt={selectedChat.contact_info?.username}
                src={selectedChat.contact_info?.profile_pic}
              />
            </button>
          ) : (
            <ProfileAvatar
              size="md"
              alt={selectedChat.group_name}
              src={selectedChat.group_avatar}
            />
          )}
          {selectedChat.type === "pv" && (
            <span
              className={`${styles.statusDot} ${
                selectedChat.contact_info?.status === 'online'
                  ? styles.statusDotOnline
                  : styles.statusDotOffline
              }`}
            />
          )}
        </div>
        <div>
          <h2>
            {selectedChat.type === "pv" ? (
              <button
                type="button"
                className={styles.profileLink}
                onClick={() => {
                  const contactId = selectedChat.contact_info?._id || selectedChat.contact_info?.id;
                  if (contactId) {
                    onOpenMember(contactId);
                  }
                }}
              >
                {selectedChat.contact_info?.username}
              </button>
            ) : (
              selectedChat.group_name
            )}
          </h2>
          {selectedChat.type === "pv" ? (
            <p
              className={`${styles.onlineStatus} ${
                selectedChat.contact_info?.status === 'online'
                  ? styles.statusTextOnline
                  : styles.statusTextOffline
              }`}
            >
              {selectedChat.contact_info?.status === 'online' ? 'Online' : 'Offline'}
            </p>
          ) : (
            <p className={styles.onlineStatus}>Group</p>
          )}
        </div>
      </div>
      <div ref={menuRef} className={styles.chatMenuWrapper}>
        <button
          type="button"
          className={styles.optionsButton}
          onClick={onToggleMenu}
          aria-label="Conversation options"
        >
          <FontAwesomeIcon icon={faEllipsisVertical} />
        </button>
        {isMenuOpen && (
          <div className={`${styles.optionsMenu} ${styles.optionsMenuDown}`}>
            <button
              type="button"
              className={styles.optionsMenuItem}
              onClick={() => onDeleteConversation(selectedChat)}
            >
              <FontAwesomeIcon icon={faTrash} />
              <span>Delete conversation</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
