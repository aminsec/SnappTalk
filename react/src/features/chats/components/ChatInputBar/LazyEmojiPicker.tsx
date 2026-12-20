import React from 'react';
import EmojiPicker, { EmojiStyle, Theme } from 'emoji-picker-react';
import styles from '../../pages/Chats/Chat.module.css';

interface LazyEmojiPickerProps {
  isLightTheme: boolean;
  onEmojiClick: (emoji: string) => void;
}

const LazyEmojiPicker: React.FC<LazyEmojiPickerProps> = ({
  isLightTheme,
  onEmojiClick,
}) => (
  <EmojiPicker
    className={styles.emojiPicker}
    open
    theme={isLightTheme ? Theme.LIGHT : Theme.DARK}
    emojiStyle={EmojiStyle.APPLE}
    width="100%"
    height="100%"
    autoFocusSearch={false}
    lazyLoadEmojis={true}
    previewConfig={{ showPreview: false }}
    onEmojiClick={(emojiData) => {
      onEmojiClick(emojiData.emoji);
    }}
  />
);

export default LazyEmojiPicker;
