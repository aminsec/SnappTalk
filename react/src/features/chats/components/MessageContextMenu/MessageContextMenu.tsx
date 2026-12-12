import { createPortal } from 'react-dom';
import type { RefObject } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faCopy,
  faReply,
  faDownload,
  faPen,
  faTrash,
  faCircleExclamation,
} from '@fortawesome/free-solid-svg-icons';
import { getMessageMediaUrl } from '../../utils/chatHelpers';
import { getClampedMenuPos } from '../../utils/chatPageHelpers';
import styles from '../../pages/Chats/Chat.module.css';

export interface MessageContextMenuState {
  x: number;
  y: number;
  message: any;
  isMyMessage: boolean;
}

export interface MessageContextMenuProps {
  menu: MessageContextMenuState;
  menuRef: RefObject<HTMLDivElement | null>;
  onCopy: (message: any) => void;
  onReply: (message: any) => void;
  onDownload: (message: any) => void;
  onEdit: (message: any) => void;
  onDelete: (message: any) => void;
  onResend: (message: any) => void;
}

export function MessageContextMenu({
  menu,
  menuRef,
  onCopy,
  onReply,
  onDownload,
  onEdit,
  onDelete,
  onResend,
}: MessageContextMenuProps) {
  return createPortal(
    <div
      className={styles.messageContextMenu}
      data-message-context-menu
      style={getClampedMenuPos(menu.x, menu.y, 180, 220)}
      ref={menuRef}
    >
      {Boolean(menu.message?.content || menu.message?.text) && (
        <button
          type="button"
          className={styles.optionsMenuItem}
          onClick={() => onCopy(menu.message)}
        >
          <FontAwesomeIcon icon={faCopy} />
          <span>Copy</span>
        </button>
      )}
      <button
        type="button"
        className={styles.optionsMenuItem}
        onClick={() => onReply(menu.message)}
      >
        <FontAwesomeIcon icon={faReply} />
        <span>Reply</span>
      </button>
      {(() => {
        const m = menu.message;
        const hasMedia = Boolean(getMessageMediaUrl(m) || m?.attachment_key);
        if (!hasMedia) return null;
        return (
          <button
            type="button"
            className={styles.optionsMenuItem}
            onClick={() => onDownload(m)}
          >
            <FontAwesomeIcon icon={faDownload} />
            <span>Download</span>
          </button>
        );
      })()}
      {menu.isMyMessage && (
        <button
          type="button"
          className={styles.optionsMenuItem}
          onClick={() => onEdit(menu.message)}
        >
          <FontAwesomeIcon icon={faPen} />
          <span>Edit</span>
        </button>
      )}
      {menu.isMyMessage && (
        <button
          type="button"
          className={styles.optionsMenuItem}
          onClick={() => onDelete(menu.message)}
        >
          <FontAwesomeIcon icon={faTrash} />
          <span>Delete</span>
        </button>
      )}
      {menu.isMyMessage && menu.message?.status === 'error' && (
        <button
          type="button"
          className={styles.optionsMenuItem}
          onClick={() => onResend(menu.message)}
        >
          <FontAwesomeIcon icon={faCircleExclamation} />
          <span>Resend</span>
        </button>
      )}
    </div>,
    document.body
  );
}
