export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export interface HudSnapshot {
  gameState: GameState;
  score: number;
  highScore: number;
  isNewRecord: boolean;
  hp: number;
  maxHp: number;
  shields: number;
  wave: number;
  combo: number;
  comboTimerRatio: number; // 0 to 1
  dashCooldownRatio: number; // 0 = ready, 1 = full cooldown
  coresCollected: number;
  meteorsShattered: number;
  survivalSeconds: number;
}
