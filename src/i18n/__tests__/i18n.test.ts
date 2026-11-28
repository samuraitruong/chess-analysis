import { afterEach, describe, expect, it } from 'vitest';
import { generateCoachFeedback } from '../../core/review/coachFeedback';
import { getLocale, setLocale, translate } from '../index';
import { en } from '../en';
import { vi } from '../vi';

describe('i18n', () => {
  afterEach(() => {
    setLocale('en');
  });

  it('has complete Vietnamese translations for every English key', () => {
    const enKeys = Object.keys(en);
    const viKeys = Object.keys(vi);
    expect(viKeys.sort()).toEqual(enKeys.sort());
  });

  it('switches locale, interpolates variables, and translates coach feedback', () => {
    expect(getLocale()).toBe('en');
    expect(translate('class.blunder')).toBe('Blunder');

    setLocale('vi');
    expect(getLocale()).toBe('vi');
    expect(translate('class.blunder')).toBe('Sai Lầm Nghiêm Trọng');
    expect(translate('review.running', { done: 4, total: 20 })).toBe('Đang phân tích... 4/20');

    const coachText = generateCoachFeedback({
      classification: 'miss',
      san: 'Kh1',
      bestSan: 'Qh7#',
      bestReplySan: null,
      evalAfterDisplay: '+1.2',
      openingName: null,
      bestScoreTypeBefore: 'mate',
      bestScoreBefore: 1,
    });
    expect(coachText).toContain('bỏ lỡ cơ hội chiếu hết');
  });
});
