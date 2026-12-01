"use client";

import { NARRATOR_ASSETS, type NarratorCue } from "@/lib/narrator-assets";

export class NarratorAudioManager {
  private currentAudio: HTMLAudioElement | null = null;
  private prepared = false;

  async prepare() {
    const sample = new Audio(NARRATOR_ASSETS.roleReveal[0]);
    sample.preload = "auto";
    sample.muted = true;
    try {
      await sample.play();
      sample.pause();
      sample.currentTime = 0;
      this.prepared = true;
    } catch {
      this.prepared = true;
    }
  }

  play(cue: NarratorCue) {
    if (!this.prepared) return;
    this.stop();
    const files = NARRATOR_ASSETS[cue];
    const file = files[Math.floor(Math.random() * files.length)];
    const audio = new Audio(file);
    this.currentAudio = audio;
    audio.preload = "auto";
    audio.onended = () => {
      if (this.currentAudio === audio) this.currentAudio = null;
    };
    audio.onerror = () => {
      if (this.currentAudio === audio) this.currentAudio = null;
    };
    void audio.play().catch(() => {
      if (this.currentAudio === audio) this.currentAudio = null;
    });
  }

  stop() {
    if (!this.currentAudio) return;
    this.currentAudio.pause();
    this.currentAudio.currentTime = 0;
    this.currentAudio = null;
  }
}
