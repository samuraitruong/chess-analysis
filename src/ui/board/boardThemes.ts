import type { BoardThemeId } from '../../core/engine/types';

export const BOARD_THEMES: Record<
  BoardThemeId,
  { name: string; light: string; dark: string }
> = {
  slate: { name: 'Studio Slate', light: '#CBD5E1', dark: '#475569' },
  green: { name: 'Tournament Green', light: '#EEEED2', dark: '#769656' },
  walnut: { name: 'Classic Walnut', light: '#F0D9B5', dark: '#B58863' },
  midnight: { name: 'Midnight Blue', light: '#DEE3E6', dark: '#54738E' },
};
