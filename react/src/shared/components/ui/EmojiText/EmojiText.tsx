import React, { useMemo, useState } from 'react';

// Same asset set emoji-picker-react uses for its default (Apple) emoji style.
// Keep this in sync with EmojiStyle.APPLE in LazyEmojiPicker.
const APPLE_EMOJI_BASE_URL =
  'https://cdn.jsdelivr.net/npm/emoji-datasource-apple/img/apple/64/';

const graphemeSegmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

const KEYCAP_RE = /^[0-9#*]\uFE0F?\u20E3$/u;
const FLAG_RE = /^\p{Regional_Indicator}{2}$/u;
const PICTOGRAPHIC_START_RE =
  /^(?:\p{Emoji_Presentation}|\p{Extended_Pictographic})/u;
const EMOJI_CANDIDATE_RE =
  /(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Regional_Indicator}|[0-9#*]\uFE0F?\u20E3)/u;

const isEmojiGrapheme = (segment: string): boolean => {
  if (FLAG_RE.test(segment) || KEYCAP_RE.test(segment)) return true;
  if (!PICTOGRAPHIC_START_RE.test(segment)) return false;
  return (
    /\p{Emoji_Presentation}/u.test(segment) ||
    /\p{Emoji_Modifier}/u.test(segment) ||
    segment.includes('\uFE0F') ||
    segment.includes('\u200D') ||
    /[\u{E0020}-\u{E007F}]/u.test(segment)
  );
};

const getEmojiUnified = (emoji: string): string =>
  Array.from(emoji)
    .map((char) => (char.codePointAt(0) as number).toString(16).padStart(4, '0'))
    .join('-');

export const containsEmoji = (text: string): boolean => {
  if (!text || !graphemeSegmenter || !EMOJI_CANDIDATE_RE.test(text)) {
    return false;
  }

  for (const { segment } of graphemeSegmenter.segment(text)) {
    if (isEmojiGrapheme(segment)) return true;
  }
  return false;
};

const InlineEmoji: React.FC<{
  emoji: string;
  loading?: 'lazy' | 'eager';
}> = ({ emoji, loading = 'lazy' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return React.createElement('span', null, emoji);
  }

  return React.createElement('img', {
    src: `${APPLE_EMOJI_BASE_URL}${getEmojiUnified(emoji)}.png`,
    alt: emoji,
    className: 'odyssey-emoji',
    draggable: false,
    loading,
    decoding: 'async',
    onError: () => setFailed(true),
  });
};

export interface EmojiTextProps {
  text: string;
  loading?: 'lazy' | 'eager';
}

export const EmojiText: React.FC<EmojiTextProps> = ({
  text,
  loading = 'lazy',
}) => {
  const nodes = useMemo(() => {
    if (!text) return null;
    if (!graphemeSegmenter || !containsEmoji(text)) return text;

    const result: React.ReactNode[] = [];
    let textBuffer = '';
    let key = 0;

    const flushText = () => {
      if (!textBuffer) return;
      result.push(
        React.createElement(
          React.Fragment,
          { key: `text-${key++}` },
          textBuffer
        )
      );
      textBuffer = '';
    };

    for (const { segment } of graphemeSegmenter.segment(text)) {
      if (isEmojiGrapheme(segment)) {
        flushText();
        result.push(
          React.createElement(InlineEmoji, {
            key: `emoji-${key++}-${segment}`,
            emoji: segment,
            loading,
          })
        );
      } else {
        textBuffer += segment;
      }
    }

    flushText();
    return result;
  }, [text, loading]);

  return React.createElement(React.Fragment, null, nodes);
};

export default EmojiText;
