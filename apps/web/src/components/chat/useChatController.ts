import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addGroupMembers,
  connectStream,
  createGroup,
  editMessage,
  getMessage,
  leaveGroup,
  listConversations,
  listMessages,
  listPeople,
  listPins,
  listSharedFiles,
  markRead,
  openDirect,
  recallMessage,
  removeGroupMember,
  renameGroup,
  sendFile,
  sendText,
  toggleReaction,
  togglePin,
} from '../../api/chat';
import type { ChatMessage, ChatPerson, Conversation } from '../../api/chat';
import { useCall } from './useCall';
import { useAssistantChat } from './useAssistantChat';

export const ASSISTANT_ID = 'assistant';

const errorTexts: Record<string, string> = {
  'Tep qua lon (toi da 25MB)': 'Tệp quá lớn (tối đa 25MB).',
  'Dung luong luu tru cua to chuc da day': 'Dung lượng lưu trữ của tổ chức đã đầy. Hãy xóa bớt tệp hoặc nâng cấp gói.',
  'Chi gui duoc anh, video, PDF hoac tai lieu Word, Excel, PowerPoint':
    'Chỉ gửi được ảnh, video, PDF hoặc tài liệu Word, Excel, PowerPoint.',
  'Chi quan ly moi duoc tao nhom': 'Chỉ cấp quản lý mới tạo được nhóm.',
  'Chi sua duoc tin nhan cua minh': 'Bạn chỉ sửa được tin nhắn của chính mình.',
  'Tin nhan da bi thu hoi': 'Tin nhắn này đã bị thu hồi.',
  'Chi nguoi tao nhom moi doi duoc ten': 'Chỉ người tạo nhóm mới đổi được tên nhóm.',
  'Chi nguoi tao nhom moi xoa duoc thanh vien': 'Chỉ người tạo nhóm mới xóa được thành viên.',
  'Chi nguoi tao nhom moi them duoc thanh vien': 'Chỉ người tạo nhóm mới thêm được thành viên.',
  'Khong the xoa nguoi tao nhom': 'Không thể xóa người tạo nhóm.',
};

export function chatErrorText(err: unknown, fallback: string): string {
  const m = (err as { serverMessage?: string | null }).serverMessage ?? '';
  return errorTexts[m] ?? fallback;
}

export function useChatController(opts: { userId?: string; orgId: string | null; visible: boolean }) {
  const { userId, orgId, visible } = opts;
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [canGroup, setCanGroup] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null); // id cuộc trò chuyện hoặc ASSISTANT_ID
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [pins, setPins] = useState<ChatMessage[]>([]);
  const [people, setPeople] = useState<ChatPerson[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const activeRef = useRef<string | null>(null);
  const visibleRef = useRef(visible);
  const orgRef = useRef<string | null>(orgId);
  activeRef.current = activeId;
  visibleRef.current = visible;
  orgRef.current = orgId;

  const call = useCall(userId);
  const handleCallEvent = call.handleEvent;
  const assistant = useAssistantChat(userId);

  const reloadList = useCallback(async () => {
    try {
      const data = await listConversations();
      setConversations(data.conversations);
      setCanGroup(data.canCreateGroup);
      return data.conversations;
    } catch {
      return null; // Mạng chập chờn: lần tải sau sẽ cập nhật
    }
  }, []);

  const reloadPins = useCallback(async (id: string) => {
    try {
      setPins(await listPins(id));
    } catch {
      setPins([]);
    }
  }, []);

  // Đổi tổ chức: về trạng thái ban đầu
  useEffect(() => {
    setConversations([]);
    setActiveId(null);
    setActiveConv(null);
    setMessages([]);
    setPins([]);
    if (orgId) void reloadList();
  }, [orgId, reloadList]);

  // Cuộc trò chuyện đang mở: cập nhật theo danh sách mới; bị xóa khỏi nhóm thì đóng lại
  useEffect(() => {
    if (!activeConv) return;
    const fresh = conversations.find((c) => c.id === activeConv.id);
    if (fresh) {
      if (fresh !== activeConv) setActiveConv(fresh);
    } else if (conversations.length > 0 || activeConv.type === 'GROUP') {
      setActiveConv(null);
      setActiveId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations]);

  const replaceMessage = useCallback((m: ChatMessage) => {
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...m } : x)));
  }, []);

  const refreshMessage = useCallback(
    async (id: string) => {
      try {
        replaceMessage(await getMessage(id));
      } catch {
        // Tin nhắn không còn truy cập được
      }
    },
    [replaceMessage],
  );

  // Luồng thời gian thực
  useEffect(() => {
    if (!userId) return;
    return connectStream({
      onMessage: ({ orgId: evOrg, message }) => {
        if (evOrg !== orgRef.current) return;
        if (activeRef.current === message.conversationId && visibleRef.current) {
          setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
          void markRead(message.conversationId).catch(() => undefined);
        }
        void reloadList();
      },
      onMessageUpdate: ({ orgId: evOrg, conversationId, messageId }) => {
        if (evOrg !== orgRef.current) return;
        if (activeRef.current === conversationId) {
          void refreshMessage(messageId);
          void reloadPins(conversationId);
        }
        void reloadList();
      },
      onConversation: ({ orgId: evOrg }) => {
        if (evOrg === orgRef.current) void reloadList();
      },
      onCall: (e) => {
        if (e.orgId === orgRef.current) void handleCallEvent(e);
      },
    });
  }, [userId, reloadList, reloadPins, refreshMessage, handleCallEvent]);

  const openAssistant = useCallback(() => {
    setActiveId(ASSISTANT_ID);
    setActiveConv(null);
    setMessages([]);
    setPins([]);
    setError(null);
  }, []);

  const openConversation = useCallback(
    async (conv: Conversation) => {
      setActiveId(conv.id);
      setActiveConv(conv);
      setError(null);
      setMessages([]);
      setPins([]);
      try {
        const data = await listMessages(conv.id);
        if (activeRef.current !== conv.id) return;
        setMessages(data.messages);
        setHasMore(data.hasMore);
        await markRead(conv.id);
        void reloadList();
        void reloadPins(conv.id);
      } catch {
        setError('Không tải được tin nhắn.');
      }
    },
    [reloadList, reloadPins],
  );

  const closeThread = useCallback(() => {
    setActiveId(null);
    setActiveConv(null);
    setMessages([]);
    void reloadList();
  }, [reloadList]);

  const loadOlder = useCallback(async () => {
    if (!activeConv || messages.length === 0) return;
    try {
      const data = await listMessages(activeConv.id, undefined, messages[0].createdAt);
      setMessages((prev) => [...data.messages, ...prev]);
      setHasMore(data.hasMore);
    } catch {
      setError('Không tải được tin nhắn cũ.');
    }
  }, [activeConv, messages]);

  const loadPeople = useCallback(async () => {
    try {
      const data = await listPeople();
      setPeople(data.people);
      setCanGroup(data.canCreateGroup);
    } catch {
      setError('Không tải được danh bạ.');
    }
  }, []);

  const startDirect = useCallback(
    async (userId2: string) => {
      try {
        const conv = await openDirect(userId2);
        await reloadList();
        await openConversation(conv);
      } catch {
        setError('Không mở được cuộc trò chuyện.');
      }
    },
    [openConversation, reloadList],
  );

  const createGroupConv = useCallback(
    async (name: string, ids: string[]) => {
      try {
        const conv = await createGroup(name, ids);
        await reloadList();
        await openConversation(conv);
        return true;
      } catch (err) {
        setError(chatErrorText(err, 'Không tạo được nhóm.'));
        return false;
      }
    },
    [openConversation, reloadList],
  );

  const append = useCallback(
    (m: ChatMessage) => {
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      void reloadList();
    },
    [reloadList],
  );

  const send = useCallback(
    async (body: string, replyToId?: string) => {
      if (!activeConv || sending) return false;
      setSending(true);
      setError(null);
      try {
        append(await sendText(activeConv.id, body, replyToId));
        return true;
      } catch {
        setError('Không gửi được tin nhắn.');
        return false;
      } finally {
        setSending(false);
      }
    },
    [activeConv, append, sending],
  );

  const attach = useCallback(
    async (file: File | undefined) => {
      if (!file || !activeConv) return;
      setSending(true);
      setError(null);
      try {
        append(await sendFile(activeConv.id, file));
      } catch (err) {
        setError(chatErrorText(err, 'Không gửi được tệp.'));
      } finally {
        setSending(false);
      }
    },
    [activeConv, append],
  );

  const edit = useCallback(
    async (id: string, body: string) => {
      try {
        replaceMessage(await editMessage(id, body));
        void reloadList();
        return true;
      } catch (err) {
        setError(chatErrorText(err, 'Không sửa được tin nhắn.'));
        return false;
      }
    },
    [reloadList, replaceMessage],
  );

  const recall = useCallback(
    async (id: string) => {
      try {
        await recallMessage(id);
        await refreshMessage(id);
        if (activeConv) void reloadPins(activeConv.id);
        void reloadList();
      } catch (err) {
        setError(chatErrorText(err, 'Không thu hồi được tin nhắn.'));
      }
    },
    [activeConv, refreshMessage, reloadList, reloadPins],
  );

  const react = useCallback(
    async (id: string, emoji: string) => {
      try {
        await toggleReaction(id, emoji);
        await refreshMessage(id);
      } catch {
        setError('Không thả được cảm xúc.');
      }
    },
    [refreshMessage],
  );

  const pin = useCallback(
    async (id: string) => {
      try {
        await togglePin(id);
        await refreshMessage(id);
        if (activeConv) void reloadPins(activeConv.id);
      } catch {
        setError('Không ghim được tin nhắn.');
      }
    },
    [activeConv, refreshMessage, reloadPins],
  );

  const loadFiles = useCallback(async () => (activeConv ? listSharedFiles(activeConv.id).catch(() => []) : []), [activeConv]);

  // Quản lý nhóm
  const rename = useCallback(
    async (name: string) => {
      if (!activeConv) return;
      try {
        setActiveConv(await renameGroup(activeConv.id, name));
        void reloadList();
      } catch (err) {
        setError(chatErrorText(err, 'Không đổi được tên nhóm.'));
      }
    },
    [activeConv, reloadList],
  );

  const addMembers = useCallback(
    async (ids: string[]) => {
      if (!activeConv || ids.length === 0) return;
      try {
        setActiveConv(await addGroupMembers(activeConv.id, ids));
        void reloadList();
      } catch (err) {
        setError(chatErrorText(err, 'Không thêm được thành viên.'));
      }
    },
    [activeConv, reloadList],
  );

  const removeMember = useCallback(
    async (memberId: string) => {
      if (!activeConv) return;
      try {
        setActiveConv(await removeGroupMember(activeConv.id, memberId));
        void reloadList();
      } catch (err) {
        setError(chatErrorText(err, 'Không xóa được thành viên.'));
      }
    },
    [activeConv, reloadList],
  );

  const leave = useCallback(async () => {
    if (!activeConv) return;
    try {
      await leaveGroup(activeConv.id);
      setActiveId(null);
      setActiveConv(null);
      setMessages([]);
      await reloadList();
    } catch {
      setError('Không rời được nhóm.');
    }
  }, [activeConv, reloadList]);

  const unreadTotal = conversations.reduce((s, c) => s + c.unread, 0);

  return {
    conversations,
    canGroup,
    activeId,
    activeConv,
    isAssistant: activeId === ASSISTANT_ID,
    messages,
    hasMore,
    pins,
    people,
    error,
    setError,
    sending,
    unreadTotal,
    assistant,
    call,
    reloadList,
    openAssistant,
    openConversation,
    closeThread,
    loadOlder,
    loadPeople,
    startDirect,
    createGroupConv,
    send,
    attach,
    edit,
    recall,
    react,
    pin,
    loadFiles,
    rename,
    addMembers,
    removeMember,
    leave,
  };
}
