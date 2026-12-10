import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LIST_PERF } from '../utils/listPerf';
import {
  View,
  Text,
  FlatList,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ScreenHeader from '../components/ScreenHeader';
import PressableScale from '../components/PressableScale';
import { useTheme } from '../hooks/useTheme';
import { useSocialAuth } from '../hooks/useSocialAuth';
import { spacing, fontSize, borderRadius } from '../theme';
import { api, ChatConversation, ChatMessage, ChatUserRef } from '../services/api';
import { timeAgo } from '../utils/helpers';
import AmbientGlow from '../components/cinematic/AmbientGlow';
import NeonSurface from '../components/cinematic/NeonSurface';
import FadeInView from '../components/FadeInView';

type ChatKind = 'DM' | 'GROUP';

function conversationTitle(conversation: ChatConversation): string {
  if (conversation.kind === 'GROUP') return conversation.name || 'Group chat';
  return conversation.otherUser?.username || 'Chat';
}

function conversationEmoji(conversation: ChatConversation): string {
  return conversation.kind === 'GROUP' ? '👥' : '💬';
}

export default function LocalChatsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const { checking, signedIn } = useSocialAuth();

  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selected, setSelected] = useState<ChatConversation | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [kind, setKind] = useState<ChatKind>('DM');
  const [groupName, setGroupName] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ChatUserRef[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedMembers, setSelectedMembers] = useState<ChatUserRef[]>([]);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const mounted = useRef(true);
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const meRef = useRef<string | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!signedIn) {
      meRef.current = null;
      return;
    }
    void api.auth
      .current()
      .then((user) => {
        meRef.current = user?.id || null;
      })
      .catch(() => {});
  }, [signedIn]);

  const requireAuth = useCallback(() => {
    if (signedIn) return true;
    navigation.navigate('Login');
    return false;
  }, [navigation, signedIn]);

  const loadConversations = useCallback(
    async (force = false) => {
      if (!signedIn) {
        setConversations([]);
        setSelected(null);
        setLoading(false);
        return;
      }
      if (force) setRefreshing(true);
      else setLoading(true);
      try {
        const list = await api.chat.conversations();
        if (mounted.current) {
          setConversations(list);
          setSelected((current) => {
            if (!current) return null;
            return list.find((item) => item.id === current.id) || null;
          });
          setError(null);
        }
      } catch (e: unknown) {
        if (mounted.current) {
          setError(e instanceof Error ? e.message : 'Could not load your chats.');
        }
      } finally {
        if (mounted.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [signedIn]
  );

  const loadMessages = useCallback(async () => {
    if (!selected || !signedIn) {
      setMessages([]);
      return;
    }
    try {
      const list = await api.chat.messages(selected.id, 80);
      if (mounted.current) {
        setMessages(list || []);
        setError(null);
      }
      void api.chat.markRead(selected.id).catch(() => {});
    } catch (e: unknown) {
      if (mounted.current) {
        setError(e instanceof Error ? e.message : 'Could not load messages.');
      }
    }
  }, [selected, signedIn]);

  useFocusEffect(
    useCallback(() => {
      void loadConversations();
    }, [loadConversations])
  );

  useEffect(() => {
    if (selected) void loadMessages();
    else setMessages([]);
  }, [selected, loadMessages]);

  // Light polling keeps a thread fresh without adding a websocket client to the APK.
  useEffect(() => {
    if (!selected || !signedIn) return;
    const timer = setInterval(() => {
      void loadMessages();
    }, 6000);
    return () => clearInterval(timer);
  }, [loadMessages, selected, signedIn]);

  useEffect(() => {
    if (!showCreate || !signedIn) return;
    const needle = query.trim();
    if (needle.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    let alive = true;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const users = await api.chat.searchUsers(needle);
        if (alive && mounted.current) {
          setResults(users.filter((user) => !selectedMembers.some((member) => member.id === user.id)));
        }
      } catch {
        if (alive && mounted.current) setResults([]);
      } finally {
        if (alive && mounted.current) setSearching(false);
      }
    }, 280);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query, selectedMembers, showCreate, signedIn]);

  const startDirect = useCallback(
    async (user: ChatUserRef) => {
      if (!requireAuth() || creating) return;
      setCreating(true);
      setFormError(null);
      try {
        const conversation = await api.chat.start(user.id);
        if (!conversation?.id) throw new Error('Could not open this chat.');
        setShowCreate(false);
        setQuery('');
        setResults([]);
        setSelected(conversation);
        await loadConversations(true);
      } catch (e: unknown) {
        setFormError(e instanceof Error ? e.message : 'Could not start the chat.');
      } finally {
        setCreating(false);
      }
    },
    [creating, loadConversations, requireAuth]
  );

  const createGroup = useCallback(async () => {
    if (!requireAuth() || creating) return;
    const name = groupName.trim();
    if (name.length < 2) {
      setFormError('Give your group a name with at least 2 characters.');
      return;
    }
    if (selectedMembers.length < 2) {
      setFormError('Add at least two other fans to start a group.');
      return;
    }
    setCreating(true);
    setFormError(null);
    try {
      const conversation = await api.chat.createGroup(
        name,
        selectedMembers.map((member) => member.id)
      );
      if (!conversation?.id) throw new Error('Could not create the group.');
      setGroupName('');
      setSelectedMembers([]);
      setQuery('');
      setResults([]);
      setShowCreate(false);
      setSelected(conversation);
      await loadConversations(true);
    } catch (e: unknown) {
      setFormError(e instanceof Error ? e.message : 'Could not create the group.');
    } finally {
      setCreating(false);
    }
  }, [creating, groupName, loadConversations, requireAuth, selectedMembers]);

  const toggleMember = useCallback((user: ChatUserRef) => {
    setSelectedMembers((prev) => {
      if (prev.some((member) => member.id === user.id)) {
        return prev.filter((member) => member.id !== user.id);
      }
      if (prev.length >= 29) return prev;
      return [...prev, user];
    });
    setQuery('');
    setResults([]);
    setFormError(null);
  }, []);

  const sendMessage = useCallback(async () => {
    const body = draft.trim();
    if (!body || !selected || sending) return;
    if (!requireAuth()) return;
    const conversationId = selected.id;
    setSending(true);
    setDraft('');
    try {
      const message = await api.chat.send(conversationId, body);
      if (mounted.current) {
        setMessages((prev) => [...prev, message]);
        setConversations((prev) =>
          prev.map((item) =>
            item.id === conversationId
              ? {
                  ...item,
                  lastMessage: {
                    id: message.id,
                    content: message.content,
                    senderId: message.sender?.id || '',
                    createdAt: message.createdAt,
                    isDeleted: message.isDeleted,
                  },
                  updatedAt: message.createdAt,
                }
              : item
          )
        );
        requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: true }));
      }
    } catch (e: unknown) {
      setDraft(body);
      setError(e instanceof Error ? e.message : 'Could not send your message.');
    } finally {
      setSending(false);
    }
  }, [draft, requireAuth, selected, sending]);

  const renderConversation = ({ item, index }: { item: ChatConversation; index: number }) => (
    <FadeInView delay={Math.min(index * 45, 360)} offset={10}>
      <NeonSurface tint={colors.primary} style={styles.card}>
        <PressableScale onPress={() => setSelected(item)} style={styles.cardPress}>
          <View style={[styles.avatar, { backgroundColor: `${colors.primary}22` }]}>
            <Text style={styles.avatarText}>{conversationEmoji(item)}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
                {conversationTitle(item)}
              </Text>
              <Text style={[styles.time, { color: colors.textDim }]}>
                {item.updatedAt ? timeAgo(item.updatedAt) : ''}
              </Text>
            </View>
            <Text style={[styles.meta, { color: colors.primary }]}>
              {item.kind === 'GROUP'
                ? `GROUP · ${item.participants?.length || 0} members · members only`
                : 'DIRECT · private'}
            </Text>
            <Text style={[styles.preview, { color: colors.textMuted }]} numberOfLines={1}>
              {item.lastMessage?.isDeleted
                ? 'Message deleted'
                : item.lastMessage?.content || 'No messages yet'}
            </Text>
          </View>
          {(item.unreadCount || 0) > 0 && (
            <View style={[styles.unread, { backgroundColor: colors.primary }]}>
              <Text style={styles.unreadText}>{item.unreadCount || 0}</Text>
            </View>
          )}
        </PressableScale>
      </NeonSurface>
    </FadeInView>
  );

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const mine = !!meRef.current && item.sender?.id === meRef.current;
    const author = mine ? 'You' : item.sender?.username || 'Fan';
    return (
      <View
        style={[
          styles.bubble,
          mine
            ? { backgroundColor: colors.primary, alignSelf: 'flex-end' }
            : { backgroundColor: colors.surfaceLight, alignSelf: 'flex-start' },
        ]}
      >
        <Text style={[styles.bubbleText, { color: mine ? '#08090f' : colors.text }]}>
          {item.isDeleted ? 'Message deleted' : item.content}
        </Text>
        <Text style={[styles.bubbleTime, { color: mine ? '#08090f99' : colors.textDim }]}>
          {author} · {timeAgo(item.createdAt)}
        </Text>
      </View>
    );
  };

  if (checking) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!signedIn) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <AmbientGlow tint={colors.primary} tintAlt="#a855f7" intensity={0.7} />
        <ScreenHeader title="Chat" emoji="💬" subtitle="Private DMs and members-only groups" />
        <View style={styles.signedOut}>
          <Text style={styles.signedOutIcon}>🔒</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>Sign in to chat</Text>
          <Text style={[styles.emptySub, { color: colors.textMuted }]}>
            DMs sync to your account and stay visible only to you and the other fan. Group chats are
            visible only to members.
          </Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('Login')}
            style={[styles.createBtn, { backgroundColor: colors.primary, marginTop: spacing.md }]}
          >
            <Text style={styles.createBtnText}>Sign in</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (selected) {
    return (
      <KeyboardAvoidingView
        style={[styles.container, { backgroundColor: colors.background }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={insets.top}
      >
        <NeonSurface
          tint={colors.primary}
          active
          style={[styles.detailHeader, { paddingTop: insets.top + spacing.sm, borderBottomColor: colors.border }]}
        >
          <TouchableOpacity onPress={() => setSelected(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Text style={[styles.back, { color: colors.text }]}>‹</Text>
          </TouchableOpacity>
          <View style={{ flex: 1, marginLeft: spacing.sm }}>
            <Text style={[styles.detailTitle, { color: colors.text }]} numberOfLines={1}>
              {conversationEmoji(selected)} {conversationTitle(selected)}
            </Text>
            <Text style={[styles.detailSub, { color: colors.textDim }]} numberOfLines={1}>
              {selected.kind === 'GROUP'
                ? `Group chat · ${selected.participants?.length || 0} members · members only`
                : 'Direct message · private'}
            </Text>
          </View>
        </NeonSurface>

        <FlatList {...LIST_PERF}
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.md }}
          renderItem={renderMessage}
          ListEmptyComponent={
            <View style={styles.emptyMini}>
              <Text style={styles.emptyIcon}>👋</Text>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>Say hello</Text>
              <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                Messages sync to the server. Only conversation members can read them.
              </Text>
            </View>
          }
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
        />

        {!!error && (
          <View style={{paddingHorizontal:spacing.md,paddingBottom:8}}>
            <Text style={[styles.error, { color: '#f87171', paddingHorizontal:0 }]}>{error}</Text>
            <Text style={{color:colors.textDim,fontSize:11,marginTop:4,lineHeight:16}}>Agar signed in ho to Retry karo. Ye feature server connection par depend karta hai.</Text>
            <TouchableOpacity onPress={() => { setError(null); void (selected ? loadMessages() : loadConversations(true)); }} style={{marginTop:8, alignSelf:'flex-start', paddingHorizontal:12,paddingVertical:8,borderRadius:10, borderWidth:1, borderColor:colors.border}}>
              <Text style={{color:colors.text,fontWeight:'700',fontSize:12}}>Retry</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={[styles.composer, { borderTopColor: colors.border, paddingBottom: insets.bottom + spacing.sm }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Write a message"
            placeholderTextColor={colors.textDim}
            style={[styles.inputComposer, { backgroundColor: colors.surface, borderColor: colors.border, color: colors.text }]}
            multiline
            maxLength={4000}
          />
          <TouchableOpacity
            onPress={() => void sendMessage()}
            disabled={!draft.trim() || sending}
            style={[styles.send, { backgroundColor: draft.trim() && !sending ? colors.primary : colors.surfaceLight }]}
            accessibilityLabel="Send message"
          >
            <Text style={styles.sendText}>➤</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AmbientGlow tint={colors.primary} tintAlt="#a855f7" intensity={0.7} />
      <ScreenHeader
        title="Chat"
        emoji="💬"
        subtitle="Private DMs · members-only groups"
        right={
          <TouchableOpacity
            onPress={() => setShowCreate((value) => !value)}
            style={[styles.headerBtn, { borderColor: colors.border }]}
            accessibilityLabel={showCreate ? 'Close new chat form' : 'New chat'}
          >
            <Text style={[styles.headerBtnText, { color: colors.text }]}>{showCreate ? '✕' : '+'}</Text>
          </TouchableOpacity>
        }
      />

      {showCreate && (
        <FadeInView delay={20} from="up">
          <NeonSurface tint={colors.primary} style={styles.createCard}>
            <Text style={[styles.createTitle, { color: colors.text }]}>New conversation</Text>
            <View style={styles.kindRow}>
              {(['DM', 'GROUP'] as ChatKind[]).map((option) => {
                const active = kind === option;
                return (
                  <TouchableOpacity
                    key={option}
                    onPress={() => {
                      setKind(option);
                      setFormError(null);
                    }}
                    style={[
                      styles.kindChip,
                      { borderColor: colors.border },
                      active && { backgroundColor: colors.primary, borderColor: colors.primary },
                    ]}
                  >
                    <Text style={[styles.kindText, { color: active ? '#08090f' : colors.textMuted }]}>
                      {option === 'DM' ? 'DM' : 'Group'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {kind === 'GROUP' && (
              <TextInput
                value={groupName}
                onChangeText={setGroupName}
                placeholder="Group name"
                placeholderTextColor={colors.textDim}
                style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.text }]}
                maxLength={80}
              />
            )}

            {selectedMembers.length > 0 && (
              <View style={styles.memberRow}>
                {selectedMembers.map((member) => (
                  <TouchableOpacity
                    key={member.id}
                    onPress={() => toggleMember(member)}
                    style={[styles.memberChip, { backgroundColor: `${colors.primary}22` }]}
                  >
                    <Text style={[styles.memberText, { color: colors.primary }]}>@{member.username} ✕</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={kind === 'GROUP' ? 'Search fans to add (need 2+)' : 'Search a fan by username'}
              placeholderTextColor={colors.textDim}
              style={[styles.input, { backgroundColor: colors.background, borderColor: colors.border, color: colors.text }]}
              autoCapitalize="none"
            />
            {searching && <ActivityIndicator color={colors.primary} size="small" style={styles.searching} />}

            {query.trim().length >= 2 && (
              <View style={styles.results}>
                {results.slice(0, 6).map((user) => (
                  <TouchableOpacity
                    key={user.id}
                    onPress={() => (kind === 'GROUP' ? toggleMember(user) : void startDirect(user))}
                    style={[styles.resultRow, { borderColor: colors.border }]}
                  >
                    <Text style={[styles.resultName, { color: colors.text }]}>@{user.username}</Text>
                    <Text style={[styles.resultAction, { color: colors.primary }]}>
                      {kind === 'GROUP' ? 'Add' : 'Message'}
                    </Text>
                  </TouchableOpacity>
                ))}
                {!searching && results.length === 0 && (
                  <Text style={[styles.emptySub, { color: colors.textMuted }]}>No fans found.</Text>
                )}
              </View>
            )}

            {kind === 'GROUP' && (
              <TouchableOpacity
                onPress={() => void createGroup()}
                disabled={creating || groupName.trim().length < 2 || selectedMembers.length < 2}
                style={[styles.createBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={styles.createBtnText}>
                  {creating ? 'Creating…' : `Create group (${selectedMembers.length}/2+)`}
                </Text>
              </TouchableOpacity>
            )}

            {!!formError && <Text style={[styles.error, { color: '#f87171' }]}>{formError}</Text>}
            <Text style={[styles.localNote, { color: colors.textDim }]}>
              Private by design: DMs are visible only to both fans, groups only to members.
            </Text>
          </NeonSurface>
        </FadeInView>
      )}

      <FlatList {...LIST_PERF}
        data={conversations}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: insets.bottom + spacing.xxl }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void loadConversations(true)} tintColor={colors.primary} />
        }
        renderItem={renderConversation}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xl }} />
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyIcon}>💬</Text>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No chats yet</Text>
              <Text style={[styles.emptySub, { color: colors.textMuted }]}>
                Start a private DM or a members-only group. Messages sync to the server.
              </Text>
              <TouchableOpacity
                onPress={() => setShowCreate(true)}
                style={[styles.createBtn, { backgroundColor: colors.primary, marginTop: spacing.md }]}
              >
                <Text style={styles.createBtnText}>Start a chat</Text>
              </TouchableOpacity>
            </View>
          )
        }
      />

      {!!error && <Text style={[styles.error, { color: '#f87171' }]}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerBtn: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  headerBtnText: { fontSize: 20, fontWeight: '800', lineHeight: 22 },
  createCard: { margin: spacing.md, padding: spacing.sm },
  createTitle: { fontSize: fontSize.sm, fontWeight: '900', marginBottom: spacing.sm },
  kindRow: { flexDirection: 'row', gap: 8, marginBottom: spacing.sm },
  kindChip: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: borderRadius.full, borderWidth: 1 },
  kindText: { fontSize: 12, fontWeight: '900' },
  input: { borderWidth: 1, borderRadius: borderRadius.sm, paddingHorizontal: 12, minHeight: 40, fontSize: fontSize.sm, marginBottom: 8 },
  memberRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  memberChip: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: borderRadius.full },
  memberText: { fontSize: 11, fontWeight: '800' },
  searching: { marginBottom: 6 },
  results: { gap: 6, marginBottom: 8 },
  resultRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderRadius: borderRadius.sm, paddingHorizontal: 10, paddingVertical: 8 },
  resultName: { fontSize: fontSize.xs, fontWeight: '800' },
  resultAction: { fontSize: fontSize.xs, fontWeight: '900' },
  createBtn: { paddingVertical: 10, borderRadius: borderRadius.full, alignItems: 'center' },
  createBtnText: { color: '#FFFFFF', fontSize: fontSize.xs, fontWeight: '900' },
  localNote: { fontSize: 12, textAlign: 'center', marginTop: 8 },
  card: { padding: spacing.sm, marginBottom: spacing.sm },
  cardPress: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  avatar: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontSize: 20 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1, fontSize: fontSize.sm, fontWeight: '900' },
  time: { fontSize: 11 },
  meta: { fontSize: 11, fontWeight: '900', marginTop: 2 },
  preview: { fontSize: fontSize.xs, marginTop: 4 },
  unread: { minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  unreadText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  detailHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  back: { fontSize: 28, lineHeight: 30, marginTop: -2 },
  detailTitle: { fontSize: fontSize.md, fontWeight: '900' },
  detailSub: { fontSize: 11, marginTop: 2 },
  bubble: { maxWidth: '82%', borderRadius: borderRadius.md, paddingHorizontal: 12, paddingVertical: 9, marginBottom: 8 },
  bubbleText: { fontSize: fontSize.sm, lineHeight: 19 },
  bubbleTime: { fontSize: 11, marginTop: 4 },
  composer: { flexDirection: 'row', gap: 8, alignItems: 'flex-end', paddingHorizontal: spacing.md, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  inputComposer: { flex: 1, borderWidth: 1, borderRadius: borderRadius.sm, paddingHorizontal: 12, paddingVertical: 8, fontSize: fontSize.sm, maxHeight: 100 },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  sendText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  empty: { alignItems: 'center', marginTop: spacing.xxl, paddingHorizontal: spacing.lg },
  emptyMini: { alignItems: 'center', marginTop: 60, paddingHorizontal: spacing.lg },
  signedOut: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  signedOutIcon: { fontSize: 42, marginBottom: spacing.sm },
  emptyIcon: { fontSize: 38, marginBottom: spacing.sm },
  emptyTitle: { fontSize: fontSize.sm, fontWeight: '800', textAlign: 'center' },
  emptySub: { fontSize: fontSize.xs, textAlign: 'center', marginTop: 6 },
  error: { marginHorizontal: spacing.md, marginTop: 6, fontSize: fontSize.xs },
});
