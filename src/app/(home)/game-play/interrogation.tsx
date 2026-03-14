import { Ionicons } from "@expo/vector-icons";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
} from "expo-audio";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../../../components/app-text";
import { getGameData } from "../../../services/game-store";
import {
  buildInterrogationSystemPrompt,
  generateSTT,
  generateTTS,
  interrogateSuspect,
  type GameScenario,
} from "../../../services/wiro";

// ── Types ────────────────────────────────────────────────────────────────────

interface ChatMessage {
  id: string;
  role: "user" | "suspect";
  text: string;
  audioUrl?: string;
}

// ── Audio Playback Bubble ────────────────────────────────────────────────────

const AudioBubble = ({ audioUrl, autoPlay }: { audioUrl: string; autoPlay?: boolean }) => {
  const player = useAudioPlayer({ uri: audioUrl });
  const status = useAudioPlayerStatus(player);
  const didAutoPlay = React.useRef(false);

  React.useEffect(() => {
    if (autoPlay && !didAutoPlay.current && player) {
      didAutoPlay.current = true;
      player.play();
    }
  }, [autoPlay, player]);

  return (
    <Pressable
      onPress={() => {
        if (status.playing) {
          player.pause();
        } else {
          player.seekTo(0);
          player.play();
        }
      }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginTop: 6,
      }}
    >
      <Ionicons
        name={status.playing ? "pause-circle" : "play-circle"}
        size={24}
        color="#818cf8"
      />
      <AppText className="text-xs text-muted">
        {status.playing ? "Çalıyor..." : "Sesi Dinle"}
      </AppText>
    </Pressable>
  );
};

// ── Evidence Picker ──────────────────────────────────────────────────────────

const EvidencePicker = ({
  evidences,
  selectedId,
  onSelect,
}: {
  evidences: GameScenario["evidences"];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) => {
  const [open, setOpen] = React.useState(false);
  const selected = evidences.find((e) => e.id === selectedId);

  return (
    <View style={{ zIndex: 100 }}>
      <Pressable
        onPress={() => setOpen(!open)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          backgroundColor: selectedId
            ? "rgba(239,68,68,0.15)"
            : "rgba(150,150,150,0.15)",
          paddingHorizontal: 12,
          paddingVertical: 8,
          borderRadius: 10,
        }}
      >
        <Ionicons
          name="document-text"
          size={14}
          color={selectedId ? "#ef4444" : "#999"}
        />
        <AppText
          className="text-xs"
          style={{ color: selectedId ? "#ef4444" : "#999" }}
          numberOfLines={1}
        >
          {selected ? selected.name : "Kanıt Seç"}
        </AppText>
        <Ionicons
          name={open ? "chevron-up" : "chevron-down"}
          size={12}
          color="#999"
        />
      </Pressable>
      {open && (
        <View
          style={{
            position: "absolute",
            bottom: 44,
            right: 0,
            left: 0,
            backgroundColor: "#1a1a2e",
            borderRadius: 12,
            padding: 4,
            zIndex: 100,
            elevation: 10,
            shadowColor: "#000",
            shadowOffset: { width: 0, height: -4 },
            shadowOpacity: 0.3,
            shadowRadius: 8,
          }}
        >
          <Pressable
            onPress={() => {
              onSelect(null);
              setOpen(false);
            }}
            style={{ padding: 10 }}
          >
            <AppText className="text-xs text-muted">Kanıt yok</AppText>
          </Pressable>
          {evidences.map((e) => (
            <Pressable
              key={e.id}
              onPress={() => {
                onSelect(e.id);
                setOpen(false);
              }}
              style={{
                padding: 10,
                backgroundColor:
                  selectedId === e.id ? "rgba(239,68,68,0.2)" : "transparent",
                borderRadius: 8,
              }}
            >
              <AppText className="text-xs text-white">{e.name}</AppText>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
};

// ── Main Screen ──────────────────────────────────────────────────────────────

export default function InterrogationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { suspectId } = useLocalSearchParams<{ suspectId: string }>();
  const gameData = getGameData();

  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [isRecording, setIsRecording] = React.useState(false);
  const [textInput, setTextInput] = React.useState("");
  const [selectedEvidence, setSelectedEvidence] = React.useState<string | null>(
    null,
  );
  const sessionIdRef = React.useRef(`interrogation_${suspectId}_${Date.now()}`);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);

  if (!gameData || !suspectId) {
    return (
      <View className="flex-1 items-center justify-center">
        <AppText className="text-muted">Oyun verisi bulunamadı</AppText>
      </View>
    );
  }

  const { scenario } = gameData;
  const suspect = scenario.suspects.find((s) => s.id === suspectId);
  const suspectImage = gameData.suspectImages[suspectId];
  const suspectVoice = gameData.suspectVoices[suspectId];

  if (!suspect) {
    return (
      <View className="flex-1 items-center justify-center">
        <AppText className="text-muted">Şüpheli bulunamadı</AppText>
      </View>
    );
  }

  const systemPrompt = buildInterrogationSystemPrompt(scenario, suspect);

  const toggleRecording = async () => {
    if (isProcessing) return;

    if (isRecording) {
      try {
        await recorder.stop();
      } catch {
        /* ignore stop errors */
      }
      setIsRecording(false);
      processRecording();
      return;
    }

    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) return;
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setIsRecording(true);
    } catch (err) {
      console.error("[Interrogation] Recording start failed:", err);
    }
  };

  const sendMessage = async (userText: string) => {
    if (!userText.trim()) return;
    setIsProcessing(true);

    try {
      let fullMessage = userText;
      if (selectedEvidence) {
        const evidence = scenario.evidences.find(
          (e) => e.id === selectedEvidence,
        );
        if (evidence) {
          fullMessage = `Dedektif şu kanıtı gösterdi: "${evidence.name} - ${evidence.detailText}"\n\nDedektifin sorusu: ${userText}`;
        }
      }

      const userMsg: ChatMessage = {
        id: `user_${Date.now()}`,
        role: "user",
        text: userText,
      };
      setMessages((prev) => [...prev, userMsg]);

      const responseText = await interrogateSuspect(
        systemPrompt,
        fullMessage,
        sessionIdRef.current,
      );

      const responseAudioUrl = await generateTTS(responseText, suspectVoice);

      const suspectMsg: ChatMessage = {
        id: `suspect_${Date.now()}`,
        role: "suspect",
        text: responseText,
        audioUrl: responseAudioUrl,
      };
      setMessages((prev) => [...prev, suspectMsg]);
    } catch (err) {
      const errorText = err instanceof Error ? err.message : "Bir hata oluştu";
      setMessages((prev) => [
        ...prev,
        { id: `error_${Date.now()}`, role: "suspect", text: `⚠️ ${errorText}` },
      ]);
    } finally {
      setIsProcessing(false);
      setSelectedEvidence(null);
    }
  };

  const processRecording = async () => {
    try {
      const audioUri = recorder.uri;
      console.log("[Interrogation] Recording URI:", audioUri);
      if (!audioUri) throw new Error("Ses kaydedilemedi");

      setIsProcessing(true);
      const userText = await generateSTT(audioUri);
      if (!userText) throw new Error("Ses metne çevrilemedi");
      setIsProcessing(false);

      await sendMessage(userText);
    } catch (err) {
      const errorText = err instanceof Error ? err.message : "Bir hata oluştu";
      setMessages((prev) => [
        ...prev,
        { id: `error_${Date.now()}`, role: "suspect", text: `⚠️ ${errorText}` },
      ]);
      setIsProcessing(false);
    }
  };

  const handleSendText = () => {
    if (!textInput.trim() || isProcessing) return;
    const msg = textInput.trim();
    setTextInput("");
    sendMessage(msg);
  };

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const isUser = item.role === "user";
    return (
      <View
        style={{
          alignSelf: isUser ? "flex-end" : "flex-start",
          maxWidth: "80%",
          backgroundColor: isUser
            ? "rgba(99,102,241,0.2)"
            : "rgba(255,255,255,0.08)",
          borderRadius: 16,
          borderBottomRightRadius: isUser ? 4 : 16,
          borderBottomLeftRadius: isUser ? 16 : 4,
          padding: 12,
          marginVertical: 4,
        }}
      >
        <AppText
          className="text-xs mb-1"
          style={{ color: isUser ? "#818cf8" : "#ef4444" }}
        >
          {isUser ? "Dedektif" : suspect.name}
        </AppText>
        <AppText className="text-sm text-white leading-5">{item.text}</AppText>
        {item.audioUrl && <AudioBubble audioUrl={item.audioUrl} autoPlay />}
      </View>
    );
  };

  return (
    <View className="flex-1 bg-black">
      {/* Header */}
      <View
        style={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 16,
          paddingBottom: 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          borderBottomWidth: 1,
          borderBottomColor: "rgba(255,255,255,0.08)",
        }}
      >
        <Pressable onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={24} color="white" />
        </Pressable>
        <Image
          source={{ uri: suspectImage }}
          style={{ width: 40, height: 40, borderRadius: 20 }}
          contentFit="cover"
        />
        <View className="flex-1">
          <AppText className="text-white font-bold">{suspect.name}</AppText>
          <AppText className="text-xs text-muted">
            {suspect.relationship}
          </AppText>
        </View>
      </View>

      {/* Initial testimony */}
      {messages.length === 0 && (
        <View
          style={{
            margin: 16,
            padding: 14,
            backgroundColor: "rgba(255,255,255,0.05)",
            borderRadius: 12,
            borderLeftWidth: 3,
            borderLeftColor: "#ef4444",
          }}
        >
          <AppText className="text-xs text-muted mb-1">İlk İfade</AppText>
          <AppText className="text-sm text-white/80 leading-5">
            {suspect.initialTestimony}
          </AppText>
        </View>
      )}

      {/* Chat messages */}
      <FlatList
        data={messages}
        renderItem={renderMessage}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8 }}
        className="flex-1"
        showsVerticalScrollIndicator={false}
      />

      {/* Processing indicator */}
      {isProcessing && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 16,
            paddingVertical: 8,
          }}
        >
          <ActivityIndicator size="small" color="#818cf8" />
          <AppText className="text-xs text-muted">
            {suspect.name} düşünüyor...
          </AppText>
        </View>
      )}

      {/* Evidence picker row */}
      <View
        style={{
          paddingHorizontal: 16,
          paddingTop: 8,
          borderTopWidth: 1,
          borderTopColor: "rgba(255,255,255,0.08)",
          zIndex: 100,
        }}
      >
        <EvidencePicker
          evidences={scenario.evidences}
          selectedId={selectedEvidence}
          onSelect={setSelectedEvidence}
        />
      </View>

      {/* Input bar */}
      <View
        style={{
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: insets.bottom + 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        }}
      >
        <TextInput
          value={textInput}
          onChangeText={setTextInput}
          placeholder="Sorunuzu yazın..."
          placeholderTextColor="#666"
          editable={!isProcessing && !isRecording}
          onSubmitEditing={handleSendText}
          returnKeyType="send"
          style={{
            flex: 1,
            height: 44,
            backgroundColor: "rgba(255,255,255,0.08)",
            borderRadius: 22,
            paddingHorizontal: 16,
            color: "white",
            fontSize: 14,
          }}
        />
        {textInput.trim() ? (
          <Pressable
            onPress={handleSendText}
            disabled={isProcessing}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: isProcessing ? "#555" : "#6366f1",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons name="send" size={18} color="white" />
          </Pressable>
        ) : (
          <Pressable
            onPress={toggleRecording}
            disabled={isProcessing}
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: isRecording
                ? "#ef4444"
                : isProcessing
                  ? "#555"
                  : "#6366f1",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name={isRecording ? "stop" : "mic"}
              size={20}
              color="white"
            />
          </Pressable>
        )}
      </View>
    </View>
  );
}
