import { soundEngine } from './audio';
import { GameState, HudSnapshot } from './types';

interface Vec2 {
  x: number;
  y: number;
}

interface Star {
  x: number;
  y: number;
  size: number;
  depth: number;
  alpha: number;
  twinklePhase: number;
}

interface Meteor {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  spin: number;
  vertices: number[]; // radial multipliers for polygon shape
  hitFlash: number;
  nearMissAwarded: boolean;
}

type SeekerPhase = 'APPROACH' | 'TELEGRAPH' | 'LUNGE' | 'COOLDOWN';

interface SeekerDrone {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  phase: SeekerPhase;
  phaseTimer: number;
  targetX: number;
  targetY: number;
  lungeDirX: number;
  lungeDirY: number;
}

interface CometStreak {
  id: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  dirX: number;
  dirY: number;
  x: number;
  y: number;
  radius: number;
  telegraphTimer: number;
  maxTelegraph: number;
  active: boolean;
  speed: number;
}

interface StarCore {
  id: number;
  x: number;
  y: number;
  radius: number;
  age: number;
  pulsePhase: number;
}

interface ShieldOrb {
  id: number;
  x: number;
  y: number;
  radius: number;
  age: number;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'spark' | 'ring' | 'smoke';
}

interface Afterimage {
  x: number;
  y: number;
  angle: number;
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

const MAX_PARTICLES = 260;
const HIGH_SCORE_KEY = 'meteor_dash_highscore';

export class MeteorDashEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: HudSnapshot) => void;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private width = 1280;
  private height = 720;
  private dpr = 1;

  // Game state
  private gameState: GameState = 'TITLE_MENU';
  private score = 0;
  private highScore = 0;
  private isNewRecord = false;
  private wave = 1;
  private waveTimer = 0;
  private survivalSeconds = 0;
  private coresCollected = 0;
  private meteorsShattered = 0;
  private combo = 1;
  private comboTimer = 0;
  private readonly comboDuration = 4.5;

  // Player state
  private player = {
    x: 640,
    y: 360,
    vx: 0,
    vy: 0,
    radius: 15,
    angle: -Math.PI / 2,
    hp: 3,
    maxHp: 3,
    shields: 0,
    invulnTimer: 0,
    hitFlashTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 0,
    dashDirY: -1,
    scaleX: 1,
    scaleY: 1,
  };

  // Input state: separate continuous held from edge-triggered justPressed
  private heldKeys = new Set<string>();
  private dashBufferTimer = 0;
  private pointerActive = false;
  private pointerPos: Vec2 = { x: 0, y: 0 };

  // World & camera feel
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private titlePanTime = 0;
  private waveBannerTimer = 0;
  private waveBannerText = '';
  private nextEntityId = 1;

  // Entities
  private stars: Star[] = [];
  private meteors: Meteor[] = [];
  private seekers: SeekerDrone[] = [];
  private comets: CometStreak[] = [];
  private cores: StarCore[] = [];
  private shieldOrbs: ShieldOrb[] = [];
  private particles: Particle[] = [];
  private afterimages: Afterimage[] = [];
  private floatingTexts: FloatingText[] = [];

  // Spawners
  private meteorSpawnTimer = 0;
  private seekerSpawnTimer = 4.0;
  private cometSpawnTimer = 7.0;
  private shieldSpawnTimer = 18.0;
  private hudSyncAccumulator = 0;
  private lastHudSignature = '';

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;

    // Load high score
    try {
      const saved = localStorage.getItem(HIGH_SCORE_KEY);
      if (saved) {
        const parsed = Number.parseInt(saved, 10);
        if (!Number.isNaN(parsed) && parsed > 0) {
          this.highScore = parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }

    // Initialize particle pool
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 2,
        color: '#ffffff',
        kind: 'spark',
      });
    }

    this.resize(window.innerWidth, window.innerHeight);
    this.initStars();
    this.seedAmbientTitleEntities();
    this.emitHudSnapshot(true);
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      this.update(dt);
      this.render();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public resize(width: number, height: number): void {
    this.width = Math.max(320, width);
    this.height = Math.max(320, height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Keep player inside arena after resize
    this.player.x = Math.max(24, Math.min(this.width - 24, this.player.x));
    this.player.y = Math.max(24, Math.min(this.height - 24, this.player.y));

    if (this.stars.length === 0) {
      this.initStars();
    }
  }

  public startNewGame(): void {
    soundEngine.playUiClick();
    this.clearInputs();
    this.gameState = 'PLAYING';
    this.score = 0;
    this.isNewRecord = false;
    this.wave = 1;
    this.waveTimer = 0;
    this.survivalSeconds = 0;
    this.coresCollected = 0;
    this.meteorsShattered = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.waveBannerTimer = 2.0;
    this.waveBannerText = 'GELOMBANG 1';

    this.player.x = this.width * 0.5;
    this.player.y = this.height * 0.55;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.angle = -Math.PI / 2;
    this.player.hp = 3;
    this.player.shields = 0;
    this.player.invulnTimer = 1.0;
    this.player.hitFlashTimer = 0;
    this.player.dashTimer = 0;
    this.player.dashCooldown = 0;
    this.player.scaleX = 1;
    this.player.scaleY = 1;

    this.meteors = [];
    this.seekers = [];
    this.comets = [];
    this.cores = [];
    this.shieldOrbs = [];
    this.afterimages = [];
    this.floatingTexts = [];
    for (const p of this.particles) {
      p.active = false;
    }

    this.meteorSpawnTimer = 0.6;
    this.seekerSpawnTimer = 5.0;
    this.cometSpawnTimer = 8.0;
    this.shieldSpawnTimer = 16.0;
    this.dashBufferTimer = 0;

    // Spawn 2 initial star cores so objective is immediately visible
    this.spawnStarCore();
    this.spawnStarCore();
    // Spawn 2 gentle initial meteors at edges
    this.spawnMeteor(false);
    this.spawnMeteor(false);

    this.emitHudSnapshot(true);
  }

  public pauseGame(): void {
    if (this.gameState === 'PLAYING') {
      this.gameState = 'PAUSED';
      this.clearInputs();
      soundEngine.playUiClick();
      this.emitHudSnapshot(true);
    }
  }

  public resumeGame(): void {
    if (this.gameState === 'PAUSED') {
      this.gameState = 'PLAYING';
      this.lastTimestamp = performance.now();
      soundEngine.playUiClick();
      this.emitHudSnapshot(true);
    }
  }

  public returnToTitle(): void {
    this.gameState = 'TITLE_MENU';
    this.clearInputs();
    this.meteors = [];
    this.seekers = [];
    this.comets = [];
    this.cores = [];
    this.shieldOrbs = [];
    this.afterimages = [];
    this.floatingTexts = [];
    this.seedAmbientTitleEntities();
    soundEngine.playUiClick();
    this.emitHudSnapshot(true);
  }

  public triggerDash(): void {
    if (this.gameState !== 'PLAYING') return;
    // Buffer dash input for 140ms so slightly early presses feel crisp
    this.dashBufferTimer = 0.14;
  }

  public handleKeyDown(code: string): void {
    if (code === 'Escape') {
      if (this.gameState === 'PLAYING') {
        this.pauseGame();
      } else if (this.gameState === 'PAUSED') {
        this.resumeGame();
      }
      return;
    }

    if (this.gameState === 'PLAYING') {
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        if (!this.heldKeys.has(code)) {
          this.triggerDash();
        }
      }
    }

    this.heldKeys.add(code);
  }

  public handleKeyUp(code: string): void {
    this.heldKeys.delete(code);
  }

  public handlePointerDown(x: number, y: number, button: number): void {
    if (this.gameState !== 'PLAYING') return;
    if (button === 2) {
      this.triggerDash();
      return;
    }
    this.pointerActive = true;
    this.pointerPos.x = x;
    this.pointerPos.y = y;
  }

  public handlePointerMove(x: number, y: number): void {
    if (!this.pointerActive) return;
    this.pointerPos.x = x;
    this.pointerPos.y = y;
  }

  public handlePointerUp(): void {
    this.pointerActive = false;
  }

  public clearInputs(): void {
    this.heldKeys.clear();
    this.pointerActive = false;
    this.dashBufferTimer = 0;
  }

  private initStars(): void {
    this.stars = [];
    const count = 110;
    for (let i = 0; i < count; i++) {
      this.stars.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        size: 0.8 + Math.random() * 1.8,
        depth: 0.25 + Math.random() * 0.85,
        alpha: 0.2 + Math.random() * 0.65,
        twinklePhase: Math.random() * Math.PI * 2,
      });
    }
  }

  private seedAmbientTitleEntities(): void {
    for (let i = 0; i < 8; i++) {
      this.spawnMeteor(true);
    }
  }

  private update(dt: number): void {
    // Update particles & floating texts even during hitstop/title
    this.titlePanTime += dt;

    if (this.gameState === 'TITLE_MENU') {
      this.updateTitleBackground(dt);
      return;
    }

    if (this.gameState === 'PAUSED') {
      return;
    }

    // Hitstop freeze for crisp heavy impacts
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 28);
      return;
    }

    // Decaying camera shake
    if (this.shakeIntensity > 0) {
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 36);
    }

    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer = Math.max(0, this.waveBannerTimer - dt);
    }

    this.updateParticles(dt);
    this.updateAfterimages(dt);
    this.updateFloatingTexts(dt);

    if (this.gameState === 'GAME_OVER') {
      // Keep world gently drifting behind modal
      this.updateMeteors(dt * 0.35, false);
      return;
    }

    // --- ACTIVE PLAYING SIMULATION ---
    this.survivalSeconds += dt;
    this.waveTimer += dt;

    // Advance wave every 18 seconds
    const waveThreshold = 18;
    if (this.waveTimer >= waveThreshold) {
      this.waveTimer -= waveThreshold;
      this.wave += 1;
      this.waveBannerTimer = 2.2;
      this.waveBannerText = `GELOMBANG ${this.wave}`;
      soundEngine.playWaveUp();
      this.addFloatingText(this.player.x, this.player.y - 36, `GELOMBANG ${this.wave}!`, '#38BDF8');
      this.emitHudSnapshot(true);
    }

    // Combo decay
    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
        this.comboTimer = 0;
      }
    }

    this.updatePlayer(dt);
    this.updateSpawners(dt);
    this.updateStarCores(dt);
    this.updateShieldOrbs(dt);
    this.updateMeteors(dt, true);
    this.updateSeekers(dt);
    this.updateComets(dt);

    // Periodic HUD sync (~15Hz for smooth cooldown/combo meters without React overhead)
    this.hudSyncAccumulator += dt;
    if (this.hudSyncAccumulator >= 0.065) {
      this.hudSyncAccumulator = 0;
      this.emitHudSnapshot(false);
    }
  }

  private updateTitleBackground(dt: number): void {
    for (const s of this.stars) {
      s.y += dt * 16 * s.depth;
      s.x += dt * 6 * s.depth;
      s.twinklePhase += dt * 2.1;
      if (s.y > this.height) {
        s.y = -4;
        s.x = Math.random() * this.width;
      }
      if (s.x > this.width) {
        s.x = -4;
      }
    }

    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.x += m.vx * dt * 0.45;
      m.y += m.vy * dt * 0.45;
      m.angle += m.spin * dt * 0.6;
      const margin = m.radius + 80;
      if (m.x < -margin || m.x > this.width + margin || m.y < -margin || m.y > this.height + margin) {
        this.meteors.splice(i, 1);
        this.spawnMeteor(true);
      }
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;

    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
    if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (this.dashBufferTimer > 0) this.dashBufferTimer = Math.max(0, this.dashBufferTimer - dt);

    // Movement vector from keyboard
    let moveX = 0;
    let moveY = 0;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) moveY -= 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) moveY += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) moveX -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) moveX += 1;

    // Fallback to pointer steering when pointer is held and keyboard isn't pressed
    if (moveX === 0 && moveY === 0 && this.pointerActive) {
      const dx = this.pointerPos.x - p.x;
      const dy = this.pointerPos.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 10) {
        moveX = dx / dist;
        moveY = dy / dist;
      }
    }

    const inputLen = Math.hypot(moveX, moveY);
    if (inputLen > 0) {
      moveX /= inputLen;
      moveY /= inputLen;
    }

    // Execute buffered Dash if ready
    if (this.dashBufferTimer > 0 && p.dashCooldown <= 0 && p.dashTimer <= 0) {
      this.dashBufferTimer = 0;
      p.dashTimer = 0.17;
      p.dashCooldown = 1.3;
      p.invulnTimer = Math.max(p.invulnTimer, 0.27);

      if (inputLen > 0) {
        p.dashDirX = moveX;
        p.dashDirY = moveY;
      } else {
        p.dashDirX = Math.cos(p.angle);
        p.dashDirY = Math.sin(p.angle);
      }

      p.vx = p.dashDirX * 820;
      p.vy = p.dashDirY * 820;
      p.angle = Math.atan2(p.dashDirY, p.dashDirX);
      p.scaleX = 1.38;
      p.scaleY = 0.72;

      soundEngine.playDash();
      this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);
      this.spawnRing(p.x, p.y, '#38BDF8', 74);
      this.triggerDashShockwave();
      this.emitHudSnapshot(true);
    }

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      // Leave crisp afterimages
      if (Math.random() < 0.75) {
        this.afterimages.push({
          x: p.x,
          y: p.y,
          angle: p.angle,
          life: 0.16,
          maxLife: 0.16,
        });
      }
      // Subtle slowdown near dash end
      if (p.dashTimer <= 0) {
        p.vx *= 0.55;
        p.vy *= 0.55;
      }
    } else {
      const accel = 1850;
      const maxSpeed = 355;
      p.vx += moveX * accel * dt;
      p.vy += moveY * accel * dt;

      // Damping when no input or over max speed
      const damping = inputLen > 0 ? Math.exp(-5.2 * dt) : Math.exp(-9.5 * dt);
      p.vx *= damping;
      p.vy *= damping;

      const speed = Math.hypot(p.vx, p.vy);
      if (speed > maxSpeed) {
        p.vx = (p.vx / speed) * maxSpeed;
        p.vy = (p.vy / speed) * maxSpeed;
      }

      if (speed > 28) {
        const targetAngle = Math.atan2(p.vy, p.vx);
        let diff = targetAngle - p.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        p.angle += diff * Math.min(1, dt * 16);
      }

      // Engine exhaust particles
      if (inputLen > 0 && Math.random() < 0.6) {
        const backX = p.x - Math.cos(p.angle) * 16;
        const backY = p.y - Math.sin(p.angle) * 16;
        this.spawnParticle(
          backX + (Math.random() - 0.5) * 4,
          backY + (Math.random() - 0.5) * 4,
          -Math.cos(p.angle) * (60 + Math.random() * 50),
          -Math.sin(p.angle) * (60 + Math.random() * 50),
          0.22,
          2.6,
          '#10B981',
          'spark'
        );
      }
    }

    // Recover squash & stretch smoothly
    p.scaleX += (1 - p.scaleX) * Math.min(1, dt * 14);
    p.scaleY += (1 - p.scaleY) * Math.min(1, dt * 14);

    // Move & clamp inside arena bounds
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    const pad = p.radius + 6;
    if (p.x < pad) {
      p.x = pad;
      p.vx = Math.max(0, p.vx * -0.3);
    } else if (p.x > this.width - pad) {
      p.x = this.width - pad;
      p.vx = Math.min(0, p.vx * -0.3);
    }
    if (p.y < pad) {
      p.y = pad;
      p.vy = Math.max(0, p.vy * -0.3);
    } else if (p.y > this.height - pad) {
      p.y = this.height - pad;
      p.vy = Math.min(0, p.vy * -0.3);
    }

    // Parallax stars react gently to ship velocity
    for (const s of this.stars) {
      s.x -= p.vx * dt * 0.04 * s.depth;
      s.y -= p.vy * dt * 0.04 * s.depth;
      s.twinklePhase += dt * 2.5;
      if (s.x < 0) s.x += this.width;
      if (s.x > this.width) s.x -= this.width;
      if (s.y < 0) s.y += this.height;
      if (s.y > this.height) s.y -= this.height;
    }
  }

  private triggerDashShockwave(): void {
    const shockRadius = 86;
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      const dist = Math.hypot(m.x - this.player.x, m.y - this.player.y);
      if (dist <= shockRadius + m.radius) {
        // Shatter meteor!
        this.shatterMeteor(i);
      }
    }
  }

  private shatterMeteor(index: number): void {
    const m = this.meteors[index];
    this.meteors.splice(index, 1);
    this.meteorsShattered += 1;

    const bonus = 75 * this.combo;
    this.addScore(bonus);
    this.comboTimer = this.comboDuration;

    soundEngine.playShatter();
    this.hitstopTimer = 0.036;
    this.shakeIntensity = Math.max(this.shakeIntensity, 6);

    this.spawnBurst(m.x, m.y, '#94A3B8', 12, 160);
    this.spawnRing(m.x, m.y, '#F59E0B', m.radius * 1.8);
    this.addFloatingText(m.x, m.y - 10, `HANCUR +${bonus}`, '#FBBF24');
  }

  private updateSpawners(dt: number): void {
    // Keep 2-3 star cores active
    if (this.cores.length < 2) {
      this.spawnStarCore();
    }

    // Meteor spawn ramp
    const maxMeteors = Math.min(22, 6 + this.wave * 2);
    const meteorInterval = Math.max(0.42, 1.35 - this.wave * 0.11);
    this.meteorSpawnTimer -= dt;
    if (this.meteorSpawnTimer <= 0) {
      this.meteorSpawnTimer = meteorInterval;
      if (this.meteors.length < maxMeteors) {
        this.spawnMeteor(false);
      }
    }

    // Seeker Drones (Wave 2+)
    if (this.wave >= 2) {
      const maxSeekers = Math.min(4, Math.floor(this.wave / 2) + 1);
      const seekerInterval = Math.max(3.4, 7.5 - this.wave * 0.55);
      this.seekerSpawnTimer -= dt;
      if (this.seekerSpawnTimer <= 0) {
        this.seekerSpawnTimer = seekerInterval;
        if (this.seekers.length < maxSeekers) {
          this.spawnSeeker();
        }
      }
    }

    // Comet Streaks (Wave 3+)
    if (this.wave >= 3) {
      const cometInterval = Math.max(3.2, 7.0 - this.wave * 0.45);
      this.cometSpawnTimer -= dt;
      if (this.cometSpawnTimer <= 0) {
        this.cometSpawnTimer = cometInterval;
        this.spawnComet();
      }
    }

    // Shield Orb pickup every ~20s
    this.shieldSpawnTimer -= dt;
    if (this.shieldSpawnTimer <= 0) {
      this.shieldSpawnTimer = 20;
      if (this.shieldOrbs.length === 0 && this.player.shields < 2) {
        this.spawnShieldOrb();
      }
    }
  }

  private spawnStarCore(): void {
    const margin = 72;
    let x = margin + Math.random() * Math.max(40, this.width - margin * 2);
    let y = margin + Math.random() * Math.max(40, this.height - margin * 2);

    // Avoid spawning right on top of the player
    for (let attempt = 0; attempt < 5; attempt++) {
      if (Math.hypot(x - this.player.x, y - this.player.y) > 130) break;
      x = margin + Math.random() * Math.max(40, this.width - margin * 2);
      y = margin + Math.random() * Math.max(40, this.height - margin * 2);
    }

    this.cores.push({
      id: this.nextEntityId++,
      x,
      y,
      radius: 13,
      age: 0,
      pulsePhase: Math.random() * Math.PI * 2,
    });
  }

  private spawnShieldOrb(): void {
    const margin = 80;
    const x = margin + Math.random() * Math.max(40, this.width - margin * 2);
    const y = margin + Math.random() * Math.max(40, this.height - margin * 2);
    this.shieldOrbs.push({
      id: this.nextEntityId++,
      x,
      y,
      radius: 14,
      age: 0,
    });
  }

  private spawnMeteor(forTitle: boolean): void {
    const radius = 16 + Math.random() * 18;
    const edge = Math.floor(Math.random() * 4);
    let x = 0;
    let y = 0;
    if (edge === 0) {
      x = Math.random() * this.width;
      y = -radius - 20;
    } else if (edge === 1) {
      x = this.width + radius + 20;
      y = Math.random() * this.height;
    } else if (edge === 2) {
      x = Math.random() * this.width;
      y = this.height + radius + 20;
    } else {
      x = -radius - 20;
      y = Math.random() * this.height;
    }

    // Aim roughly toward center / player vicinity with variance
    const targetX = forTitle
      ? this.width * (0.2 + Math.random() * 0.6)
      : this.player.x + (Math.random() - 0.5) * 260;
    const targetY = forTitle
      ? this.height * (0.2 + Math.random() * 0.6)
      : this.player.y + (Math.random() - 0.5) * 220;

    const angle = Math.atan2(targetY - y, targetX - x);
    const speedBase = forTitle ? 90 : 125 + this.wave * 15;
    const speed = speedBase + Math.random() * 75;

    const numVerts = 8 + Math.floor(Math.random() * 4);
    const vertices: number[] = [];
    for (let i = 0; i < numVerts; i++) {
      vertices.push(0.76 + Math.random() * 0.32);
    }

    this.meteors.push({
      id: this.nextEntityId++,
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 2.8,
      vertices,
      hitFlash: 0,
      nearMissAwarded: false,
    });
  }

  private spawnSeeker(): void {
    const radius = 15;
    const side = Math.floor(Math.random() * 4);
    let x = 0;
    let y = 0;
    if (side === 0) {
      x = Math.random() * this.width;
      y = -30;
    } else if (side === 1) {
      x = this.width + 30;
      y = Math.random() * this.height;
    } else if (side === 2) {
      x = Math.random() * this.width;
      y = this.height + 30;
    } else {
      x = -30;
      y = Math.random() * this.height;
    }

    this.seekers.push({
      id: this.nextEntityId++,
      x,
      y,
      vx: 0,
      vy: 0,
      radius,
      angle: Math.atan2(this.player.y - y, this.player.x - x),
      phase: 'APPROACH',
      phaseTimer: 1.6,
      targetX: this.player.x,
      targetY: this.player.y,
      lungeDirX: 1,
      lungeDirY: 0,
    });
  }

  private spawnComet(): void {
    // Pick horizontal, vertical, or slight diagonal path passing near player
    const horizontal = Math.random() < 0.5;
    let startX = 0;
    let startY = 0;
    let endX = 0;
    let endY = 0;

    if (horizontal) {
      const fromLeft = Math.random() < 0.5;
      const yOffset = (Math.random() - 0.5) * 140;
      const yPos = Math.max(60, Math.min(this.height - 60, this.player.y + yOffset));
      startX = fromLeft ? -40 : this.width + 40;
      endX = fromLeft ? this.width + 40 : -40;
      startY = yPos + (Math.random() - 0.5) * 90;
      endY = yPos + (Math.random() - 0.5) * 90;
    } else {
      const fromTop = Math.random() < 0.5;
      const xOffset = (Math.random() - 0.5) * 160;
      const xPos = Math.max(60, Math.min(this.width - 60, this.player.x + xOffset));
      startY = fromTop ? -40 : this.height + 40;
      endY = fromTop ? this.height + 40 : -40;
      startX = xPos + (Math.random() - 0.5) * 90;
      endX = xPos + (Math.random() - 0.5) * 90;
    }

    const dx = endX - startX;
    const dy = endY - startY;
    const len = Math.hypot(dx, dy) || 1;

    this.comets.push({
      id: this.nextEntityId++,
      startX,
      startY,
      endX,
      endY,
      dirX: dx / len,
      dirY: dy / len,
      x: startX,
      y: startY,
      radius: 14,
      telegraphTimer: 1.15,
      maxTelegraph: 1.15,
      active: false,
      speed: 980 + this.wave * 40,
    });
  }

  private updateStarCores(dt: number): void {
    for (let i = this.cores.length - 1; i >= 0; i--) {
      const c = this.cores[i];
      c.age += dt;
      c.pulsePhase += dt * 4.2;

      const dist = Math.hypot(c.x - this.player.x, c.y - this.player.y);
      // Slight magnetic pull when close
      if (dist < 76 && dist > 1) {
        c.x += ((this.player.x - c.x) / dist) * 190 * dt;
        c.y += ((this.player.y - c.y) / dist) * 190 * dt;
      }

      if (dist <= c.radius + this.player.radius + 4) {
        this.cores.splice(i, 1);
        this.coresCollected += 1;

        const gained = 100 * this.combo;
        this.addScore(gained);
        soundEngine.playCollect(this.combo);

        if (this.combo < 8) {
          this.combo += 1;
        }
        this.comboTimer = this.comboDuration;

        this.spawnBurst(c.x, c.y, '#FBBF24', 14, 150);
        this.spawnRing(c.x, c.y, '#FBBF24', 44);
        this.addFloatingText(c.x, c.y - 12, `+${gained}`, '#FCD34D');

        this.emitHudSnapshot(true);
      }
    }
  }

  private updateShieldOrbs(dt: number): void {
    for (let i = this.shieldOrbs.length - 1; i >= 0; i--) {
      const s = this.shieldOrbs[i];
      s.age += dt;
      const dist = Math.hypot(s.x - this.player.x, s.y - this.player.y);
      if (dist <= s.radius + this.player.radius + 4) {
        this.shieldOrbs.splice(i, 1);
        this.player.shields = Math.min(2, this.player.shields + 1);
        this.addScore(150);
        soundEngine.playShieldPickup();
        this.spawnBurst(s.x, s.y, '#10B981', 16, 150);
        this.spawnRing(s.x, s.y, '#10B981', 54);
        this.addFloatingText(s.x, s.y - 12, 'PERISAI +1', '#34D399');
        this.emitHudSnapshot(true);
      } else if (s.age > 14) {
        this.shieldOrbs.splice(i, 1);
      }
    }
  }

  private updateMeteors(dt: number, checkCollision: boolean): void {
    const margin = 120;
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.angle += m.spin * dt;
      if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);

      if (
        m.x < -margin ||
        m.x > this.width + margin ||
        m.y < -margin ||
        m.y > this.height + margin
      ) {
        this.meteors.splice(i, 1);
        continue;
      }

      if (!checkCollision) continue;

      const dist = Math.hypot(m.x - this.player.x, m.y - this.player.y);
      const hitDist = m.radius * 0.85 + this.player.radius * 0.8;

      if (dist <= hitDist) {
        if (this.player.dashTimer > 0) {
          this.shatterMeteor(i);
          continue;
        }
        if (this.player.invulnTimer <= 0) {
          this.applyDamageToPlayer(m.x, m.y);
          this.spawnBurst(m.x, m.y, '#94A3B8', 10, 140);
          this.meteors.splice(i, 1);
        }
      } else if (!m.nearMissAwarded && dist < hitDist + 20 && this.player.dashTimer > 0) {
        m.nearMissAwarded = true;
        this.addScore(50);
        this.addFloatingText(this.player.x, this.player.y - 24, 'NYARIS +50', '#38BDF8');
      }
    }
  }

  private updateSeekers(dt: number): void {
    for (let i = this.seekers.length - 1; i >= 0; i--) {
      const s = this.seekers[i];
      const dx = this.player.x - s.x;
      const dy = this.player.y - s.y;
      const distToPlayer = Math.hypot(dx, dy) || 1;

      if (s.phase === 'APPROACH') {
        s.phaseTimer -= dt;
        const speed = 135 + this.wave * 10;
        s.vx = (dx / distToPlayer) * speed;
        s.vy = (dy / distToPlayer) * speed;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.angle = Math.atan2(dy, dx);

        if (distToPlayer < 250 || s.phaseTimer <= 0) {
          s.phase = 'TELEGRAPH';
          s.phaseTimer = 0.85;
          s.targetX = this.player.x;
          s.targetY = this.player.y;
          s.lungeDirX = dx / distToPlayer;
          s.lungeDirY = dy / distToPlayer;
          s.angle = Math.atan2(s.lungeDirY, s.lungeDirX);
        }
      } else if (s.phase === 'TELEGRAPH') {
        s.phaseTimer -= dt;
        // Track slightly during early telegraph, lock in last 0.35s
        if (s.phaseTimer > 0.35) {
          s.lungeDirX = dx / distToPlayer;
          s.lungeDirY = dy / distToPlayer;
          s.angle = Math.atan2(s.lungeDirY, s.lungeDirX);
        }
        if (s.phaseTimer <= 0) {
          s.phase = 'LUNGE';
          s.phaseTimer = 0.65;
          const lungeSpeed = 540 + this.wave * 24;
          s.vx = s.lungeDirX * lungeSpeed;
          s.vy = s.lungeDirY * lungeSpeed;
        }
      } else if (s.phase === 'LUNGE') {
        s.phaseTimer -= dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (Math.random() < 0.7) {
          this.spawnParticle(s.x, s.y, -s.vx * 0.15, -s.vy * 0.15, 0.2, 2.5, '#EF4444', 'spark');
        }
        if (s.phaseTimer <= 0) {
          s.phase = 'COOLDOWN';
          s.phaseTimer = 1.2;
        }
      } else {
        s.phaseTimer -= dt;
        s.vx *= Math.exp(-5 * dt);
        s.vy *= Math.exp(-5 * dt);
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        if (s.phaseTimer <= 0) {
          // If far offscreen remove, otherwise re-engage
          if (s.x < -80 || s.x > this.width + 80 || s.y < -80 || s.y > this.height + 80) {
            this.seekers.splice(i, 1);
            continue;
          }
          s.phase = 'APPROACH';
          s.phaseTimer = 1.5;
        }
      }

      // Collision with player
      const hitDist = s.radius * 0.85 + this.player.radius * 0.8;
      if (distToPlayer <= hitDist) {
        if (this.player.dashTimer > 0) {
          // Dash disrupts and destroys seeker drone
          this.seekers.splice(i, 1);
          const bonus = 150 * this.combo;
          this.addScore(bonus);
          soundEngine.playShatter();
          this.hitstopTimer = 0.042;
          this.shakeIntensity = Math.max(this.shakeIntensity, 7);
          this.spawnBurst(s.x, s.y, '#EF4444', 16, 180);
          this.spawnRing(s.x, s.y, '#EF4444', 52);
          this.addFloatingText(s.x, s.y - 12, `DRONE HANCUR +${bonus}`, '#FCA5A5');
          continue;
        }
        if (this.player.invulnTimer <= 0) {
          this.applyDamageToPlayer(s.x, s.y);
          this.spawnBurst(s.x, s.y, '#EF4444', 14, 160);
          this.seekers.splice(i, 1);
        }
      }
    }
  }

  private updateComets(dt: number): void {
    for (let i = this.comets.length - 1; i >= 0; i--) {
      const c = this.comets[i];
      if (!c.active) {
        c.telegraphTimer -= dt;
        if (c.telegraphTimer <= 0) {
          c.active = true;
        }
      } else {
        c.x += c.dirX * c.speed * dt;
        c.y += c.dirY * c.speed * dt;
        if (Math.random() < 0.85) {
          this.spawnParticle(
            c.x + (Math.random() - 0.5) * 8,
            c.y + (Math.random() - 0.5) * 8,
            -c.dirX * 120,
            -c.dirY * 120,
            0.26,
            3.2,
            '#F97316',
            'spark'
          );
        }

        const dist = Math.hypot(c.x - this.player.x, c.y - this.player.y);
        if (dist <= c.radius + this.player.radius * 0.8 && this.player.invulnTimer <= 0) {
          this.applyDamageToPlayer(c.x, c.y);
        }

        // Remove once past end point
        const passed =
          (c.x - c.endX) * c.dirX > 60 && (c.y - c.endY) * c.dirY > 60 ||
          c.x < -120 ||
          c.x > this.width + 120 ||
          c.y < -120 ||
          c.y > this.height + 120;

        if (passed) {
          this.comets.splice(i, 1);
        }
      }
    }
  }

  private applyDamageToPlayer(sourceX: number, sourceY: number): void {
    const p = this.player;
    p.invulnTimer = 1.3;
    p.hitFlashTimer = 0.22;
    this.hitstopTimer = 0.055;
    this.shakeIntensity = 12;

    // Knockback impulse away from hazard
    const dx = p.x - sourceX;
    const dy = p.y - sourceY;
    const len = Math.hypot(dx, dy) || 1;
    p.vx = (dx / len) * 320;
    p.vy = (dy / len) * 320;
    p.scaleX = 0.72;
    p.scaleY = 1.32;

    if (p.shields > 0) {
      p.shields -= 1;
      soundEngine.playHit(true);
      this.spawnRing(p.x, p.y, '#10B981', 64);
      this.spawnBurst(p.x, p.y, '#10B981', 14, 180);
      this.addFloatingText(p.x, p.y - 20, 'PERISAI PECAH!', '#34D399');
      this.emitHudSnapshot(true);
      return;
    }

    p.hp = Math.max(0, p.hp - 1);
    this.combo = 1;
    this.comboTimer = 0;

    soundEngine.playHit(false);
    this.spawnRing(p.x, p.y, '#EF4444', 66);
    this.spawnBurst(p.x, p.y, '#EF4444', 18, 210);

    if (p.hp <= 0) {
      this.gameState = 'GAME_OVER';
      this.clearInputs();
      soundEngine.playGameOver();
      this.spawnBurst(p.x, p.y, '#F59E0B', 28, 240);
    } else {
      this.addFloatingText(p.x, p.y - 20, 'TERKENA!', '#F87171');
    }

    this.emitHudSnapshot(true);
  }

  private addScore(points: number): void {
    this.score += points;
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.isNewRecord = true;
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(this.highScore));
      } catch {
        // Ignore storage errors
      }
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    maxLife: number,
    size: number,
    color: string,
    kind: 'spark' | 'ring' | 'smoke'
  ): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const pt = this.particles[i];
      if (!pt.active) {
        pt.active = true;
        pt.x = x;
        pt.y = y;
        pt.vx = vx;
        pt.vy = vy;
        pt.life = maxLife;
        pt.maxLife = maxLife;
        pt.size = size;
        pt.color = color;
        pt.kind = kind;
        return;
      }
    }
  }

  private spawnBurst(x: number, y: number, color: string, count: number, maxSpeed: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * maxSpeed;
      this.spawnParticle(
        x,
        y,
        Math.cos(a) * sp,
        Math.sin(a) * sp,
        0.25 + Math.random() * 0.28,
        2 + Math.random() * 2.5,
        color,
        'spark'
      );
    }
  }

  private spawnRing(x: number, y: number, color: string, maxRadius: number): void {
    this.spawnParticle(x, y, 0, 0, 0.28, maxRadius, color, 'ring');
  }

  private addFloatingText(x: number, y: number, text: string, color: string): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -42,
      text,
      color,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const pt = this.particles[i];
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= Math.exp(-4.5 * dt);
      pt.vy *= Math.exp(-4.5 * dt);
    }
  }

  private updateAfterimages(dt: number): void {
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) {
        this.afterimages.splice(i, 1);
      }
    }
  }

  private updateFloatingTexts(dt: number): void {
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      if (ft.life <= 0) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  private emitHudSnapshot(force: boolean): void {
    const comboRatio = this.combo > 1 ? Math.max(0, this.comboTimer / this.comboDuration) : 0;
    const dashRatio = Math.max(0, Math.min(1, this.player.dashCooldown / 1.3));
    const sig = `${this.gameState}|${this.score}|${this.highScore}|${this.player.hp}|${this.player.shields}|${this.wave}|${this.combo}|${Math.round(comboRatio * 20)}|${Math.round(dashRatio * 20)}`;
    if (!force && sig === this.lastHudSignature) return;
    this.lastHudSignature = sig;

    this.onHudUpdate({
      gameState: this.gameState,
      score: this.score,
      highScore: this.highScore,
      isNewRecord: this.isNewRecord,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      shields: this.player.shields,
      wave: this.wave,
      combo: this.combo,
      comboTimerRatio: comboRatio,
      dashCooldownRatio: dashRatio,
      coresCollected: this.coresCollected,
      meteorsShattered: this.meteorsShattered,
      survivalSeconds: Math.floor(this.survivalSeconds),
    });
  }

  // =========================================================================
  // RENDERING (60fps crisp 2D vector art)
  // =========================================================================
  private render(): void {
    const ctx = this.ctx;

    // 1. Deep Orbital Slate Background
    ctx.fillStyle = '#0B1120';
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();
    if (this.shakeIntensity > 0.2) {
      const sx = (Math.random() - 0.5) * this.shakeIntensity * 2;
      const sy = (Math.random() - 0.5) * this.shakeIntensity * 2;
      ctx.translate(sx, sy);
    }

    // Subtle radial arena depth glow
    const bgGrad = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.5,
      40,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.72
    );
    bgGrad.addColorStop(0, 'rgba(30, 41, 59, 0.38)');
    bgGrad.addColorStop(1, 'rgba(11, 17, 32, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle tactical grid
    this.renderGrid(ctx);

    // Parallax starfield
    this.renderStars(ctx);

    // Comet warning corridors (drawn underneath entities)
    this.renderComets(ctx);

    // Collectibles
    this.renderStarCores(ctx);
    this.renderShieldOrbs(ctx);

    // Hazards
    this.renderMeteors(ctx);
    this.renderSeekers(ctx);

    // Player & trails (only outside title menu)
    if (this.gameState !== 'TITLE_MENU') {
      this.renderAfterimages(ctx);
      if (this.player.hp > 0) {
        this.renderPlayer(ctx);
      }
    } else {
      // Gentle showcase craft gliding peacefully in title background
      this.renderTitleShowcaseCraft(ctx);
    }

    // Particles & floating combat feedback
    this.renderParticles(ctx);
    this.renderFloatingTexts(ctx);

    // Subtle in-world wave announcement
    if (this.gameState === 'PLAYING' && this.waveBannerTimer > 0) {
      this.renderWaveBanner(ctx);
    }

    ctx.restore();
  }

  private renderGrid(ctx: CanvasRenderingContext2D): void {
    const step = 72;
    const offsetX = this.gameState === 'TITLE_MENU'
      ? (this.titlePanTime * 12) % step
      : (-this.player.x * 0.08) % step;
    const offsetY = this.gameState === 'TITLE_MENU'
      ? (this.titlePanTime * 8) % step
      : (-this.player.y * 0.08) % step;

    ctx.strokeStyle = 'rgba(51, 65, 85, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offsetX; x < this.width; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
    }
    for (let y = offsetY; y < this.height; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
    }
    ctx.stroke();
  }

  private renderStars(ctx: CanvasRenderingContext2D): void {
    for (const s of this.stars) {
      const twinkle = 0.65 + 0.35 * Math.sin(s.twinklePhase);
      ctx.fillStyle = `rgba(226, 232, 240, ${(s.alpha * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private renderTitleShowcaseCraft(ctx: CanvasRenderingContext2D): void {
    const t = this.titlePanTime;
    const cx = this.width * 0.72 + Math.cos(t * 0.55) * 70;
    const cy = this.height * 0.52 + Math.sin(t * 0.8) * 45;
    const dx = -Math.sin(t * 0.55) * 70 * 0.55;
    const dy = Math.cos(t * 0.8) * 45 * 0.8;
    const angle = Math.atan2(dy, dx);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.globalAlpha = 0.72;
    this.drawCraftShape(ctx, false);
    ctx.restore();
  }

  private renderStarCores(ctx: CanvasRenderingContext2D): void {
    for (const c of this.cores) {
      const pulse = 1 + Math.sin(c.pulsePhase) * 0.14;
      ctx.save();
      ctx.translate(c.x, c.y);

      // Soft outer halo
      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, c.radius * 2.1 * pulse);
      grad.addColorStop(0, 'rgba(251, 191, 36, 0.36)');
      grad.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, c.radius * 2.1 * pulse, 0, Math.PI * 2);
      ctx.fill();

      // Rotating 4-point star diamond
      ctx.rotate(c.age * 1.8);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#FBBF24';
      ctx.strokeStyle = '#FEF3C7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const outer = c.radius;
      const inner = c.radius * 0.42;
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? outer : inner;
        const a = (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }
  }

  private renderShieldOrbs(ctx: CanvasRenderingContext2D): void {
    for (const s of this.shieldOrbs) {
      const pulse = 1 + Math.sin(s.age * 5) * 0.1;
      ctx.save();
      ctx.translate(s.x, s.y);

      const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, s.radius * 2.1);
      grad.addColorStop(0, 'rgba(16, 185, 129, 0.35)');
      grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, s.radius * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.rotate(-s.age * 1.4);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = '#064E3B';
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        const px = Math.cos(a) * s.radius;
        const py = Math.sin(a) * s.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Inner plus emblem
      ctx.strokeStyle = '#A7F3D0';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-5, 0);
      ctx.lineTo(5, 0);
      ctx.moveTo(0, -5);
      ctx.lineTo(0, 5);
      ctx.stroke();

      ctx.restore();
    }
  }

  private renderMeteors(ctx: CanvasRenderingContext2D): void {
    for (const m of this.meteors) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);

      ctx.fillStyle = m.hitFlash > 0 ? '#F8FAFC' : '#334155';
      ctx.strokeStyle = m.hitFlash > 0 ? '#FFFFFF' : '#64748B';
      ctx.lineWidth = 2;

      ctx.beginPath();
      const n = m.vertices.length;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const r = m.radius * m.vertices[i];
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Subtle inner crater detail
      ctx.fillStyle = '#1E293B';
      ctx.beginPath();
      ctx.arc(m.radius * 0.22, -m.radius * 0.14, m.radius * 0.24, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private renderSeekers(ctx: CanvasRenderingContext2D): void {
    for (const s of this.seekers) {
      // Windup Telegraph line & lock-on reticle
      if (s.phase === 'TELEGRAPH') {
        const progress = 1 - s.phaseTimer / 0.85;
        ctx.save();
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.35 + progress * 0.55})`;
        ctx.lineWidth = 1.5 + progress * 1.5;
        ctx.setLineDash([7, 6]);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + s.lungeDirX * 360, s.y + s.lungeDirY * 360);
        ctx.stroke();
        ctx.setLineDash([]);

        // Shrinking telegraph ring around drone
        ctx.strokeStyle = '#FCA5A5';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius + 22 * (1 - progress), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);

      // Crimson angular drone silhouette
      ctx.fillStyle = s.phase === 'TELEGRAPH' ? '#DC2626' : '#991B1B';
      ctx.strokeStyle = '#FCA5A5';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(s.radius + 4, 0);
      ctx.lineTo(-s.radius * 0.8, s.radius * 0.9);
      ctx.lineTo(-s.radius * 0.35, 0);
      ctx.lineTo(-s.radius * 0.8, -s.radius * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Core sensor eye
      ctx.fillStyle = '#FEF2F2';
      ctx.beginPath();
      ctx.arc(2, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  private renderComets(ctx: CanvasRenderingContext2D): void {
    for (const c of this.comets) {
      if (!c.active) {
        // High-clarity warning trajectory line
        const progress = 1 - c.telegraphTimer / c.maxTelegraph;
        const pulse = 0.5 + 0.5 * Math.sin(progress * Math.PI * 8);
        ctx.save();
        ctx.strokeStyle = `rgba(249, 115, 22, ${0.28 + pulse * 0.45})`;
        ctx.lineWidth = 2 + progress * 2;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.moveTo(c.startX, c.startY);
        ctx.lineTo(c.endX, c.endY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else {
        // Blazing comet head
        ctx.save();
        ctx.translate(c.x, c.y);

        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, c.radius * 2.3);
        grad.addColorStop(0, 'rgba(251, 146, 60, 0.75)');
        grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, c.radius * 2.3, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFEDD5';
        ctx.strokeStyle = '#F97316';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, c.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private renderAfterimages(ctx: CanvasRenderingContext2D): void {
    for (const a of this.afterimages) {
      const alpha = (a.life / a.maxLife) * 0.45;
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.angle);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.lineTo(-13, 12);
      ctx.lineTo(-7, 0);
      ctx.lineTo(-13, -12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  private renderPlayer(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    // Blink subtly during post-hit invulnerability
    if (p.invulnTimer > 0 && p.dashTimer <= 0 && Math.floor(p.invulnTimer * 18) % 2 === 1) {
      return;
    }

    ctx.save();
    ctx.translate(p.x, p.y);

    // Shield rings around ship
    if (p.shields > 0) {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 9, 0, Math.PI * 2);
      ctx.stroke();

      if (p.shields > 1) {
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.45)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius + 14, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.rotate(p.angle);
    ctx.scale(p.scaleX, p.scaleY);

    this.drawCraftShape(ctx, p.hitFlashTimer > 0);
    ctx.restore();
  }

  private drawCraftShape(ctx: CanvasRenderingContext2D, isFlash: boolean): void {
    // Sleek starfighter silhouette
    ctx.fillStyle = isFlash ? '#FFFFFF' : '#E2E8F0';
    ctx.strokeStyle = isFlash ? '#FFFFFF' : '#94A3B8';
    ctx.lineWidth = 1.5;

    ctx.beginPath();
    ctx.moveTo(19, 0);
    ctx.lineTo(-12, 13);
    ctx.lineTo(-7, 4);
    ctx.lineTo(-14, 0);
    ctx.lineTo(-7, -4);
    ctx.lineTo(-12, -13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Canopy accent
    if (!isFlash) {
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.moveTo(8, 0);
      ctx.lineTo(-2, 4.5);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-2, -4.5);
      ctx.closePath();
      ctx.fill();
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const pt = this.particles[i];
      if (!pt.active) continue;
      const t = pt.life / pt.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, t);

      if (pt.kind === 'ring') {
        const radius = pt.size * (1 - t * 0.72);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 2.5 * t;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size * (0.4 + 0.6 * t), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private renderFloatingTexts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (const ft of this.floatingTexts) {
      const alpha = Math.min(1, (ft.life / ft.maxLife) * 1.5);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  private renderWaveBanner(ctx: CanvasRenderingContext2D): void {
    const t = this.waveBannerTimer / 2.2;
    const alpha = t > 0.8 ? (1 - t) * 5 : Math.min(1, t * 2);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.font = '800 28px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(this.waveBannerText, this.width * 0.5, this.height * 0.24);
    ctx.restore();
  }
}
