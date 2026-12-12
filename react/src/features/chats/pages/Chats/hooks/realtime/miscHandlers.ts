export function createMiscHandlers({ pendingPvRef, promotePendingConversation, refreshContacts, statusOfflineTimersRef, updateContactStatus }: any) {
    const handleGenericMessage = (payload) => {
      const messageText = payload?.message;
      const newConversationId = payload?.conversationId || payload?.conversation_id;
      const pending = pendingPvRef.current;
      if (messageText !== 'Conversation created' || !newConversationId || !pending?.tempId) {
        return;
      }

      const tempId = pending.tempId;
      promotePendingConversation(tempId, newConversationId);
      if (pending.mediaCreation) {
        pending.mediaCreation.creatorMessageHandled = true;
        pending.mediaCreation.resolveConversation(newConversationId.toString());
      }
      pendingPvRef.current = null;
    };

    const handleNewPvConversation = (payload) => {
      const conversationId = payload?.conversation_id || payload?.conversationId;
      if (!conversationId) {
        return;
      }
      refreshContacts();
    };

    const handleStatusOnline = (payload) => {
      const userId = payload?.user_id;
      if (!userId) return;
      const timer = statusOfflineTimersRef.current[userId];
      if (timer) {
        clearTimeout(timer);
        delete statusOfflineTimersRef.current[userId];
      }
      updateContactStatus(userId, 'online');
    };

    const handleStatusOffline = (payload) => {
      const userId = payload?.user_id;
      if (!userId) return;
      const existing = statusOfflineTimersRef.current[userId];
      if (existing) {
        clearTimeout(existing);
      }
      statusOfflineTimersRef.current[userId] = setTimeout(() => {
        updateContactStatus(userId, 'offline');
        delete statusOfflineTimersRef.current[userId];
      }, 5000);
    };
  return { handleGenericMessage, handleNewPvConversation, handleStatusOffline, handleStatusOnline };
}
