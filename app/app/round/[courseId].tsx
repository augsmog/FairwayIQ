import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  FlatList,
  TextInput,
  StyleSheet,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useContextStore } from '../../src/shared/store/context-store';
import { recommendClub } from '../../src/features/club-rec/recommend';
import { LIE_PENALTIES } from '../../src/shared/utils/geo';
import CourseMap from '../../src/features/rangefinder/course-map';
import type { MapHoleData } from '../../src/features/rangefinder/course-map';
import { PEBBLE_BEACH_HOLES } from '../../src/features/rangefinder/pebble-beach-holes';
import { useCourseData } from '../../src/features/course/use-course-data';
import { useContextRebuild } from '../../src/shared/hooks/useContextRebuild';

// ── Demo data: Pebble Beach ──────────────────────────────────────────
const PARS = [4, 5, 3, 4, 4, 3, 4, 4, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5];
const TOTAL_PAR = PARS.reduce((s, p) => s + p, 0);

const DEMO_HOLES: Record<number, HoleData> = {
  7: {
    par: 3, yardage: 106,
    front: 98, center: 106, back: 114,
    elevationDelta: -15,
    wind: { speed: 12, direction: 'NW', relative: 'headwind' as const },
    lie: 'tee' as const,
    green: { slope: 'Back to front', bestMiss: 'Short right', worstMiss: 'Long left (bunker)' },
    hazards: [{ type: 'bunker' as const, side: 'left-front', distance: 95 }],
  },
};

interface HoleData {
  par: number; yardage: number;
  front: number; center: number; back: number;
  elevationDelta: number;
  wind: { speed: number; direction: string; relative: 'headwind' | 'tailwind' | 'crosswind' | 'calm' };
  lie: string; green: { slope: string; bestMiss: string; worstMiss: string };
  hazards: { type: string; side: string; distance: number }[];
}

type Section = 'rangefinder' | 'scorecard' | 'caddy';
type Lie = 'Fairway' | 'Rough' | 'Bunker' | 'Green' | 'Unknown';
type FairwayHit = 'L' | 'C' | 'R' | 'Miss' | null;
interface ChatMsg { id: string; from: 'user' | 'ai'; text: string }
interface HoleScore { strokes: number; putts: number; fairway: FairwayHit }

const LIES: Lie[] = ['Fairway', 'Rough', 'Bunker', 'Green', 'Unknown'];
const LIE_COLORS: Record<Lie, string> = {
  Fairway: '#2d8a4e', Rough: '#5a7a3a', Bunker: '#c9a94e', Green: '#1a8a5a', Unknown: '#888',
};

function demoForHole(hole: number): HoleData {
  if (DEMO_HOLES[hole]) return DEMO_HOLES[hole];
  const par = PARS[hole - 1] ?? 4;
  const yardage = par === 3 ? 165 : par === 5 ? 520 : 380;
  return {
    par, yardage, front: yardage - 8, center: yardage, back: yardage + 8,
    elevationDelta: 0,
    wind: { speed: 8, direction: 'W', relative: 'crosswind' },
    lie: 'fairway', green: { slope: 'Flat', bestMiss: 'Center', worstMiss: 'Short-sided' },
    hazards: [],
  };
}

function playsAs(raw: number, elev: number, wind: { speed: number; relative: string }): number {
  let adj = raw + elev / 3;
  if (wind.relative === 'headwind') adj *= 1 + wind.speed * 0.01;
  else if (wind.relative === 'tailwind') adj *= 1 - wind.speed * 0.005;
  return Math.round(adj);
}

function scoreColor(strokes: number, par: number): string {
  const diff = strokes - par;
  if (strokes === 0) return '#999';
  if (diff <= -2) return '#d4a017';
  if (diff === -1) return '#2d8a4e';
  if (diff === 0) return '#333';
  if (diff === 1) return '#e07020';
  return '#c0392b';
}

function scoreName(strokes: number, par: number): string {
  if (strokes === 0) return '-';
  const diff = strokes - par;
  if (diff <= -2) return 'Eagle';
  if (diff === -1) return 'Birdie';
  if (diff === 0) return 'Par';
  if (diff === 1) return 'Bogey';
  return `+${diff}`;
}

// ── Main Screen ──────────────────────────────────────────────────────
export default function RoundScreen() {
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  const ctx = useContextStore((s) => s.context);
  const courseData = useCourseData(courseId ?? 'pebble-beach');

  const [section, setSection] = useState<Section>('rangefinder');
  const [hole, setHole] = useState(1);
  const [lie, setLie] = useState<Lie>('Fairway');
  const [showLiePicker, setShowLiePicker] = useState(false);
  const [scores, setScores] = useState<HoleScore[]>(
    Array.from({ length: 18 }, () => ({ strokes: 0, putts: 0, fairway: null })),
  );
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');
  const flatListRef = useRef<FlatList>(null);

  // Active hole data from backend or fallback
  const activeHoles = courseData.holes.length > 0 ? courseData.holes : PEBBLE_BEACH_HOLES;

  // Context rebuild: connects GPS -> distances -> lie -> club rec (every 2s)
  const liveContext = useContextRebuild({
    enabled: section === 'rangefinder',
    holes: activeHoles,
    polygons: courseData.polygons,
    currentHole: hole,
    onHoleChange: (newHole) => setHole(newHole),
  });

  // Use live GPS distances when available, fall back to demo
  const data = demoForHole(hole);
  const par = PARS[hole - 1];

  // Live distances from GPS, or demo distances as fallback
  const hasLiveGps = liveContext.position !== null && liveContext.distanceCenter > 0;
  const distFront = hasLiveGps ? liveContext.distanceFront : data.front;
  const distCenter = hasLiveGps ? liveContext.distanceCenter : data.center;
  const distBack = hasLiveGps ? liveContext.distanceBack : data.back;
  const adjCenter = hasLiveGps ? liveContext.adjustedCenter : playsAs(data.center, data.elevationDelta, data.wind);

  // Live lie from GPS polygon intersection, or manual selection
  const activeLie = hasLiveGps ? liveContext.lie.lie.replace('_', ' ') : lie;

  // Live club rec from context rebuild, or demo
  const rec = liveContext.clubRecommendation
    ? {
        club: liveContext.clubRecommendation.recommended_club,
        carry: liveContext.clubRecommendation.recommended_club_carry,
        effective: liveContext.clubRecommendation.effective_carry_from_lie,
        reasoning: liveContext.clubRecommendation.reasoning,
        alt: liveContext.clubRecommendation.alternatives.length > 0
          ? { club: liveContext.clubRecommendation.alternatives[0].club, carry: liveContext.clubRecommendation.alternatives[0].carry, reason: liveContext.clubRecommendation.alternatives[0].rationale }
          : { club: '', carry: 0, reason: '' },
      }
    : {
        club: 'Set up bag', carry: 0, effective: 0,
        reasoning: 'Add your clubs in the Profile tab to get personalized recommendations.',
        alt: { club: '', carry: 0, reason: '' },
      };

  // ── Score helpers ──
  const updateScore = useCallback((h: number, field: keyof HoleScore, val: number | FairwayHit) => {
    setScores((prev) => {
      const next = [...prev];
      next[h] = { ...next[h], [field]: val };
      return next;
    });
  }, []);

  const sendChat = useCallback(() => {
    if (!chatInput.trim()) return;
    const userMsg: ChatMsg = { id: Date.now().toString(), from: 'user', text: chatInput.trim() };
    const aiMsg: ChatMsg = {
      id: (Date.now() + 1).toString(), from: 'ai',
      text: `Based on the ${data.wind.speed} mph ${data.wind.direction} wind and ${data.center} yards to center, I'd stick with the ${rec.club}. Aim slightly right to account for the wind.`,
    };
    setMessages((prev) => [...prev, userMsg, aiMsg]);
    setChatInput('');
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
  }, [chatInput, data, rec.club]);

  // ── Summaries for scorecard ──
  const front9 = scores.slice(0, 9).reduce((s, h) => s + h.strokes, 0);
  const back9 = scores.slice(9).reduce((s, h) => s + h.strokes, 0);

  return (
    <SafeAreaView style={s.root}>
      {/* Header */}
      <View style={s.header}>
        <Text style={s.headerTitle}>Pebble Beach</Text>
        <View style={s.segmented}>
          {(['rangefinder', 'scorecard', 'caddy'] as Section[]).map((sec) => (
            <Pressable
              key={sec}
              style={[s.segBtn, section === sec && s.segBtnActive]}
              onPress={() => setSection(sec)}
            >
              <Text style={[s.segText, section === sec && s.segTextActive]}>
                {sec === 'rangefinder' ? 'Rangefinder' : sec === 'scorecard' ? 'Scorecard' : 'Caddy'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* ── Section 1: Rangefinder ── */}
      {section === 'rangefinder' && (
        <View style={s.body}>
          {/* Full-screen map */}
          <View style={{ flex: 1 }}>
            <CourseMap
              holeData={
                courseData.holes.length > 0
                  ? courseData.holes[(hole - 1) % courseData.holes.length]
                  : PEBBLE_BEACH_HOLES[(hole - 1) % 18]
              }
              playerPosition={
                liveContext.position
                  ? [liveContext.position.lon, liveContext.position.lat] as [number, number]
                  : (() => {
                      const h = activeHoles[(hole - 1) % activeHoles.length];
                      return [h.tee[0] + 0.0002, h.tee[1] + 0.0001] as [number, number];
                    })()
              }
              polygons={courseData.polygons}
            />

            {/* Hole nav overlay — top of map */}
            <View style={s.holeNavOverlay}>
              <Pressable onPress={() => setHole((h) => Math.max(1, h - 1))} style={s.navArrow}>
                <Text style={s.navArrowText}>{'<'}</Text>
              </Pressable>
              <View style={s.holeInfoOverlay}>
                <Text style={s.holeNumOverlay}>Hole {hole}</Text>
                <Text style={s.holeMetaOverlay}>Par {par}  |  {data.yardage} yds</Text>
              </View>
              <Pressable onPress={() => setHole((h) => Math.min(18, h + 1))} style={s.navArrow}>
                <Text style={s.navArrowText}>{'>'}</Text>
              </Pressable>
            </View>

            {/* Distance overlay — bottom of map */}
            <View style={s.distOverlay}>
              <View style={s.distOverlayRow}>
                <View style={s.distOverlayCol}>
                  <Text style={s.distOverlayLabel}>Front</Text>
                  <Text style={s.distOverlayValue}>{distFront}</Text>
                </View>
                <View style={s.distOverlayColCenter}>
                  <Text style={s.distOverlayLabel}>Center</Text>
                  <Text style={s.distOverlayValueBig}>{distCenter}</Text>
                  <Text style={s.distOverlayPlays}>plays {adjCenter}</Text>
                </View>
                <View style={s.distOverlayCol}>
                  <Text style={s.distOverlayLabel}>Back</Text>
                  <Text style={s.distOverlayValue}>{distBack}</Text>
                </View>
              </View>
              <View style={s.distOverlayInfo}>
                <Pressable
                  style={[s.lieBadgeSmall, { backgroundColor: LIE_COLORS[lie] }]}
                  onPress={() => setShowLiePicker(!showLiePicker)}
                >
                  <Text style={s.lieBadgeTextSmall}>{lie}</Text>
                </Pressable>
                <Text style={s.windTextOverlay}>{hasLiveGps ? 'GPS' : `${data.wind.speed}mph ${data.wind.direction}`}</Text>
                <Text style={s.clubTextOverlay}>{rec.club}</Text>
                <Pressable style={s.caddyBtnOverlay} onPress={() => setSection('caddy')}>
                  <Text style={s.caddyBtnText}>Caddy</Text>
                </Pressable>
              </View>
            </View>

            {/* Lie picker dropdown */}
            {showLiePicker && (
              <View style={s.liePickerOverlay}>
                {LIES.map((l) => (
                  <Pressable
                    key={l}
                    style={[s.lieOption, lie === l && { backgroundColor: LIE_COLORS[l] }]}
                    onPress={() => { setLie(l); setShowLiePicker(false); }}
                  >
                    <Text style={[s.lieOptionText, lie === l && { color: '#fff' }]}>{l}</Text>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        </View>
      )}

      {/* ── Section 2: Scorecard ── */}
      {section === 'scorecard' && (
        <ScrollView style={s.body} contentContainerStyle={{ paddingBottom: 40 }}>
          {PARS.map((p, i) => {
            const h = i;
            const sc = scores[h];
            const isCurrent = i + 1 === hole;
            return (
              <React.Fragment key={i}>
                {i === 9 && (
                  <View style={s.summaryRow}>
                    <Text style={s.summaryLabel}>Front 9</Text>
                    <Text style={s.summaryValue}>{front9 || '-'} / {PARS.slice(0, 9).reduce((a, b) => a + b, 0)}</Text>
                  </View>
                )}
                <View style={[s.scoreRow, isCurrent && s.scoreRowCurrent]}>
                  <View style={s.scoreHoleCol}>
                    <Text style={s.scoreHoleNum}>{i + 1}</Text>
                    <Text style={s.scoreParLabel}>Par {p}</Text>
                  </View>
                  {/* Strokes */}
                  <View style={s.counterCol}>
                    <Text style={s.counterLabel}>Score</Text>
                    <View style={s.counterRow}>
                      <Pressable
                        style={s.counterBtn}
                        onPress={() => updateScore(h, 'strokes', Math.max(0, sc.strokes - 1))}
                      >
                        <Text style={s.counterBtnText}>-</Text>
                      </Pressable>
                      <Text style={[s.counterValue, { color: scoreColor(sc.strokes, p) }]}>
                        {sc.strokes || '-'}
                      </Text>
                      <Pressable
                        style={s.counterBtn}
                        onPress={() => updateScore(h, 'strokes', sc.strokes + 1)}
                      >
                        <Text style={s.counterBtnText}>+</Text>
                      </Pressable>
                    </View>
                    {sc.strokes > 0 && (
                      <Text style={[s.scoreLabel, { color: scoreColor(sc.strokes, p) }]}>
                        {scoreName(sc.strokes, p)}
                      </Text>
                    )}
                  </View>
                  {/* Putts */}
                  <View style={s.counterCol}>
                    <Text style={s.counterLabel}>Putts</Text>
                    <View style={s.counterRow}>
                      <Pressable
                        style={s.counterBtn}
                        onPress={() => updateScore(h, 'putts', Math.max(0, sc.putts - 1))}
                      >
                        <Text style={s.counterBtnText}>-</Text>
                      </Pressable>
                      <Text style={s.counterValue}>{sc.putts || '-'}</Text>
                      <Pressable
                        style={s.counterBtn}
                        onPress={() => updateScore(h, 'putts', sc.putts + 1)}
                      >
                        <Text style={s.counterBtnText}>+</Text>
                      </Pressable>
                    </View>
                  </View>
                  {/* Fairway hit (par 4/5 only) */}
                  <View style={s.fwayCol}>
                    {p >= 4 ? (
                      <>
                        <Text style={s.counterLabel}>FIR</Text>
                        <View style={s.fwayRow}>
                          {(['L', 'C', 'R', 'Miss'] as FairwayHit[]).map((f) => (
                            <Pressable
                              key={f}
                              style={[s.fwayBtn, sc.fairway === f && s.fwayBtnActive]}
                              onPress={() => updateScore(h, 'fairway', sc.fairway === f ? null : f)}
                            >
                              <Text style={[s.fwayBtnText, sc.fairway === f && s.fwayBtnTextActive]}>
                                {f === 'Miss' ? 'X' : f}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </>
                    ) : (
                      <Text style={s.fwayNa}>N/A</Text>
                    )}
                  </View>
                </View>
              </React.Fragment>
            );
          })}
          <View style={s.summaryRow}>
            <Text style={s.summaryLabel}>Back 9</Text>
            <Text style={s.summaryValue}>{back9 || '-'} / {PARS.slice(9).reduce((a, b) => a + b, 0)}</Text>
          </View>
          <View style={[s.summaryRow, { backgroundColor: '#1a472a' }]}>
            <Text style={[s.summaryLabel, { color: '#fff' }]}>Total</Text>
            <Text style={[s.summaryValue, { color: '#fff' }]}>
              {(front9 + back9) || '-'} / {TOTAL_PAR}
            </Text>
          </View>
        </ScrollView>
      )}

      {/* ── Section 3: AI Caddy Chat ── */}
      {section === 'caddy' && (
        <KeyboardAvoidingView
          style={s.body}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={100}
        >
          {messages.length === 0 ? (
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16 }}>
              <View style={s.card}>
                <Text style={s.cardTitle}>AI Caddy - Hole {hole}</Text>
                <View style={s.caddyGrid}>
                  <CaddyRow label="Distance" value={`${data.center} yds (plays ${adjCenter})`} />
                  <CaddyRow label="Lie" value={lie} />
                  <CaddyRow label="Wind" value={`${data.wind.speed} mph ${data.wind.direction} (${data.wind.relative})`} />
                  <CaddyRow label="Green Slope" value={data.green.slope} />
                </View>
                <View style={s.caddyRecBox}>
                  <Text style={s.caddyRecClub}>{rec.club}</Text>
                  <Text style={s.caddyRecText}>{rec.reasoning}</Text>
                </View>
                <View style={s.caddyMissRow}>
                  <View style={s.caddyMissItem}>
                    <Text style={s.caddyMissLabel}>Best Miss</Text>
                    <Text style={s.caddyMissValue}>{data.green.bestMiss}</Text>
                  </View>
                  <View style={s.caddyMissItem}>
                    <Text style={s.caddyMissLabel}>Worst Miss</Text>
                    <Text style={s.caddyMissValue}>{data.green.worstMiss}</Text>
                  </View>
                </View>
                <View style={s.freeBadge}>
                  <Text style={s.freeBadgeText}>3 free questions per round</Text>
                </View>
              </View>
            </ScrollView>
          ) : (
            <FlatList
              ref={flatListRef}
              data={messages}
              keyExtractor={(m) => m.id}
              contentContainerStyle={{ padding: 16, paddingBottom: 8 }}
              renderItem={({ item }) => (
                <View style={[s.bubble, item.from === 'user' ? s.bubbleUser : s.bubbleAi]}>
                  <Text style={item.from === 'user' ? s.bubbleUserText : s.bubbleAiText}>
                    {item.text}
                  </Text>
                </View>
              )}
            />
          )}
          <View style={s.chatBar}>
            <TextInput
              style={s.chatInput}
              value={chatInput}
              onChangeText={setChatInput}
              placeholder="Ask your caddy..."
              placeholderTextColor="#999"
              returnKeyType="send"
              onSubmitEditing={sendChat}
            />
            <Pressable style={s.sendBtn} onPress={sendChat}>
              <Text style={s.sendBtnText}>Send</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      )}
    </SafeAreaView>
  );
}

function CaddyRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.caddyRow}>
      <Text style={s.caddyRowLabel}>{label}</Text>
      <Text style={s.caddyRowValue}>{value}</Text>
    </View>
  );
}

// ── Styles ───────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f5f5f0' },
  header: { backgroundColor: '#1a472a', paddingHorizontal: 16, paddingBottom: 12, paddingTop: 8 },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '700', textAlign: 'center', marginBottom: 10 },
  segmented: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 8, padding: 2 },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: 6, alignItems: 'center' },
  segBtnActive: { backgroundColor: '#fff' },
  segText: { color: 'rgba(255,255,255,0.7)', fontSize: 14, fontWeight: '600' },
  segTextActive: { color: '#1a472a' },
  body: { flex: 1 },

  // Hole nav (overlay on top of map)
  holeNavOverlay: { position: 'absolute', top: 10, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  navArrow: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center', shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 4, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  navArrowText: { fontSize: 18, fontWeight: '700', color: '#1a472a' },
  holeInfoOverlay: { alignItems: 'center', marginHorizontal: 16, backgroundColor: 'rgba(26,71,42,0.88)', paddingHorizontal: 20, paddingVertical: 8, borderRadius: 12 },
  holeNumOverlay: { fontSize: 20, fontWeight: '800', color: '#fff' },
  holeMetaOverlay: { fontSize: 12, color: '#aad4aa' },

  // Distance overlay (bottom of map)
  distOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.75)', paddingVertical: 10, paddingHorizontal: 16, zIndex: 100 },
  distOverlayRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', marginBottom: 6 },
  distOverlayCol: { alignItems: 'center' },
  distOverlayColCenter: { alignItems: 'center' },
  distOverlayLabel: { fontSize: 10, color: '#aaa', fontWeight: '600', textTransform: 'uppercase' },
  distOverlayValue: { fontSize: 22, fontWeight: '700', color: '#fff' },
  distOverlayValueBig: { fontSize: 36, fontWeight: '800', color: '#fff' },
  distOverlayPlays: { fontSize: 10, color: '#4caf50', fontWeight: '600' },
  distOverlayInfo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  lieBadgeSmall: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  lieBadgeTextSmall: { color: '#fff', fontWeight: '700', fontSize: 12 },
  windTextOverlay: { color: '#ccc', fontSize: 12, fontWeight: '600' },
  clubTextOverlay: { color: '#4caf50', fontSize: 14, fontWeight: '800' },
  caddyBtnOverlay: { backgroundColor: '#1a472a', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  caddyBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },

  // Lie picker overlay
  liePickerOverlay: { position: 'absolute', bottom: 90, left: 16, flexDirection: 'row', flexWrap: 'wrap', gap: 8, zIndex: 200, backgroundColor: 'rgba(0,0,0,0.8)', padding: 10, borderRadius: 12 },
  lieOption: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.2)' },
  lieOptionText: { fontSize: 13, fontWeight: '600', color: '#fff' },

  // Legacy (keep for other sections)
  holeNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 16 },
  holeInfo: { alignItems: 'center', marginHorizontal: 24 },
  holeNum: { fontSize: 28, fontWeight: '800', color: '#1a472a' },
  holeMeta: { fontSize: 14, color: '#666', marginTop: 2 },

  // Cards
  card: { backgroundColor: '#fff', marginHorizontal: 16, marginBottom: 12, borderRadius: 12, padding: 16, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  cardTitle: { fontSize: 13, fontWeight: '700', color: '#888', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 10 },

  // Distance panel
  distRow: { flexDirection: 'row', justifyContent: 'space-around' },
  distCol: { alignItems: 'center' },
  distLabel: { fontSize: 12, color: '#888', marginBottom: 4 },
  distValue: { fontSize: 28, fontWeight: '700', color: '#333' },
  distPrimary: { fontSize: 36, color: '#1a472a' },
  playsAs: { fontSize: 11, color: '#2d8a4e', marginTop: 2 },

  // Lie & Wind
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: 16, marginBottom: 12 },
  lieBadge: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  lieBadgeText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  windBadge: { backgroundColor: '#fff', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  windText: { color: '#333', fontWeight: '600', fontSize: 14 },
  liePicker: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginHorizontal: 16, marginBottom: 12 },
  lieOption: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 16, backgroundColor: '#e8e8e4' },
  lieOptionText: { fontSize: 13, fontWeight: '600', color: '#555' },

  // Club rec
  recRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  recClubBox: { flex: 1 },
  recClub: { fontSize: 22, fontWeight: '800', color: '#1a472a' },
  recCarry: { fontSize: 13, color: '#666', marginTop: 2 },
  recReason: { fontSize: 14, color: '#444', lineHeight: 20, marginBottom: 10 },
  altRow: { borderTopWidth: 1, borderTopColor: '#eee', paddingTop: 10 },
  altLabel: { fontSize: 13, fontWeight: '700', color: '#666' },
  altReason: { fontSize: 13, color: '#888', marginTop: 2 },

  // Green info
  greenRow: { flexDirection: 'row' },
  greenItem: { flex: 1 },
  greenLabel: { fontSize: 12, color: '#888', marginBottom: 4 },
  greenValue: { fontSize: 15, fontWeight: '600', color: '#333' },

  // FAB
  fab: { position: 'absolute', bottom: 20, alignSelf: 'center', backgroundColor: '#1a472a', paddingHorizontal: 28, paddingVertical: 14, borderRadius: 28, shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4, marginTop: 12 },
  fabText: { color: '#fff', fontSize: 16, fontWeight: '700' },

  // ── Scorecard ──
  scoreRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', marginHorizontal: 12, marginBottom: 2, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 12 },
  scoreRowCurrent: { borderWidth: 2, borderColor: '#2d8a4e' },
  scoreHoleCol: { width: 48 },
  scoreHoleNum: { fontSize: 18, fontWeight: '800', color: '#1a472a' },
  scoreParLabel: { fontSize: 11, color: '#888' },
  counterCol: { flex: 1, alignItems: 'center' },
  counterLabel: { fontSize: 10, color: '#888', marginBottom: 4 },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  counterBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: '#e8e8e4', alignItems: 'center', justifyContent: 'center' },
  counterBtnText: { fontSize: 16, fontWeight: '700', color: '#555' },
  counterValue: { fontSize: 20, fontWeight: '700', color: '#333', minWidth: 24, textAlign: 'center' },
  scoreLabel: { fontSize: 10, fontWeight: '600', marginTop: 2 },
  fwayCol: { width: 100, alignItems: 'center' },
  fwayRow: { flexDirection: 'row', gap: 4 },
  fwayBtn: { width: 24, height: 24, borderRadius: 4, backgroundColor: '#e8e8e4', alignItems: 'center', justifyContent: 'center' },
  fwayBtnActive: { backgroundColor: '#2d8a4e' },
  fwayBtnText: { fontSize: 10, fontWeight: '700', color: '#555' },
  fwayBtnTextActive: { color: '#fff' },
  fwayNa: { fontSize: 11, color: '#bbb', marginTop: 14 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: 12, backgroundColor: '#e0e8e0', borderRadius: 8, paddingVertical: 10, paddingHorizontal: 16, marginBottom: 4, marginTop: 4 },
  summaryLabel: { fontSize: 14, fontWeight: '700', color: '#1a472a' },
  summaryValue: { fontSize: 14, fontWeight: '700', color: '#1a472a' },

  // ── Caddy Chat ──
  bubble: { maxWidth: '80%', borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 8 },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: '#1a472a' },
  bubbleAi: { alignSelf: 'flex-start', backgroundColor: '#fff', shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  bubbleUserText: { color: '#fff', fontSize: 15 },
  bubbleAiText: { color: '#333', fontSize: 15 },
  chatBar: { flexDirection: 'row', padding: 12, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e0e0dc' },
  chatInput: { flex: 1, backgroundColor: '#f5f5f0', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, fontSize: 15, marginRight: 8 },
  sendBtn: { backgroundColor: '#1a472a', borderRadius: 20, paddingHorizontal: 20, justifyContent: 'center' },
  sendBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },

  // Caddy fallback card
  caddyGrid: { marginBottom: 12 },
  caddyRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#f0f0ec' },
  caddyRowLabel: { fontSize: 13, color: '#888', fontWeight: '600' },
  caddyRowValue: { fontSize: 13, color: '#333', fontWeight: '600' },
  caddyRecBox: { backgroundColor: '#e8f5e9', borderRadius: 8, padding: 12, marginBottom: 12 },
  caddyRecClub: { fontSize: 18, fontWeight: '800', color: '#1a472a', marginBottom: 4 },
  caddyRecText: { fontSize: 13, color: '#444', lineHeight: 18 },
  caddyMissRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  caddyMissItem: { flex: 1 },
  caddyMissLabel: { fontSize: 11, color: '#888', marginBottom: 2 },
  caddyMissValue: { fontSize: 14, fontWeight: '600', color: '#333' },
  freeBadge: { backgroundColor: '#f0f0ec', borderRadius: 12, paddingVertical: 8, alignItems: 'center' },
  freeBadgeText: { fontSize: 12, color: '#888', fontWeight: '600' },
});
