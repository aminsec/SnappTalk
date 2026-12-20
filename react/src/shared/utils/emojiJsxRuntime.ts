import React from 'react';
import { EmojiText, containsEmoji } from '../components/ui/EmojiText/EmojiText';
import { EmojiTextarea } from '../components/ui/EmojiTextarea/EmojiTextarea';

// Elements whose children cannot safely contain <img> elements or whose text
// is not rendered as normal HTML phrasing content.
const SKIPPED_TAGS = new Set([
  'script',
  'style',
  'title',
  'option',
  'optgroup',
  'select',
  'noscript',
  'template',
  'iframe',
  'svg',
  'math',
]);

const transformChildren = (children: unknown, path: string): unknown => {
  if (typeof children === 'string') {
    if (!containsEmoji(children)) return children;
    return React.createElement(
      EmojiText,
      path ? { key: `odyssey-emoji-${path}`, text: children } : { text: children }
    );
  }

  if (Array.isArray(children)) {
    let changed = false;
    const nextChildren = children.map((child, index) => {
      const childPath = path ? `${path}-${index}` : `${index}`;
      const nextChild = transformChildren(child, childPath);
      if (nextChild !== child) changed = true;
      return nextChild;
    });
    return changed ? nextChildren : children;
  }

  return children;
};

const validateStaticChildren = (children: unknown) => {
  if (!Array.isArray(children)) return;
  for (const child of children) {
    if (
      child &&
      typeof child === 'object' &&
      '_store' in child &&
      (child as { _store?: { validated?: number } })._store
    ) {
      (child as { _store: { validated?: number } })._store.validated = 1;
    }
  }
};

const createRawElement = (
  type: any,
  config: any,
  maybeKey: unknown,
  isStaticChildren = false
): React.ReactElement => {
  if (isStaticChildren) {
    validateStaticChildren(config?.children);
  }

  const key =
    maybeKey !== undefined
      ? maybeKey
      : config && 'key' in config
        ? config.key
        : undefined;

  if (key !== undefined) {
    return React.createElement(type, { ...(config || {}), key });
  }

  return React.createElement(type, config);
};

const renderElement = (
  type: any,
  config: any,
  maybeKey: unknown,
  isStaticChildren: boolean
) => {
  if (type === 'textarea') {
    return createRawElement(
      EmojiTextarea,
      config,
      maybeKey,
      isStaticChildren
    );
  }

  if (
    typeof type === 'string' &&
    config &&
    !SKIPPED_TAGS.has(type) &&
    'children' in config
  ) {
    const transformedChildren = transformChildren(config.children, '');
    if (transformedChildren !== config.children) {
      return createRawElement(
        type,
        { ...config, children: transformedChildren },
        maybeKey,
        isStaticChildren
      );
    }
  }

  return createRawElement(type, config, maybeKey, isStaticChildren);
};

export const jsx = (type: any, config: any, maybeKey?: unknown) =>
  renderElement(type, config, maybeKey, false);

export const jsxs = (type: any, config: any, maybeKey?: unknown) =>
  renderElement(type, config, maybeKey, true);

export const jsxDEV = (
  type: any,
  config: any,
  maybeKey?: unknown,
  isStaticChildren?: boolean
) => renderElement(type, config, maybeKey, Boolean(isStaticChildren));

export const Fragment = React.Fragment;
