import { useCallback } from 'react';

export function useChatMessageHelpers({
  animatedMessageCleanupTimeoutsRef,
  animatedMessageIdsRef,
  messageInputValueRef,
  setMessageInput,
}: any) {
  const updateMessageInput = useCallback((value: string) => {
    messageInputValueRef.current = value;
    setMessageInput(value);
  }, []);

  const markMessageAsEntering = useCallback((messageId) => {
    const id = messageId?.toString();
    if (!id) return;
    animatedMessageIdsRef.current.add(id);
    const existingTimeout = animatedMessageCleanupTimeoutsRef.current.get(id);
    if (existingTimeout) clearTimeout(existingTimeout);
    const timeout = window.setTimeout(() => {
      animatedMessageIdsRef.current.delete(id);
      animatedMessageCleanupTimeoutsRef.current.delete(id);
    }, 300);
    animatedMessageCleanupTimeoutsRef.current.set(id, timeout);
  }, []);

  return { markMessageAsEntering, updateMessageInput };
}
