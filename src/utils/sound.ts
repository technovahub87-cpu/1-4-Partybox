const SOUND_STORAGE_KEY = 'partybox_sound_enabled';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled: boolean = true;
  private listenersAttached = false;

  constructor() {
    try {
      const saved = localStorage.getItem(SOUND_STORAGE_KEY);
      if (saved !== null) {
        this.enabled = saved === 'true';
      }
    } catch {
      this.enabled = true;
    }
    this.attachUnlockListeners();
  }

  private attachUnlockListeners() {
    if (typeof window === 'undefined' || this.listenersAttached) return;
    this.listenersAttached = true;

    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    };

    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    return this.ctx;
  }

  private getContext(): AudioContext | null {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  public unlockNow(): void {
    this.getContext();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): boolean {
    this.enabled = next;
    try {
      localStorage.setItem(SOUND_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors in restricted iframes
    }
    if (next) {
      this.getContext();
      this.playBootChime();
    }
    return this.enabled;
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    volume: number = 0.14,
    delay: number = 0,
    slideTo?: number
  ) {
    if (!this.enabled) return;
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freq), now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playClick() {
    this.playTone(540, 0.065, 'triangle', 0.12, 0, 720);
  }

  public playBack() {
    this.playTone(420, 0.08, 'triangle', 0.1, 0, 260);
  }

  public playSelectPlayer(count: number) {
    const baseNotes = [392, 493.88, 587.33, 783.99];
    const limit = Math.max(1, Math.min(4, count));
    for (let i = 0; i < limit; i++) {
      this.playTone(baseNotes[i], 0.11, 'triangle', 0.12, i * 0.055);
    }
  }

  public playStartGame() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone(freq, 0.14, 'square', 0.075, idx * 0.06);
    });
  }

  public playBootChime() {
    const chord = [440, 554.37, 659.25, 880];
    chord.forEach((freq, idx) => {
      this.playTone(freq, 0.22, 'sine', 0.1, idx * 0.05);
    });
  }

  public playLocked() {
    this.playTone(220, 0.09, 'sawtooth', 0.06, 0, 180);
    this.playTone(175, 0.12, 'sawtooth', 0.055, 0.085, 145);
  }

  public playTrophy() {
    const fanfare = [587.33, 739.99, 880, 1174.66];
    fanfare.forEach((freq, idx) => {
      this.playTone(freq, 0.18, 'triangle', 0.11, idx * 0.07);
    });
  }

  public playCornerPing(playerId: 1 | 2 | 3 | 4) {
    const pitchMap: Record<1 | 2 | 3 | 4, number> = {
      1: 523.25,
      2: 659.25,
      3: 783.99,
      4: 1046.5,
    };
    this.playTone(pitchMap[playerId], 0.11, 'triangle', 0.12, 0, pitchMap[playerId] * 1.12);
  }

  public playRouletteTick(step: number) {
    const freq = 420 + (step % 6) * 55;
    this.playTone(freq, 0.055, 'triangle', 0.09);
  }

  public playSurpriseWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, idx) => {
      this.playTone(freq, 0.15, 'triangle', 0.11, idx * 0.055);
    });
  }

  public playClash(intensity = 1) {
    const base = 140 + Math.min(1.5, intensity) * 80;
    this.playTone(base, 0.12, 'sawtooth', 0.1, 0, 58);
    this.playTone(base * 2.4, 0.08, 'triangle', 0.08, 0.01, base * 0.8);
  }

  public playDash() {
    this.playTone(260, 0.14, 'triangle', 0.1, 0, 620);
  }

  public playPowerUp() {
    this.playTone(523.25, 0.09, 'triangle', 0.11, 0, 783.99);
    this.playTone(783.99, 0.14, 'triangle', 0.11, 0.06, 1174.66);
  }

  public playEliminate() {
    this.playTone(280, 0.28, 'sawtooth', 0.12, 0, 55);
    this.playTone(180, 0.34, 'square', 0.07, 0.04, 42);
  }

  public playSplash() {
    this.playTone(340, 0.09, 'sine', 0.12, 0, 680);
    this.playTone(520, 0.11, 'triangle', 0.08, 0.02, 290);
  }

  public playPull(boost = false) {
    this.playTone(boost ? 240 : 175, 0.07, 'triangle', boost ? 0.12 : 0.08, 0, boost ? 420 : 250);
  }

  public playChomp() {
    this.playTone(310, 0.06, 'triangle', 0.1, 0, 150);
  }

  public playBombHit() {
    this.playTone(135, 0.24, 'sawtooth', 0.13, 0, 40);
    this.playTone(95, 0.28, 'square', 0.09, 0.03, 35);
  }

  public playOrbEat(tier: 'pearl' | 'gold' | 'mega' = 'pearl') {
    if (tier === 'mega') {
      [587.33, 783.99, 1046.5, 1318.51].forEach((f, i) =>
        this.playTone(f, 0.12, 'triangle', 0.11, i * 0.04)
      );
    } else if (tier === 'gold') {
      this.playTone(659.25, 0.09, 'triangle', 0.11, 0);
      this.playTone(987.77, 0.12, 'triangle', 0.11, 0.05);
    } else {
      this.playTone(587.33, 0.09, 'sine', 0.1, 0, 880);
    }
  }

  public playKnifeThud() {
    this.playTone(180, 0.08, 'triangle', 0.14, 0, 85);
    this.playTone(420, 0.05, 'sine', 0.07, 0.01, 240);
  }

  public playKnifeClang() {
    this.playTone(880, 0.16, 'square', 0.08, 0, 520);
    this.playTone(1240, 0.18, 'triangle', 0.1, 0.01, 740);
  }

  public playCannonFire() {
    this.playTone(210, 0.13, 'sawtooth', 0.12, 0, 62);
    this.playTone(440, 0.07, 'triangle', 0.07, 0, 140);
  }

  public playEngineBoost() {
    this.playTone(150, 0.18, 'sawtooth', 0.08, 0, 340);
  }

  public playLapComplete() {
    this.playTone(587.33, 0.08, 'triangle', 0.1, 0);
    this.playTone(880, 0.14, 'triangle', 0.12, 0.07);
  }

  public playCountdownTick(go = false) {
    if (go) {
      this.playTone(880, 0.22, 'triangle', 0.13, 0, 1046.5);
    } else {
      this.playTone(440, 0.1, 'triangle', 0.1, 0);
    }
  }

  public playVictory() {
    const melody = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const delays = [0, 0.09, 0.18, 0.27, 0.42, 0.52];
    melody.forEach((freq, i) => {
      this.playTone(freq, i === melody.length - 1 ? 0.36 : 0.12, 'triangle', 0.12, delays[i]);
    });
  }

  public playPuckHit(intensity = 1) {
    const pitch = 240 + Math.min(1.5, intensity) * 160;
    this.playTone(pitch, 0.065, 'triangle', 0.12, 0, pitch * 0.6);
    this.playTone(pitch * 2.1, 0.04, 'sine', 0.06, 0);
  }

  public playGoalHorn() {
    this.playTone(220, 0.35, 'sawtooth', 0.09, 0, 210);
    this.playTone(277.18, 0.35, 'sawtooth', 0.08, 0.02, 270);
    this.playTone(440, 0.28, 'triangle', 0.1, 0.14, 587.33);
  }

  public playBowRelease() {
    this.playTone(380, 0.09, 'triangle', 0.1, 0, 170);
    this.playTone(740, 0.07, 'sine', 0.06, 0.01, 420);
  }

  public playBullseye(ring = 5) {
    if (ring >= 5) {
      this.playTone(783.99, 0.1, 'triangle', 0.11, 0);
      this.playTone(1046.5, 0.18, 'triangle', 0.12, 0.06);
    } else {
      const f = 380 + ring * 80;
      this.playTone(f, 0.09, 'triangle', 0.1, 0, f * 1.15);
    }
  }

  public playSoccerKick() {
    this.playTone(165, 0.11, 'sine', 0.16, 0, 58);
    this.playTone(320, 0.06, 'triangle', 0.07, 0, 130);
  }

  public playKeeperSave() {
    this.playTone(210, 0.14, 'sawtooth', 0.08, 0, 110);
    this.playTone(145, 0.16, 'triangle', 0.1, 0.04, 85);
  }

  public playCardFlip() {
    this.playTone(480, 0.06, 'sine', 0.09, 0, 690);
  }

  public playCardMatch(combo = 1) {
    const base = 523.25 * Math.pow(1.08, Math.min(5, combo - 1));
    this.playTone(base, 0.1, 'triangle', 0.11, 0);
    this.playTone(base * 1.25, 0.14, 'triangle', 0.11, 0.06);
  }

  public playCardMismatch() {
    this.playTone(260, 0.1, 'triangle', 0.09, 0, 195);
    this.playTone(195, 0.14, 'triangle', 0.08, 0.08, 150);
  }

  public playFruitSlice(golden = false) {
    if (golden) {
      [587.33, 783.99, 1046.5, 1318.51].forEach((f, idx) =>
        this.playTone(f, 0.11, 'triangle', 0.11, idx * 0.035)
      );
    } else {
      this.playTone(460, 0.08, 'triangle', 0.11, 0, 920);
      this.playTone(680, 0.09, 'sine', 0.08, 0.02, 420);
    }
  }

  public playFruitHazard() {
    this.playTone(210, 0.16, 'sawtooth', 0.1, 0, 90);
    this.playTone(145, 0.18, 'square', 0.07, 0.03, 68);
  }

  public playRaceSteady() {
    this.playTone(392, 0.12, 'triangle', 0.09, 0);
  }

  public playRaceGo() {
    this.playTone(880, 0.16, 'square', 0.08, 0, 1174.66);
    this.playTone(1046.5, 0.24, 'triangle', 0.13, 0.02, 1318.51);
  }

  public playFalseStart() {
    this.playTone(180, 0.18, 'sawtooth', 0.11, 0, 120);
    this.playTone(140, 0.22, 'sawtooth', 0.1, 0.09, 95);
  }

  public playDiceRoll() {
    const pitches = [340, 480, 390, 560, 430];
    pitches.forEach((p, idx) => {
      this.playTone(p, 0.045, 'triangle', 0.08, idx * 0.045, p * 0.8);
    });
  }

  public playDiceLock(selected = true) {
    this.playTone(selected ? 640 : 420, 0.07, 'sine', 0.1, 0, selected ? 860 : 310);
  }

  public playBankPoints() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) =>
      this.playTone(f, 0.14, 'triangle', 0.11, idx * 0.05)
    );
  }

  public playFarkleBust() {
    [293.66, 246.94, 196, 146.83].forEach((f, idx) =>
      this.playTone(f, 0.15, 'sawtooth', 0.09, idx * 0.065)
    );
  }

  public playTripleMatch(streak = 1) {
    const mult = Math.pow(1.07, Math.min(6, Math.max(0, streak - 1)));
    this.playTone(523.25 * mult, 0.1, 'triangle', 0.11, 0);
    this.playTone(659.25 * mult, 0.11, 'triangle', 0.11, 0.05);
    this.playTone(987.77 * mult, 0.16, 'triangle', 0.12, 0.1);
  }

  public playClueReveal() {
    this.playTone(587.33, 0.08, 'sine', 0.09, 0, 740);
  }

  public playBuzzCorrect() {
    this.playTone(523.25, 0.09, 'triangle', 0.12, 0);
    this.playTone(659.25, 0.1, 'triangle', 0.12, 0.05);
    this.playTone(1046.5, 0.16, 'triangle', 0.13, 0.1);
  }

  public playBuzzWrong() {
    this.playTone(210, 0.14, 'sawtooth', 0.09, 0, 150);
    this.playTone(165, 0.18, 'sawtooth', 0.08, 0.08, 120);
  }

  public playGolfSwing() {
    this.playTone(320, 0.08, 'triangle', 0.12, 0, 140);
    this.playTone(680, 0.05, 'sine', 0.08, 0.01, 980);
  }

  public playGolfCup() {
    this.playTone(440, 0.07, 'sine', 0.12, 0, 520);
    this.playTone(880, 0.12, 'triangle', 0.13, 0.07);
    this.playTone(1174.66, 0.2, 'triangle', 0.12, 0.14);
  }

  public playDiscThrow() {
    this.playTone(410, 0.11, 'sine', 0.1, 0, 760);
    this.playTone(620, 0.08, 'triangle', 0.07, 0.02, 340);
  }

  public playTargetSmash(bullseye = false) {
    if (bullseye) {
      this.playTone(783.99, 0.09, 'triangle', 0.13, 0);
      this.playTone(1046.5, 0.14, 'triangle', 0.14, 0.05);
      this.playTone(1318.51, 0.18, 'sine', 0.11, 0.1);
    } else {
      this.playTone(340, 0.08, 'triangle', 0.12, 0, 180);
      this.playTone(540, 0.06, 'sine', 0.08, 0.01, 410);
    }
  }

  public playTileCrack() {
    this.playTone(320, 0.07, 'sawtooth', 0.09, 0, 145);
    this.playTone(190, 0.09, 'triangle', 0.1, 0.02, 95);
  }

  public playHazardWarn() {
    this.playTone(620, 0.08, 'triangle', 0.09, 0, 780);
  }

  public playSpotMatch(streak = 1) {
    const mult = Math.pow(1.06, Math.min(5, Math.max(0, streak - 1)));
    this.playTone(587.33 * mult, 0.09, 'triangle', 0.12, 0);
    this.playTone(880 * mult, 0.13, 'triangle', 0.13, 0.05);
    this.playTone(1174.66 * mult, 0.16, 'sine', 0.1, 0.1);
  }

  public playBumperSmash(heavy = false) {
    const base = heavy ? 190 : 155;
    this.playTone(base, 0.13, 'sawtooth', heavy ? 0.14 : 0.1, 0, 56);
    this.playTone(base * 2.5, 0.07, 'triangle', 0.09, 0, base * 0.9);
  }

  public playPizzaOrder() {
    this.playTone(523.25, 0.09, 'sine', 0.1, 0);
    this.playTone(659.25, 0.09, 'sine', 0.1, 0.07);
    this.playTone(783.99, 0.14, 'triangle', 0.11, 0.14);
  }

  public playPizzaSlice(perfect = false) {
    if (perfect) {
      [587.33, 739.99, 880, 1174.66].forEach((f, idx) =>
        this.playTone(f, 0.12, 'triangle', 0.12, idx * 0.045)
      );
    } else {
      this.playTone(480, 0.08, 'triangle', 0.11, 0, 660);
    }
  }

  public playPingPongBounce() {
    this.playTone(960, 0.055, 'sine', 0.1, 0, 620);
  }

  public playCupSplash(bounceBonus = false) {
    this.playTone(420, 0.08, 'sine', 0.12, 0, 840);
    this.playTone(680, 0.11, 'triangle', 0.11, 0.04, 340);
    if (bounceBonus) {
      this.playTone(1046.5, 0.15, 'triangle', 0.12, 0.08, 1318.51);
    }
  }

  public playWheelieRev() {
    this.playTone(145, 0.1, 'sawtooth', 0.06, 0, 220);
  }

  public playBikeCrash() {
    this.playTone(165, 0.22, 'sawtooth', 0.12, 0, 52);
    this.playTone(110, 0.26, 'square', 0.08, 0.03, 44);
  }

  public playCritterDrop(perfect = false) {
    if (perfect) {
      this.playTone(587.33, 0.09, 'triangle', 0.12, 0);
      this.playTone(880, 0.13, 'triangle', 0.12, 0.05);
      this.playTone(1174.66, 0.16, 'sine', 0.1, 0.09);
    } else {
      this.playTone(330, 0.08, 'sine', 0.11, 0, 210);
      this.playTone(440, 0.06, 'triangle', 0.07, 0.02, 290);
    }
  }

  public playTowerTopple() {
    [340, 260, 190, 120].forEach((f, idx) =>
      this.playTone(f, 0.14, 'sawtooth', 0.09, idx * 0.055, f * 0.7)
    );
  }

  public playSwish(moneyball = false) {
    this.playTone(740, 0.09, 'sine', 0.11, 0, 1180);
    this.playTone(1046.5, 0.14, 'triangle', 0.12, 0.04, 1318.51);
    if (moneyball) {
      this.playTone(1567.98, 0.18, 'triangle', 0.11, 0.09);
    }
  }

  public playRimBounce() {
    this.playTone(290, 0.08, 'triangle', 0.12, 0, 170);
    this.playTone(520, 0.05, 'sine', 0.07, 0.01, 340);
  }

  public playGravityFlip(up = true) {
    this.playTone(up ? 280 : 540, 0.09, 'triangle', 0.11, 0, up ? 660 : 240);
    this.playTone(up ? 420 : 320, 0.06, 'sine', 0.07, 0.02, up ? 880 : 180);
  }

  public playNavalCannon() {
    this.playTone(135, 0.16, 'sawtooth', 0.12, 0, 48);
    this.playTone(260, 0.09, 'triangle', 0.08, 0, 95);
  }

  public playWaterGeyser() {
    this.playTone(280, 0.12, 'sine', 0.1, 0, 620);
    this.playTone(460, 0.14, 'triangle', 0.08, 0.04, 180);
  }

  public playShipExplosion() {
    this.playTone(120, 0.25, 'sawtooth', 0.13, 0, 38);
    this.playTone(190, 0.18, 'square', 0.08, 0.02, 55);
    this.playTone(620, 0.12, 'triangle', 0.08, 0.05, 220);
  }

  public playDartThrow() {
    this.playTone(520, 0.05, 'sine', 0.09, 0, 880);
  }

  public playDartHit(tier: 'single' | 'double' | 'triple' | 'bull' = 'single') {
    if (tier === 'bull') {
      [783.99, 1046.5, 1318.51].forEach((f, i) =>
        this.playTone(f, 0.14, 'triangle', 0.12, i * 0.04)
      );
    } else if (tier === 'triple' || tier === 'double') {
      this.playTone(tier === 'triple' ? 660 : 540, 0.09, 'triangle', 0.11, 0);
      this.playTone(tier === 'triple' ? 990 : 760, 0.12, 'triangle', 0.11, 0.045);
    } else {
      this.playTone(240, 0.06, 'triangle', 0.11, 0, 120);
    }
  }

  public playWrestleSlam(heavy = false) {
    this.playTone(heavy ? 115 : 155, 0.16, 'sawtooth', heavy ? 0.14 : 0.11, 0, 42);
    this.playTone(heavy ? 310 : 240, 0.09, 'triangle', 0.09, 0.01, 88);
  }

  public playRopeBounce() {
    this.playTone(210, 0.11, 'triangle', 0.11, 0, 390);
    this.playTone(340, 0.08, 'sine', 0.08, 0.04, 240);
  }

  public playJump() {
    this.playTone(340, 0.08, 'sine', 0.1, 0, 680);
    this.playTone(510, 0.06, 'triangle', 0.07, 0.02, 820);
  }

  public playTileFall() {
    this.playTone(310, 0.16, 'triangle', 0.11, 0, 95);
    this.playTone(180, 0.2, 'sine', 0.09, 0.03, 62);
  }

  public playTokenHop() {
    this.playTone(420, 0.05, 'sine', 0.09, 0, 620);
  }

  public playLudoCapture() {
    this.playTone(260, 0.09, 'sawtooth', 0.1, 0, 520);
    this.playTone(680, 0.14, 'triangle', 0.12, 0.05, 880);
  }

  public playBallClack(strength = 0.7) {
    const vol = Math.min(0.14, 0.04 + strength * 0.1);
    this.playTone(980, 0.035, 'triangle', vol, 0, 620);
  }

  public playPoolShot() {
    this.playTone(210, 0.06, 'triangle', 0.12, 0, 120);
    this.playTone(740, 0.04, 'sine', 0.08, 0, 420);
  }

  public playPocketDrop() {
    this.playTone(340, 0.1, 'sine', 0.11, 0, 140);
    this.playTone(620, 0.12, 'triangle', 0.11, 0.04, 920);
  }

  public playMarkPlace(playerIdx = 1) {
    const freqs = [440, 523.25, 587.33, 659.25];
    const base = freqs[(playerIdx - 1) % freqs.length] ?? 440;
    this.playTone(base, 0.075, 'triangle', 0.11, 0, base * 1.18);
  }

  public playLineStrike() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) =>
      this.playTone(f, 0.13, 'triangle', 0.12, idx * 0.05)
    );
  }

  public playCarSlide() {
    this.playTone(220, 0.06, 'triangle', 0.09, 0, 340);
  }

  public playCarEscape() {
    [440, 587.33, 880, 1174.66].forEach((f, idx) =>
      this.playTone(f, 0.12, 'triangle', 0.11, idx * 0.05)
    );
  }

  public playBoxClaim(chain = 1) {
    const mult = Math.pow(1.08, Math.min(4, Math.max(0, chain - 1)));
    this.playTone(523.25 * mult, 0.09, 'triangle', 0.11, 0);
    this.playTone(783.99 * mult, 0.14, 'triangle', 0.12, 0.045);
  }

  public playPotatoTick(urgent = false) {
    this.playTone(urgent ? 920 : 620, 0.05, 'square', urgent ? 0.08 : 0.05, 0);
  }

  public playPotatoBoom() {
    this.playTone(110, 0.3, 'sawtooth', 0.14, 0, 34);
    this.playTone(185, 0.22, 'square', 0.09, 0.02, 48);
  }

  public playFruitSlash(combo = 1) {
    const mult = Math.pow(1.06, Math.min(6, Math.max(0, combo - 1)));
    this.playTone(680 * mult, 0.07, 'sine', 0.11, 0, 1180 * mult);
    this.playTone(420 * mult, 0.08, 'triangle', 0.08, 0.02, 240);
  }

  public playMoleBonk(tier: 'normal' | 'golden' | 'helmet' = 'normal') {
    if (tier === 'helmet') {
      this.playTone(940, 0.09, 'square', 0.09, 0, 540);
      this.playTone(620, 0.14, 'triangle', 0.1, 0.03, 290);
    } else if (tier === 'golden') {
      [587.33, 880, 1174.66].forEach((f, i) =>
        this.playTone(f, 0.12, 'triangle', 0.12, i * 0.04)
      );
    } else {
      this.playTone(230, 0.075, 'triangle', 0.13, 0, 120);
      this.playTone(540, 0.06, 'sine', 0.08, 0.01, 780);
    }
  }

  public playMiniGolfPutt() {
    this.playTone(340, 0.06, 'triangle', 0.11, 0, 170);
    this.playTone(620, 0.04, 'sine', 0.06, 0, 410);
  }

  public playMiniGolfCup() {
    this.playTone(523.25, 0.07, 'sine', 0.12, 0, 620);
    this.playTone(880, 0.12, 'triangle', 0.13, 0.06);
    this.playTone(1318.51, 0.22, 'triangle', 0.12, 0.12);
  }

  public playStarCatch(golden = false) {
    if (golden) {
      [659.25, 987.77, 1318.51].forEach((f, i) =>
        this.playTone(f, 0.12, 'triangle', 0.12, i * 0.04)
      );
    } else {
      this.playTone(660, 0.08, 'sine', 0.1, 0, 1120);
    }
  }

  public playMeteorHit() {
    this.playTone(150, 0.2, 'sawtooth', 0.11, 0, 48);
    this.playTone(105, 0.22, 'square', 0.07, 0.03, 42);
  }

  public playFrogTongue() {
    this.playTone(290, 0.07, 'sine', 0.1, 0, 680);
    this.playTone(460, 0.06, 'triangle', 0.08, 0.02, 240);
  }

  public playFrogSplash() {
    this.playTone(320, 0.12, 'sine', 0.11, 0, 140);
    this.playTone(540, 0.1, 'triangle', 0.08, 0.03, 210);
  }

  public playChessMove(capture = false) {
    if (capture) {
      this.playTone(210, 0.08, 'triangle', 0.14, 0, 110);
      this.playTone(540, 0.09, 'sine', 0.1, 0.015, 760);
    } else {
      this.playTone(260, 0.06, 'triangle', 0.12, 0, 150);
    }
  }

  public playVaultCoin(tier: 'coin' | 'diamond' | 'sack' = 'coin') {
    if (tier === 'sack') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) =>
        this.playTone(f, 0.11, 'triangle', 0.11, idx * 0.04)
      );
    } else if (tier === 'diamond') {
      this.playTone(783.99, 0.09, 'sine', 0.11, 0, 1174.66);
      this.playTone(1318.51, 0.13, 'triangle', 0.11, 0.045);
    } else {
      this.playTone(987.77, 0.06, 'sine', 0.1, 0, 1318.51);
    }
  }

  public playWackyDrop(perfect = false) {
    if (perfect) {
      this.playTone(587.33, 0.08, 'triangle', 0.12, 0);
      this.playTone(880, 0.11, 'triangle', 0.12, 0.04);
      this.playTone(1318.51, 0.14, 'sine', 0.1, 0.08);
    } else {
      this.playTone(300, 0.08, 'sine', 0.11, 0, 195);
      this.playTone(460, 0.06, 'triangle', 0.07, 0.02, 310);
    }
  }

  public playFestivalRocket() {
    this.playTone(260, 0.14, 'sawtooth', 0.07, 0, 720);
    this.playTone(440, 0.1, 'sine', 0.06, 0.02, 920);
  }

  public playFestivalBoom() {
    this.playTone(130, 0.22, 'sawtooth', 0.12, 0, 42);
    this.playTone(240, 0.14, 'triangle', 0.09, 0.02, 85);
    this.playTone(780, 0.12, 'sine', 0.07, 0.05, 420);
  }

  public playPiranhaChomp() {
    this.playTone(390, 0.06, 'sawtooth', 0.11, 0, 180);
    this.playTone(640, 0.08, 'sine', 0.09, 0.02, 920);
  }

  public playIceSlide(bumped = false) {
    if (bumped) {
      this.playTone(520, 0.08, 'triangle', 0.12, 0, 190);
      this.playTone(1120, 0.11, 'sine', 0.09, 0.01, 680);
    } else {
      this.playTone(720, 0.12, 'sine', 0.07, 0, 1180);
    }
  }

  public playYazyRoll() {
    const clacks = [320, 470, 380, 560, 410, 510];
    clacks.forEach((f, idx) => {
      this.playTone(f, 0.045, 'triangle', 0.085, idx * 0.04, f * 0.78);
    });
  }

  public playYazyCombo(tier: 'good' | 'yazy' = 'good') {
    const notes = tier === 'yazy' ? [523.25, 659.25, 783.99, 1046.5, 1318.51] : [523.25, 659.25, 783.99];
    notes.forEach((f, idx) => {
      this.playTone(f, 0.14, 'triangle', 0.11, idx * 0.05);
    });
  }

  public playPrismBeam() {
    this.playTone(698.46, 0.1, 'sine', 0.1, 0, 1396.91);
    this.playTone(1046.5, 0.14, 'triangle', 0.09, 0.04, 1567.98);
  }

  public playLaserZap() {
    this.playTone(220, 0.18, 'sawtooth', 0.12, 0, 75);
    this.playTone(150, 0.22, 'square', 0.08, 0.02, 55);
  }

  public playBirdFlap() {
    this.playTone(310, 0.075, 'sine', 0.09, 0, 580);
  }

  public playRingWhoosh(combo = 1) {
    const mult = Math.pow(1.07, Math.min(6, Math.max(0, combo - 1)));
    this.playTone(523.25 * mult, 0.09, 'sine', 0.11, 0, 783.99 * mult);
    this.playTone(987.77 * mult, 0.13, 'triangle', 0.1, 0.04);
  }

  public playRatScurry() {
    this.playTone(540, 0.045, 'triangle', 0.075, 0, 760);
  }

  public playCheeseCrunch() {
    this.playTone(460, 0.07, 'triangle', 0.11, 0, 290);
    this.playTone(783.99, 0.12, 'triangle', 0.11, 0.04, 1046.5);
  }

  public playMathCorrect(streak = 1) {
    const mult = Math.pow(1.06, Math.min(6, Math.max(0, streak - 1)));
    this.playTone(587.33 * mult, 0.08, 'triangle', 0.11, 0);
    this.playTone(880 * mult, 0.14, 'triangle', 0.12, 0.045);
  }

  public playMathWrong() {
    this.playTone(205, 0.14, 'sawtooth', 0.1, 0, 140);
    this.playTone(155, 0.18, 'sawtooth', 0.08, 0.06, 110);
  }

  public playFrenzyAlert() {
    this.playTone(587.33, 0.08, 'triangle', 0.11, 0);
    this.playTone(880, 0.1, 'triangle', 0.12, 0.06);
    this.playTone(1174.66, 0.16, 'triangle', 0.13, 0.12);
  }

  public playStreakChime(streak = 2) {
    const base = 523.25 * Math.pow(1.06, Math.min(5, Math.max(0, streak - 2)));
    [base, base * 1.25, base * 1.5, base * 2].forEach((f, idx) =>
      this.playTone(f, 0.14, 'triangle', 0.11, idx * 0.045)
    );
  }

  public playDomeSnap(closed = true) {
    if (closed) {
      this.playTone(360, 0.09, 'triangle', 0.12, 0, 140);
      this.playTone(980, 0.07, 'sine', 0.08, 0.01, 520);
    } else {
      this.playTone(440, 0.07, 'sine', 0.1, 0, 740);
      this.playTone(880, 0.1, 'triangle', 0.09, 0.03, 1174.66);
    }
  }

  public playMirrorBounce(combo = 1) {
    const mult = Math.pow(1.12, Math.min(5, Math.max(0, combo - 1)));
    this.playTone(640 * mult, 0.075, 'sine', 0.1, 0, 1080 * mult);
    this.playTone(1240 * mult, 0.09, 'triangle', 0.08, 0.025, 1620 * mult);
  }

  public playPrismShatter() {
    [783.99, 1046.5, 1318.51].forEach((f, idx) =>
      this.playTone(f, 0.09, 'triangle', 0.1, idx * 0.03)
    );
  }

  public playPinballFlipper() {
    this.playTone(230, 0.055, 'triangle', 0.12, 0, 420);
    this.playTone(460, 0.04, 'sine', 0.07, 0.01, 690);
  }

  public playPinballBumper(tier: 'gold' | 'cyan' | 'rose' = 'cyan') {
    const base = tier === 'gold' ? 740 : tier === 'cyan' ? 580 : 510;
    this.playTone(base, 0.085, 'triangle', 0.12, 0, base * 1.45);
    this.playTone(base * 1.5, 0.07, 'sine', 0.08, 0.025, base * 1.9);
  }
}

export const soundEngine = new SoundEngine();
