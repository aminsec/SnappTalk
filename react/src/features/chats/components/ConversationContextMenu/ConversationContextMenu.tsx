import { createPortal } from 'react-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faTrash } from '@fortawesome/free-solid-svg-icons';
import { getClampedMenuPos } from '../../utils/chatPageHelpers';
import styles from '../../pages/Chats/Chat.module.css';

export interface ConversationContextMenuState {
  x: number;
  y: number;
  conversation: any;
}

export interface ConversationContextMenuProps {
  menu: ConversationContextMenuState;
  onClose: () => void;
  onDelete: (conversation: any) => void;
}

export function ConversationContextMenu({ menu, onClose, onDelete }: ConversationContextMenuProps) {
  return createPortal(
    <div
      className={styles.conversationContextMenu}
      data-conversation-context-menu
      style={getClampedMenuPos(menu.x, menu.y, 200, 70)}
    >
      <button
        type="button"
        className={styles.optionsMenuItem}
        onClick={() => {
          onClose();
          onDelete(menu.conversation);
        }}
      >
        <FontAwesomeIcon icon={faTrash} />
        <span>Delete conversation</span>
      </button>
    </div>,
    document.body
  );
}
