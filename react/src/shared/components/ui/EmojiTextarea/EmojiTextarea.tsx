import React, {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { EmojiText } from '../EmojiText/EmojiText';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

// Computed styles copied from the native <textarea> onto the emoji mirror so
// both layers wrap and align identically. Borders/padding are included so the
// text content box matches, while the mirror itself stays transparent.
const MIRROR_STYLE_PROPERTIES = [
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-variant',
  'font-stretch',
  'font-kerning',
  'font-feature-settings',
  'font-variation-settings',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-transform',
  'text-indent',
  'text-align',
  'text-rendering',
  'text-shadow',
  'direction',
  'unicode-bidi',
  'white-space',
  'overflow-wrap',
  'word-break',
  'tab-size',
  'color',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'box-sizing',
] as const;

export type EmojiTextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

export const EmojiTextarea = forwardRef<HTMLTextAreaElement, EmojiTextareaProps>(
  function EmojiTextarea(props, forwardedRef) {
    const {
      value,
      defaultValue,
      onChange,
      onScroll,
      className,
      style,
      children,
      ...rest
    } = props;

    const isControlled = value !== undefined && value !== null;
    const controlledText = isControlled ? String(value) : '';
    const initialDefaultValue =
      defaultValue !== undefined
        ? defaultValue
        : typeof children === 'string' || typeof children === 'number'
          ? children
          : undefined;
    const initialText =
      defaultValue !== undefined && defaultValue !== null
        ? String(defaultValue)
        : typeof children === 'string' || typeof children === 'number'
          ? String(children)
          : '';

    const [uncontrolledValue, setUncontrolledValue] = useState(() =>
      isControlled ? '' : initialText
    );
    const displayValue = isControlled ? controlledText : uncontrolledValue;

    const innerRef = useRef<HTMLTextAreaElement | null>(null);
    const mirrorRef = useRef<HTMLDivElement | null>(null);

    const setTextareaRef = useCallback(
      (node: HTMLTextAreaElement | null) => {
        innerRef.current = node;

        if (typeof forwardedRef === 'function') {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef]
    );

    const syncMirror = useCallback(() => {
      const textarea = innerRef.current;
      const mirror = mirrorRef.current;
      if (!textarea || !mirror) return;

      const computed = window.getComputedStyle(textarea);
      const mirrorStyle = mirror.style;

      for (const property of MIRROR_STYLE_PROPERTIES) {
        const propertyValue = computed.getPropertyValue(property);
        if (propertyValue) {
          mirrorStyle.setProperty(property, propertyValue);
        }
      }

      mirror.scrollTop = textarea.scrollTop;
      mirror.scrollLeft = textarea.scrollLeft;
    }, []);

    useIsomorphicLayoutEffect(() => {
      syncMirror();
    });

    useEffect(() => {
      if (typeof window === 'undefined') return;
      const textarea = innerRef.current;
      if (!textarea) return;

      const handleSync = () => syncMirror();
      window.addEventListener('resize', handleSync);
      textarea.addEventListener('focus', handleSync);
      textarea.addEventListener('blur', handleSync);

      let resizeObserver: ResizeObserver | null = null;
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(handleSync);
        resizeObserver.observe(textarea);
      }

      let mutationObserver: MutationObserver | null = null;
      if (typeof MutationObserver !== 'undefined') {
        mutationObserver = new MutationObserver(handleSync);
        mutationObserver.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ['class', 'style', 'data-theme', 'dir'],
        });
      }

      let cancelled = false;
      if (document.fonts?.ready) {
        document.fonts.ready
          .then(() => {
            if (!cancelled) syncMirror();
          })
          .catch(() => {
            // Ignore font loading errors; computed styles are still applied.
          });
      }

      return () => {
        cancelled = true;
        window.removeEventListener('resize', handleSync);
        textarea.removeEventListener('focus', handleSync);
        textarea.removeEventListener('blur', handleSync);
        resizeObserver?.disconnect();
        mutationObserver?.disconnect();
      };
    }, [syncMirror]);

    const handleChange = useCallback(
      (event: React.ChangeEvent<HTMLTextAreaElement>) => {
        if (!isControlled) {
          setUncontrolledValue(event.currentTarget.value);
        }
        onChange?.(event);
      },
      [isControlled, onChange]
    );

    const handleScroll = useCallback(
      (event: React.UIEvent<HTMLTextAreaElement>) => {
        const textarea = event.currentTarget;
        const mirror = mirrorRef.current;
        if (mirror) {
          mirror.scrollTop = textarea.scrollTop;
          mirror.scrollLeft = textarea.scrollLeft;
        }
        onScroll?.(event);
      },
      [onScroll]
    );

    const combinedClassName = className
      ? `odyssey-textarea-input ${className}`
      : 'odyssey-textarea-input';

    const textareaProps: Record<string, unknown> = {
      ...rest,
      ref: setTextareaRef,
      className: combinedClassName,
      style,
      onChange: handleChange,
      onScroll: handleScroll,
    };

    if (isControlled) {
      textareaProps.value = value;
    } else if (initialDefaultValue !== undefined) {
      textareaProps.defaultValue = initialDefaultValue;
    }

    return React.createElement(
      'div',
      { className: 'odyssey-textarea-shell' },
      React.createElement(
        'div',
        {
          ref: mirrorRef,
          className: 'odyssey-textarea-mirror',
          'aria-hidden': true,
        },
        React.createElement(EmojiText, {
          text: displayValue,
          loading: 'eager',
        })
      ),
      React.createElement('textarea', textareaProps)
    );
  }
);

EmojiTextarea.displayName = 'EmojiTextarea';

export default EmojiTextarea;
