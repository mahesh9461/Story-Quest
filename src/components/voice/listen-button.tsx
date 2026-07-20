"use client";

import * as React from "react";
import { Loader2, Square, Volume2 } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useVoiceMode } from "@/components/voice/voice-mode-provider";

/**
 * Uses the shared VoiceMode TTS stack so "stop" / barge-in from hands-free
 * mode can pause Listen-button audio (not a separate orphan Audio element).
 */
export function ListenButton({
  text,
  label = "Listen",
  className,
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const { speak, stopSpeaking, speaking } = useVoiceMode();
  const [loading, setLoading] = React.useState(false);

  if (!text.trim()) return null;

  const active = speaking || loading;

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={() => {
        if (active) {
          stopSpeaking();
          setLoading(false);
          return;
        }
        setLoading(true);
        void speak(text).finally(() => setLoading(false));
      }}
      className={cn("gap-2 rounded-full", className)}
      aria-label={active ? "Stop narration" : "Listen to this summary"}
    >
      {loading ? (
        <Loader2 className="size-4 animate-spin" />
      ) : speaking ? (
        <Square className="size-4" />
      ) : (
        <Volume2 className="size-4" />
      )}
      {loading ? "Loading…" : speaking ? "Stop" : label}
    </Button>
  );
}
