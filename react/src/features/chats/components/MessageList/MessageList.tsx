import { getMediaStateKey, getReplyMessageId, getSenderId, buildReplyPreview, formatDateSeparator } from '../../utils/chatHelpers';
import { MessageBubble } from '../MessageBubble';
import styles from '../../pages/Chats/Chat.module.css';

export function MessageList({
  animatedMessageIdsRef,
  handleBubbleContextMenu,
  handleCancelMediaUpload,
  handleDownloadMessage,
  handleMemberClick,
  handleReplyToMessage,
  handleResendMessage,
  handleScroll,
  isLoadingMessages,
  isLoadingOlderMessages,
  loadMediaMessage,
  loadMoreSentinelRef,
  manualMediaLoading,
  mediaDimensions,
  mediaDownloadProgress,
  mediaPreviewUrls,
  mediaUploadProgress,
  messageRefs,
  messages,
  messagesById,
  messagesContainerRef,
  messagesEndRef,
  openMessageContextMenu,
  rememberMediaDimensions,
  resolvedMediaUrls,
  scrollToMessage,
  selectedChat,
  senderInfoCache,
  setMediaViewer,
  user,
  visibleMessages,
}: any) {
  return (
    <div 
      className={styles.messagesContainer}
      ref={messagesContainerRef}
      onScroll={handleScroll}
    >
      {isLoadingMessages && visibleMessages.length === 0 && (
        <div className={styles.loadingMessages}>
          <div className={styles.loadingCenter}>
            <div className={styles.loadingPulse}>
              <span />
              <span />
              <span />
            </div>
          </div>
        </div>
      )}
      <div ref={loadMoreSentinelRef} className={styles.loadMoreSentinel} aria-hidden="true" />
      {!isLoadingMessages && visibleMessages.length === 0 && !selectedChat?.last_message && (
        <div className={styles.emptyMessages}>
          <p>No messages yet. Start the conversation!</p>
        </div>
      )}
      {isLoadingOlderMessages && (
        <div className={styles.loadingMore} role="status">
          <span className={styles.lazyLoadSpinner} />
          <span>Loading older messages</span>
        </div>
      )}
      <div className={styles.messagesWrapper}>
      {visibleMessages.map((message, index) => {
        const currentMsgDate = message.created_at || message.when;
        const prevMsgDate = index > 0 ? (visibleMessages[index - 1].created_at || visibleMessages[index - 1].when) : null;
        const currentDateObj = new Date(currentMsgDate).toDateString();
        const prevDateObj = prevMsgDate ? new Date(prevMsgDate).toDateString() : null;
        const showDateSeparator = !prevDateObj || currentDateObj !== prevDateObj;

        const messageSenderId = getSenderId(message)?.toString();
        const messageId = message._id || message.id || `msg-${index}`;
        const mediaStateKey = getMediaStateKey(message);
        const replyReference = message.reply_to
          || message.replyTo
          || message.reply_to_message
          || message.replied_to;
        const replyTargetId = getReplyMessageId(replyReference)?.toString();
        const replyTarget = replyTargetId
          ? messagesById.get(replyTargetId)
          : null;
        const replyPreview = buildReplyPreview(replyTarget || replyReference);
        const messageRenderKey = message?.client_id || messageId;
        const messageAnimKey = (message?.client_id || messageId)?.toString();
        const isEntering = Boolean(
          (messageAnimKey && animatedMessageIdsRef.current.has(messageAnimKey))
        );

        return (
          <MessageBubble
            key={messageRenderKey}
            message={message}
            index={index}
            user={user}
            selectedChat={selectedChat}
            showDateSeparator={showDateSeparator}
            dateSeparatorText={formatDateSeparator(currentMsgDate)}
            isEntering={isEntering}
            replyPreview={replyPreview}
            senderInfo={messageSenderId ? senderInfoCache[messageSenderId] : null}
            resolvedMediaUrl={resolvedMediaUrls[mediaStateKey]}
            mediaPreviewUrl={mediaPreviewUrls[mediaStateKey]}
            isManualMediaLoading={Boolean(manualMediaLoading[mediaStateKey])}
            downloadProgress={mediaDownloadProgress[mediaStateKey]}
            uploadProgress={mediaUploadProgress[messageId]}
            mediaDimensions={mediaDimensions[mediaStateKey]}
            onSetRef={(el) => {
              const id = messageId?.toString();
              if (!id) return;
              if (el) {
                messageRefs.current.set(id, el);
              } else {
                messageRefs.current.delete(id);
              }
            }}
            onContextMenu={handleBubbleContextMenu}
            onLongPress={(message, isMine, x, y) => openMessageContextMenu(x, y, message, isMine)}
            onDoubleClick={handleReplyToMessage}
            onMemberClick={handleMemberClick}
            onScrollToMessage={scrollToMessage}
            onResendMessage={handleResendMessage}
            onCancelMediaUpload={handleCancelMediaUpload}
            onLoadMediaMessage={loadMediaMessage}
            onDownloadMessage={handleDownloadMessage}
            onOpenMediaViewer={setMediaViewer}
            onRememberMediaDimensions={(dims) => {
              if (mediaStateKey) rememberMediaDimensions(mediaStateKey, dims);
            }}
          />
        );
      })}
        <div ref={messagesEndRef} />
      </div>
    </div>
  );
}
