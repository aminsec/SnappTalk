import styles from '../../pages/Chats/Chat.module.css';

export const TAB_BADGE_MAX = 99;

export function ChatTabBadge({ count }) {
  if (!count) return null;
  return (
    <span className={styles.chatTabBadge}>
      {count > TAB_BADGE_MAX ? `${TAB_BADGE_MAX}+` : count}
    </span>
  );
}
