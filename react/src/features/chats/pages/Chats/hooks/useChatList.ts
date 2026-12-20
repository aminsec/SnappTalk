import { useMemo } from 'react';
import { isPersonalTabChat, isGroupTabChat, getChatUnreadCount } from '../../../utils/chatPageHelpers';

export function useChatList({ activeTab, contacts, searchQuery, unreadCounts }: any) {
  // Filter chats based on search query
  const filteredChats = useMemo(() => {
    if (!searchQuery.trim()) return contacts;
  
    const query = searchQuery.toLowerCase();
    return contacts.filter((chat) => {
      if (chat.type === "pv") {
        return chat.contact_info?.username?.toLowerCase().includes(query);
      }
      return chat.group_name?.toLowerCase().includes(query);
    });
  }, [searchQuery, contacts]);

  const sortedChats = useMemo(() => {
    const getTime = (chat) => {
      const when = chat?.last_message?.created_at
        || chat?.last_message?.when
        || chat?.last_message?.time
        || chat?.last_message?.timestamp
        || chat?.updated_at
        || chat?.created_at;
      const timestamp = when ? new Date(when).getTime() : 0;
      return Number.isFinite(timestamp) ? timestamp : 0;
    };
    // Conversations with unread messages first, then the rest. Each group is newest first.
    return [...filteredChats].sort((a, b) => {
      const aHasUnread = getChatUnreadCount(a, unreadCounts) > 0;
      const bHasUnread = getChatUnreadCount(b, unreadCounts) > 0;
      if (aHasUnread !== bHasUnread) return aHasUnread ? -1 : 1;
      return getTime(b) - getTime(a);
    });
  }, [filteredChats, unreadCounts]);

  const tabbedChats = useMemo(() => {
    if (activeTab === 'personal') {
      return sortedChats.filter(isPersonalTabChat);
    }
    if (activeTab === 'groups') {
      return sortedChats.filter(isGroupTabChat);
    }
    return sortedChats;
  }, [activeTab, sortedChats]);

  // Unread conversation totals for each tab. A conversation contributes 1
  // whether it has one unread message or many. Built from the full list, not
  // the search-filtered one, so typing in search does not change the tab numbers.
  const tabUnreadCounts = useMemo(() => {
    const totals = { all: 0, personal: 0, groups: 0 };
    contacts.forEach((chat) => {
      const unread = getChatUnreadCount(chat, unreadCounts);
      if (unread <= 0) return;
      totals.all += 1;
      if (isPersonalTabChat(chat)) totals.personal += 1;
      if (isGroupTabChat(chat)) totals.groups += 1;
    });
    return totals;
  }, [contacts, unreadCounts]);

  return { tabUnreadCounts, tabbedChats };
}
