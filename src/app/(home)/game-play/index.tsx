import { Ionicons } from "@expo/vector-icons";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Surface } from "heroui-native";
import React from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "../../../components/app-text";
import type { UsageVariant } from "../../../components/component-presentation/types";
import { UsageVariantFlatList } from "../../../components/component-presentation/usage-variant-flatlist";
import { GameLoading } from "../../../components/game-loading";
import { setGameData } from "../../../services/game-store";
import {
  generateGameScenario,
  generateImage,
  generateImageEdit,
  generateTTS,
  NARRATOR_VOICE,
  SUSPECT_VOICES,
  type GameScenario,
} from "../../../services/wiro";

const angryImage = require("../../../../assets/angry.jpg");
const congratsSound = require("../../../../assets/congrats.mp3");
const failSound = require("../../../../assets/fail.mp3");

// ── Types ────────────────────────────────────────────────────────────────────

interface SceneAssets {
  imageUrl: string;
  audioUrl: string;
}

interface EvidenceAssets {
  images: Record<string, string>;
}

interface SuspectAssets {
  images: Record<string, string>;
  audio: Record<string, string>;
}

// ── Step 1: Scene ────────────────────────────────────────────────────────────

const SceneStep = ({
  scenario,
  assets,
}: {
  scenario: GameScenario;
  assets: SceneAssets;
}) => {
  const player = useAudioPlayer({ uri: assets.audioUrl });
  const insets = useSafeAreaInsets();
  const [isExamining, setIsExamining] = React.useState(false);

  React.useEffect(() => {
    player.play();
  }, [player]);

  return (
    <View className="flex-1 bg-black">
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => isExamining && setIsExamining(false)}
      >
        <Image
          source={{ uri: assets.imageUrl }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
        />
      </Pressable>

      {!isExamining && (
        <View
          className="flex-1 justify-end"
          style={{ backgroundColor: "rgba(0,0,0,0.55)" }}
          pointerEvents="box-none"
        >
          <View
            className="px-6 gap-3"
            style={{ paddingBottom: insets.bottom + 80 }}
          >
            <AppText className="text-white/50 text-xs uppercase tracking-widest">
              Olay Yeri
            </AppText>
            <AppText className="text-white text-2xl font-bold">
              {scenario.scenarioDetails.victimName}
            </AppText>
            <AppText className="text-white/80 text-sm leading-5">
              {scenario.scene.narratorText}
            </AppText>
            <Pressable
              onPress={() => setIsExamining(true)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                backgroundColor: "rgba(255,255,255,0.15)",
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 12,
                alignSelf: "flex-start",
                marginTop: 4,
              }}
            >
              <Ionicons
                name="search"
                size={18}
                color="white"
              />
              <AppText className="text-white text-sm font-medium">
                Görseli İncele
              </AppText>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
};

// ── Step 2: Evidence ─────────────────────────────────────────────────────────

const EvidenceStep = ({
  scenario,
  assets,
}: {
  scenario: GameScenario;
  assets: EvidenceAssets;
}) => {
  const insets = useSafeAreaInsets();

  return (
    <View className="flex-1">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 80,
          gap: 16,
        }}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
      >
        <AppText className="text-2xl font-bold text-center">Kanıtlar</AppText>
        <AppText className="text-sm text-muted text-center mb-2">
          Olay yerinde bulunan kanıtları inceleyin
        </AppText>
        {scenario.evidences.map((evidence) => (
          <Surface key={evidence.id} className="overflow-hidden rounded-2xl">
            <Image
              source={{ uri: assets.images[evidence.id] }}
              style={{ width: "100%", height: 180, borderRadius: 16 }}
              contentFit="cover"
            />
            <View className="p-4 gap-1">
              <AppText className="text-base font-bold">
                {evidence.name}
              </AppText>
              <AppText className="text-sm text-muted leading-5">
                {evidence.detailText}
              </AppText>
            </View>
          </Surface>
        ))}
      </ScrollView>
    </View>
  );
};

// ── Step 3: Suspects ─────────────────────────────────────────────────────────

const SuspectCard = ({
  suspect,
  imageUrl,
  audioUrl,
  onInterrogate,
  onAccuse,
}: {
  suspect: GameScenario["suspects"][number];
  imageUrl: string;
  audioUrl: string;
  onInterrogate: () => void;
  onAccuse: () => void;
}) => {
  const player = useAudioPlayer({ uri: audioUrl });
  const status = useAudioPlayerStatus(player);

  const togglePlay = () => {
    if (status.playing) {
      player.pause();
    } else {
      player.seekTo(0);
      player.play();
    }
  };

  return (
    <Surface className="overflow-hidden rounded-2xl">
      <View className="flex-row">
        <Image
          source={{ uri: imageUrl }}
          style={{ width: 110, height: 160 }}
          contentFit="cover"
        />
        <View className="flex-1 p-3 gap-1 justify-center">
          <AppText className="text-base font-bold">{suspect.name}</AppText>
          <AppText className="text-xs text-muted">
            {suspect.relationship}
          </AppText>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            <Pressable
              onPress={togglePlay}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                backgroundColor: "rgba(100,100,255,0.15)",
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 10,
              }}
            >
              <Ionicons
                name={status.playing ? "pause" : "play"}
                size={14}
                color="#818cf8"
              />
              <AppText className="text-sm" style={{ color: "#818cf8" }}>
                {status.playing ? "Durdur" : "Dinle"}
              </AppText>
            </Pressable>
            <Pressable
              onPress={onInterrogate}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                backgroundColor: "rgba(239,68,68,0.15)",
                paddingHorizontal: 12,
                paddingVertical: 8,
                borderRadius: 10,
              }}
            >
              <Ionicons name="chatbubble-ellipses" size={14} color="#ef4444" />
              <AppText className="text-sm" style={{ color: "#ef4444" }}>
                Sorgula
              </AppText>
            </Pressable>
          </View>
          <Pressable
            onPress={onAccuse}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              backgroundColor: "rgba(251,191,36,0.15)",
              paddingHorizontal: 12,
              paddingVertical: 10,
              borderRadius: 10,
              marginTop: 6,
            }}
          >
            <Ionicons name="hand-left" size={14} color="#f59e0b" />
            <AppText className="text-sm font-bold" style={{ color: "#f59e0b" }}>
              Suçlu Bu!
            </AppText>
          </Pressable>
        </View>
      </View>
    </Surface>
  );
};

const SuspectsStep = ({
  scenario,
  assets,
  onInterrogate,
  onAccuse,
}: {
  scenario: GameScenario;
  assets: SuspectAssets;
  onInterrogate: (suspectId: string) => void;
  onAccuse: (suspectId: string) => void;
}) => {
  const insets = useSafeAreaInsets();

  return (
    <View className="flex-1">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 80,
          gap: 16,
        }}
        showsVerticalScrollIndicator={false}
        nestedScrollEnabled
      >
        <AppText className="text-2xl font-bold text-center">
          Şüpheliler
        </AppText>
        <AppText className="text-sm text-muted text-center mb-2">
          Her birinin ifadesini dinleyin ve sorgulayın
        </AppText>
        {scenario.suspects.map((suspect) => (
          <SuspectCard
            key={suspect.id}
            suspect={suspect}
            imageUrl={assets.images[suspect.id]}
            audioUrl={assets.audio[suspect.id]}
            onInterrogate={() => onInterrogate(suspect.id)}
            onAccuse={() => onAccuse(suspect.id)}
          />
        ))}
      </ScrollView>
    </View>
  );
};

// ── Step 4: Verdict ──────────────────────────────────────────────────────────

interface VerdictData {
  isCorrect: boolean;
  imageSource: { uri: string } | number;
  text: string;
  audioSource: any;
}

const VerdictStep = ({ verdict }: { verdict: VerdictData }) => {
  const player = useAudioPlayer(verdict.audioSource);
  const insets = useSafeAreaInsets();

  React.useEffect(() => {
    player.play();
  }, [player]);

  return (
    <View className="flex-1 bg-black">
      <Image
        source={verdict.imageSource}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
      />
      <View
        className="flex-1 justify-end"
        style={{ backgroundColor: "rgba(0,0,0,0.6)" }}
      >
        <View
          className="px-6 gap-4"
          style={{ paddingBottom: insets.bottom + 80 }}
        >
          <AppText
            className="text-3xl font-bold text-center"
            style={{ color: verdict.isCorrect ? "#22c55e" : "#ef4444" }}
          >
            {verdict.isCorrect ? "Tebrikler Dedektif!" : "Yanlış Kişi!"}
          </AppText>
          <AppText className="text-white/90 text-sm leading-6 text-center">
            {verdict.text}
          </AppText>
        </View>
      </View>
    </View>
  );
};

// ── Main Screen ──────────────────────────────────────────────────────────────

export default function GamePlayScreen() {
  const router = useRouter();
  const [scenario, setScenario] = React.useState<GameScenario | null>(null);
  const [sceneAssets, setSceneAssets] = React.useState<SceneAssets | null>(
    null,
  );
  const [evidenceAssets, setEvidenceAssets] =
    React.useState<EvidenceAssets | null>(null);
  const [suspectAssets, setSuspectAssets] =
    React.useState<SuspectAssets | null>(null);
  const [verdict, setVerdict] = React.useState<VerdictData | null>(null);
  const [verdictLoading, setVerdictLoading] = React.useState(false);
  const [taskStatus, setTaskStatus] = React.useState("idle");
  const [error, setError] = React.useState<string | null>(null);
  const listRef = React.useRef<FlatList<UsageVariant>>(null as any);

  React.useEffect(() => {
    let cancelled = false;

    async function loadGame() {
      setTaskStatus("Senaryo oluşturuluyor...");
      setError(null);

      const result = await generateGameScenario((status) => {
        if (!cancelled) setTaskStatus(`Senaryo: ${status}`);
      });

      if (cancelled) return;
      setScenario(result);
      setTaskStatus("Görseller ve sesler oluşturuluyor...");

      const style = result.scenarioDetails.globalStylePrompt;

      // Fire ALL 11 requests in parallel
      const sceneImageP = generateImage(
        `${result.scene.sceneImagePrompt} ${style}`,
      );
      const narratorAudioP = generateTTS(
        result.scene.narratorText,
        NARRATOR_VOICE,
      );

      const evidenceImagePs = result.evidences.map((e) =>
        generateImage(`${e.imagePrompt} ${style}`),
      );

      const suspectImagePs = result.suspects.map((s) =>
        generateImage(`${s.avatarImagePrompt} ${style}`),
      );
      const suspectAudioPs = result.suspects.map((s, i) =>
        generateTTS(
          s.initialTestimony,
          SUSPECT_VOICES[i % SUSPECT_VOICES.length],
        ),
      );

      // Step 1 ready: scene image + narrator audio
      Promise.all([sceneImageP, narratorAudioP]).then(([img, aud]) => {
        if (!cancelled) {
          setSceneAssets({ imageUrl: img, audioUrl: aud });
          console.log("[GamePlay] Step 1 ready: Scene");
        }
      });

      // Step 2 ready: evidence images
      Promise.all(evidenceImagePs).then((imgs) => {
        if (!cancelled) {
          const map: Record<string, string> = {};
          result.evidences.forEach((e, i) => {
            map[e.id] = imgs[i];
          });
          setEvidenceAssets({ images: map });
          console.log("[GamePlay] Step 2 ready: Evidences");
        }
      });

      // Step 3 ready: suspect images + audio
      Promise.all([
        Promise.all(suspectImagePs),
        Promise.all(suspectAudioPs),
      ]).then(([imgs, auds]) => {
        if (!cancelled) {
          const imgMap: Record<string, string> = {};
          const audMap: Record<string, string> = {};
          result.suspects.forEach((s, i) => {
            imgMap[s.id] = imgs[i];
            audMap[s.id] = auds[i];
          });
          setSuspectAssets({ images: imgMap, audio: audMap });
          const voiceMap: Record<string, string> = {};
          result.suspects.forEach((s, i) => {
            voiceMap[s.id] = SUSPECT_VOICES[i % SUSPECT_VOICES.length];
          });
          setGameData({
            scenario: result,
            suspectImages: imgMap,
            suspectAudio: audMap,
            suspectVoices: voiceMap,
          });
          console.log("[GamePlay] Step 3 ready: Suspects");
        }
      });

      // Wait for everything to settle
      await Promise.all([
        sceneImageP,
        narratorAudioP,
        ...evidenceImagePs,
        ...suspectImagePs,
        ...suspectAudioPs,
      ]);

      if (!cancelled) setTaskStatus("done");
    }

    loadGame().catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : "Bilinmeyen hata");
        setTaskStatus("error");
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  // Build steps progressively (Strictly in order)
  const isStep1Ready = !!(scenario && sceneAssets);
  const isStep2Ready = isStep1Ready && !!evidenceAssets;
  const isStep3Ready = isStep2Ready && !!suspectAssets;

  const handleInterrogate = React.useCallback(
    (suspectId: string) => {
      router.push({
        pathname: "/(home)/game-play/interrogation",
        params: { suspectId },
      });
    },
    [router],
  );

  const handleAccuse = React.useCallback(
    async (suspectId: string) => {
      if (!scenario || !suspectAssets) return;

      const isCorrect = scenario.theTruth.killerId === suspectId;
      const suspect = scenario.suspects.find((s) => s.id === suspectId);
      if (!suspect) return;

      if (isCorrect) {
        setVerdictLoading(true);
        try {
          const arrestPrompt = `A medium shot of ${suspect.name} with a defeated, somber expression, being led away by an unseen police officer whose hand is firmly on his shoulder. His hands are cuffed behind his back with metal handcuffs. He is outside in a rain-slicked city alleyway, near the open door of a flashing police cruiser. Harsh light from the car's emergency lights illuminates the side of his face. Dramatic shadows, no text, no letters, no words, no watermarks, no typography.`;
          const arrestImageUrl = await generateImageEdit(
            suspectAssets.images[suspectId],
            arrestPrompt,
          );
          setVerdict({
            isCorrect: true,
            imageSource: { uri: arrestImageUrl },
            text: scenario.theTruth.successEndingText,
            audioSource: congratsSound,
          });
        } catch {
          setVerdict({
            isCorrect: true,
            imageSource: { uri: suspectAssets.images[suspectId] },
            text: scenario.theTruth.successEndingText,
            audioSource: congratsSound,
          });
        }
        setVerdictLoading(false);
        setTimeout(() => {
          listRef.current?.scrollToEnd({ animated: true });
        }, 100);
      } else {
        setVerdict({
          isCorrect: false,
          imageSource: angryImage,
          text: scenario.theTruth.failureEndingText,
          audioSource: failSound,
        });
        setTimeout(() => {
          listRef.current?.scrollToEnd({ animated: true });
        }, 100);
      }
    },
    [scenario, suspectAssets],
  );

  const steps: UsageVariant[] = [];

  if (isStep1Ready) {
    steps.push({
      value: "scene",
      label: "Olay Yeri",
      content: <SceneStep scenario={scenario!} assets={sceneAssets!} />,
    });
  }

  if (isStep2Ready) {
    steps.push({
      value: "evidences",
      label: "Kanıtlar",
      content: <EvidenceStep scenario={scenario!} assets={evidenceAssets!} />,
    });
  }

  if (isStep3Ready) {
    steps.push({
      value: "suspects",
      label: "Şüpheliler",
      content: (
        <SuspectsStep
          scenario={scenario!}
          assets={suspectAssets!}
          onInterrogate={handleInterrogate}
          onAccuse={handleAccuse}
        />
      ),
    });
  }

  if (verdict) {
    steps.push({
      value: "verdict",
      label: verdict.isCorrect ? "Çözüldü!" : "Başarısız",
      content: <VerdictStep verdict={verdict} />,
    });
  }

  if (taskStatus === "error") {
    return (
      <View className="flex-1 items-center justify-center px-5 bg-black">
        <AppText className="text-danger text-center text-lg">
          Senaryo yüklenemedi
        </AppText>
        <AppText className="text-muted text-center text-sm mt-2">
          {error}
        </AppText>
      </View>
    );
  }

  // Loading screen blocking only if step 1 is not yet ready.
  // We still show loading overlay if verdict is generating
  if (!isStep1Ready) {
    return (
      <GameLoading
        status={taskStatus}
      />
    );
  }

  return (
    <View className="flex-1">
      <UsageVariantFlatList data={steps} listRef={listRef} />
      {verdictLoading && (
        <View style={[StyleSheet.absoluteFill, { zIndex: 50, backgroundColor: "rgba(0,0,0,0.8)" }]}>
          <GameLoading status="Tutuklama görseli oluşturuluyor..." />
        </View>
      )}
    </View>
  );
}
