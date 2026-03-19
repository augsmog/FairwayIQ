/**
 * AI Caddy Chat Screen — full chat interface with streaming, free tier limit,
 * and offline fallback. Extracted from the round screen to keep file sizes under 300 lines.
 */

import React, { useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  FlatList,
  ScrollView,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useContextStore } from '../../shared/store/context-store';
import {
  sendCaddyMessage,
  buildOfflineFallback,
  createMessageId,
  type ChatMessage,
} from './chat-service';

const FREE_TIER_LIMIT = 3;

interface Props {
  hole: number;
  prefillMessage?: string;
  onPrefillConsumed?: () => void;
  /** Hole data for the offline fallback card */
  holeData: {
    center: number;
    adjCenter: number;
    lie: string;
    wind: { speed: number; direction: string; relative: string };
    green: { slope: string; bestMiss: string; worstMiss: string };
    rec: { club: string; reasoning: string };
  };
}

export default function CaddyChatScreen({ hole, prefillMessage, onPrefillConsumed, holeData }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [questionsUsed, setQuestionsUsed] = useState(0);
  const flatListRef = useRef<FlatList>(null);
  const context = useContextStore((s) => s.context);

  // Handle prefilled message from "Ask Caddy" button
  useEffect(() => {
    if (prefillMessage && questionsUsed < FREE_TIER_LIMIT) {
      setInput(prefillMessage);
      onPrefillConsumed?.();
    }
  }, [prefillMessage]);

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if (!text || isLoading) return;
    if (questionsUsed >= FREE_TIER_LIMIT) return;

    // Add user message
    const userMsg: ChatMessage = {
      id: createMessageId(),
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsLoading(true);

    try {
      const response = await sendCaddyMessage(text, context, messages);
      const aiMsg: ChatMessage = {
        id: createMessageId(),
        role: 'assistant',
        content: response,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, aiMsg]);
      setQuestionsUsed((prev) => prev + 1);
    } catch {
      const fallback = buildOfflineFallback(context);
      const aiMsg: ChatMessage = {
        id: createMessageId(),
        role: 'assistant',
        content: fallback,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, aiMsg]);
      setQuestionsUsed((prev) => prev + 1);
    } finally {
      setIsLoading(false);
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    }
  }, [input, isLoading, context, messages, questionsUsed]);

  const remaining = FREE_TIER_LIMIT - questionsUsed;
  const atLimit = questionsUsed >= FREE_TIER_LIMIT;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={100}
    >
      {messages.length === 0 ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16 }}>
          <OfflineCard hole={hole} data={holeData} />
          <View style={styles.freeBadge}>
            <Text style={styles.freeBadgeText}>{remaining} free questions per round</Text>
          </View>
        </ScrollView>
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16, paddingBottom: 8 }}
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          ListFooterComponent={
            isLoading ? (
              <View style={styles.typingRow}>
                <ActivityIndicator size="small" color="#1a472a" />
                <Text style={styles.typingText}>Caddy is thinking...</Text>
              </View>
            ) : null
          }
          renderItem={({ item }) => (
            <View style={[styles.bubble, item.role === 'user' ? styles.bubbleUser : styles.bubbleAi]}>
              <Text style={item.role === 'user' ? styles.bubbleUserText : styles.bubbleAiText}>
                {item.content}
              </Text>
            </View>
          )}
        />
      )}

      {/* Input bar or upgrade prompt */}
      {atLimit ? (
        <View style={styles.upgradeBar}>
          <Text style={styles.upgradeText}>
            You've used all {FREE_TIER_LIMIT} free questions this round.
          </Text>
          <Pressable style={styles.upgradeBtn}>
            <Text style={styles.upgradeBtnText}>Upgrade for Unlimited</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.chatBar}>
          <View style={styles.counterBadge}>
            <Text style={styles.counterText}>{remaining} left</Text>
          </View>
          <TextInput
            style={styles.chatInput}
            value={input}
            onChangeText={setInput}
            placeholder="Ask your caddy..."
            placeholderTextColor="#999"
            returnKeyType="send"
            onSubmitEditing={sendMessage}
            editable={!isLoading}
          />
          <Pressable
            style={[styles.sendBtn, (isLoading || !input.trim()) && styles.sendBtnDisabled]}
            onPress={sendMessage}
            disabled={isLoading || !input.trim()}
          >
            <Text style={styles.sendBtnText}>Send</Text>
          </Pressable>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

/** Offline fallback card showing structured context data */
function OfflineCard({ hole, data }: { hole: number; data: Props['holeData'] }) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>AI CADDY - HOLE {hole}</Text>
      <Row label="Distance" value={`${data.center} yds (plays ${data.adjCenter})`} />
      <Row label="Lie" value={data.lie} />
      <Row label="Wind" value={`${data.wind.speed} mph ${data.wind.direction} (${data.wind.relative})`} />
      <Row label="Green Slope" value={data.green.slope} />

      <View style={styles.recBox}>
        <Text style={styles.recClub}>{data.rec.club}</Text>
        <Text style={styles.recText}>{data.rec.reasoning}</Text>
      </View>

      <View style={styles.missRow}>
        <View style={styles.missItem}>
          <Text style={styles.missLabel}>Best Miss</Text>
          <Text style={styles.missValue}>{data.green.bestMiss}</Text>
        </View>
        <View style={styles.missItem}>
          <Text style={styles.missLabel}>Worst Miss</Text>
          <Text style={styles.missValue}>{data.green.worstMiss}</Text>
        </View>
      </View>
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  // Card
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 16, marginBottom: 12 },
  cardTitle: { fontSize: 13, fontWeight: '600', color: '#888', letterSpacing: 1, marginBottom: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f0f0e8' },
  rowLabel: { fontSize: 14, color: '#666' },
  rowValue: { fontSize: 14, fontWeight: '600', color: '#333', textAlign: 'right', flex: 1, marginLeft: 16 },

  recBox: { backgroundColor: '#f0f7f2', borderRadius: 8, padding: 12, marginTop: 12 },
  recClub: { fontSize: 18, fontWeight: 'bold', color: '#1a472a', marginBottom: 4 },
  recText: { fontSize: 13, color: '#555', lineHeight: 18 },

  missRow: { flexDirection: 'row', marginTop: 12 },
  missItem: { flex: 1 },
  missLabel: { fontSize: 11, color: '#888' },
  missValue: { fontSize: 14, fontWeight: '600', color: '#333', marginTop: 2 },

  freeBadge: { backgroundColor: '#f0f7f2', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 16, alignSelf: 'center' },
  freeBadgeText: { fontSize: 13, color: '#1a472a', fontStyle: 'italic' },

  // Chat bubbles
  bubble: { maxWidth: '80%', borderRadius: 16, padding: 12, marginBottom: 8 },
  bubbleUser: { backgroundColor: '#1a472a', alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  bubbleAi: { backgroundColor: '#fff', alignSelf: 'flex-start', borderBottomLeftRadius: 4 },
  bubbleUserText: { color: '#fff', fontSize: 15, lineHeight: 20 },
  bubbleAiText: { color: '#333', fontSize: 15, lineHeight: 20 },

  // Typing indicator
  typingRow: { flexDirection: 'row', alignItems: 'center', padding: 12 },
  typingText: { marginLeft: 8, color: '#888', fontSize: 13, fontStyle: 'italic' },

  // Chat input bar
  chatBar: { flexDirection: 'row', alignItems: 'center', padding: 8, borderTopWidth: 1, borderTopColor: '#e0e0d8', backgroundColor: '#fff' },
  counterBadge: { backgroundColor: '#f0f7f2', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, marginRight: 8 },
  counterText: { fontSize: 11, color: '#1a472a', fontWeight: '600' },
  chatInput: { flex: 1, backgroundColor: '#f5f5f0', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, fontSize: 15 },
  sendBtn: { backgroundColor: '#1a472a', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, marginLeft: 8 },
  sendBtnDisabled: { opacity: 0.5 },
  sendBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },

  // Upgrade prompt
  upgradeBar: { padding: 16, borderTopWidth: 1, borderTopColor: '#e0e0d8', backgroundColor: '#fff', alignItems: 'center' },
  upgradeText: { fontSize: 13, color: '#888', marginBottom: 8 },
  upgradeBtn: { backgroundColor: '#1a472a', borderRadius: 20, paddingHorizontal: 24, paddingVertical: 10 },
  upgradeBtnText: { color: '#fff', fontWeight: '600', fontSize: 14 },
});
