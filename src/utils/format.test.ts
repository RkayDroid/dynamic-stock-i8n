import { describe, expect, it } from 'vitest';
import {
  describeCandle,
  describeCurrency,
  describeExchange,
  describeInterval,
  formatCompactPrice,
  formatFractionPercent,
  formatMarket,
  formatPrice,
  formatQuantity,
  formatSignedAmount,
  formatSignedPercent,
  formatUtcTimestamp,
} from './format.ts';

describe('formatPrice', () => {
  it('formats in the given currency with two decimals', () => {
    expect(formatPrice(347.725, 'USD')).toBe('$347.73');
    expect(formatPrice(12.5, 'EUR')).toBe('€12.50');
    expect(formatPrice(1234.5, 'GBP')).toBe('£1,234.50');
  });

  it('defaults to USD', () => {
    expect(formatPrice(282.5)).toBe('$282.50');
  });

  it('renders well-formed but unknown codes the way Intl does', () => {
    expect(formatPrice(1, 'QQQ')).toBe('QQQ\u00a01.00'); // Intl separates with a no-break space
  });

  it('falls back to "amount CODE" for malformed codes instead of throwing', () => {
    expect(formatPrice(10, 'NOPE')).toBe('10.00 NOPE');
    expect(formatPrice(10, '')).toBe('10.00 ');
  });
});

describe('describeExchange', () => {
  it('names known exchange codes case-insensitively', () => {
    expect(describeExchange('NMS')).toBe('NASDAQ Global Select Market');
    expect(describeExchange('nyq')).toBe('New York Stock Exchange');
  });

  it('is undefined for unknown codes', () => {
    expect(describeExchange('XXX')).toBeUndefined();
  });
});

describe('formatMarket', () => {
  it('humanises snake_case identifiers, upper-casing short region tokens', () => {
    expect(formatMarket('us_market')).toBe('US Market');
    expect(formatMarket('gb_market')).toBe('GB Market');
    expect(formatMarket('crypto_market')).toBe('Crypto Market');
  });

  it('tolerates stray separators and already-clean values', () => {
    expect(formatMarket('__us__market__')).toBe('US Market');
    expect(formatMarket('Nasdaq')).toBe('Nasdaq');
  });
});

describe('describeCurrency', () => {
  it('describes well-known codes', () => {
    expect(describeCurrency('USD')).toBe('US Dollar');
    expect(describeCurrency('eur')).toBe('Euro');
  });

  it('is undefined for unknown or invalid codes', () => {
    expect(describeCurrency('ZZZ')).toBeUndefined();
    expect(describeCurrency('not a code')).toBeUndefined();
  });
});

describe('describeInterval', () => {
  it('describes the API sampling intervals', () => {
    expect(describeInterval('1h')).toBe('hourly');
    expect(describeInterval('1d')).toBe('daily');
    expect(describeInterval('1wk')).toBe('weekly');
    expect(describeInterval('2wk')).toBe('every 2 weeks');
    expect(describeInterval('1mo')).toBe('monthly');
    expect(describeInterval('15m')).toBe('every 15 minutes');
  });

  it('returns unknown formats unchanged', () => {
    expect(describeInterval('tick')).toBe('tick');
    expect(describeInterval('')).toBe('');
  });
});

describe('describeCandle', () => {
  it('reads out the close, then high/low, in the given currency', () => {
    expect(describeCandle({ label: 'Oct 21, 2026', high: 283, low: 274.7, price: 282.5 })).toBe(
      'Oct 21, 2026: close $282.50 (high $283.00, low $274.70)',
    );
    expect(describeCandle({ label: 'd', high: 2, low: 0.5, price: 1.5 }, 'EUR')).toBe(
      'd: close €1.50 (high €2.00, low €0.50)',
    );
  });
});

describe('formatSignedAmount', () => {
  it('signs an amount with + or a true minus, in its currency', () => {
    expect(formatSignedAmount(5076.6, 'USD')).toBe('+$5,076.60');
    expect(formatSignedAmount(-3, 'EUR')).toBe('−€3.00');
    expect(formatSignedAmount(0, 'INR')).toBe('₹0.00');
  });
});

describe('formatQuantity', () => {
  it('shows whole and fractional shares, grouped, up to six decimals', () => {
    expect(formatQuantity(20)).toBe('20');
    expect(formatQuantity(2.5)).toBe('2.5');
    expect(formatQuantity(1234.125)).toBe('1,234.125');
    expect(formatQuantity(0.1234567)).toBe('0.123457');
  });
});

describe('formatSignedPercent', () => {
  it('signs positives, keeps the minus, two decimals', () => {
    expect(formatSignedPercent(1.254)).toBe('+1.25%');
    expect(formatSignedPercent(-0.8)).toBe('-0.80%');
    expect(formatSignedPercent(0)).toBe('0.00%');
  });
});

describe('formatSignedPercent with digits', () => {
  it('keeps two decimals by default and takes another precision', () => {
    expect(formatSignedPercent(11.94)).toBe('+11.94%');
    expect(formatSignedPercent(11.94, 1)).toBe('+11.9%');
    expect(formatSignedPercent(-3.25, 1)).toBe('-3.3%');
  });
});

describe('formatFractionPercent', () => {
  it('turns a fraction into a percentage', () => {
    expect(formatFractionPercent(0.13783)).toBe('13.8%');
    expect(formatFractionPercent(0.02, 0)).toBe('2%');
    expect(formatFractionPercent(-0.3)).toBe('-30.0%');
  });
});

describe('formatCompactPrice', () => {
  it('abbreviates large amounts in the currency', () => {
    expect(formatCompactPrice(10279999488, 'USD')).toBe('$10.28B');
    expect(formatCompactPrice(10279999488 - 14250999808, 'USD')).toBe('-$3.97B');
    expect(formatCompactPrice(523_000)).toBe('$523K');
    expect(formatCompactPrice(14.25e9, 'EUR')).toBe('€14.25B');
  });

  it('falls back for codes Intl rejects', () => {
    expect(formatCompactPrice(2.5e9, 'not-a-code')).toBe('2.5B not-a-code');
  });
});

describe('formatUtcTimestamp', () => {
  it('shows the moment in UTC to the minute', () => {
    expect(formatUtcTimestamp('2026-11-14T15:00:55Z')).toBe('Nov 14, 2026, 15:00 UTC');
    expect(formatUtcTimestamp('2026-11-14T23:30:00-05:00')).toBe('Nov 15, 2026, 04:30 UTC');
  });

  it('returns unparseable input unchanged', () => {
    expect(formatUtcTimestamp('soon')).toBe('soon');
  });
});

