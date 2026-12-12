import styles from '../../pages/Chats/Chat.module.css';

export function EmptyChatState({ randomIcon }: any) {
  return (
  <div className={styles.noChatSelected}>
    <div className={styles.emptyChatMessage}>
      <p className={styles.emptyChatTitle}>
        {randomIcon && <img src={randomIcon} alt="Welcome" className={styles.welcomeIcon} />}
        Welcome back
      </p>
      <p className={styles.emptyChatSubtitle}>Pick a conversation to start talking</p>
    </div>
  </div>
  );
}
