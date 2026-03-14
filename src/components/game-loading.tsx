import { useAudioPlayer } from "expo-audio";
import { useVideoPlayer, VideoView } from "expo-video";
import React from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "./app-text";

const loadingVideo = require("../../assets/loading.mp4");
const loadingMusic = require("../../assets/loading.mp3");

export const GameLoading = ({ status }: { status?: string }) => {
  const audioPlayer = useAudioPlayer(loadingMusic);
  const videoPlayer = useVideoPlayer(loadingVideo, (player) => {
    player.loop = true;
    player.muted = true;
    player.play();
  });

  React.useEffect(() => {
    audioPlayer.loop = true;
    audioPlayer.play();
    return () => {
      try {
        audioPlayer.pause();
      } catch {
        // player already released by hook
      }
    };
  }, [audioPlayer]);

  return (
    <View className="flex-1 bg-black items-center justify-center">
      <VideoView
        player={videoPlayer}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
      />
      <View
        style={{
          position: "absolute",
          bottom: 100,
          left: 0,
          right: 0,
          alignItems: "center",
        }}
      >
        {status && (
          <AppText className="text-white/60 text-sm">{status}</AppText>
        )}
      </View>
    </View>
  );
};
