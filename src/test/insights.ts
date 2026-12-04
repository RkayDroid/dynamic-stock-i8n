import type { StockDetails } from '../types/stock.ts';

/** The sample `/stock/PYPL/insights` response from the API description, verbatim. */
export const PYPL_INSIGHTS_PAYLOAD = {
  ticker: 'PYPL',
  symbol: 'PYPL',
  asOf: '2026-11-14T15:00:55Z',
  currency: 'USD',
  financialCurrency: 'USD',
  recommendation: { recommendationKey: 'hold', recommendationMean: 2.97674, numberOfAnalystOpinions: 33 },
  priceTarget: { targetHighPrice: 80, targetLowPrice: 36, targetMeanPrice: 57.31364, targetMedianPrice: 58 },
  financialHealth: { totalCash: 10279999488, totalDebt: 14250999808, revenueGrowth: 0.02, profitMargins: 0.13783 },
};

/** PYPL's `/stock` details for the tests (price chosen for round upside figures: 57.31364 / 51.2 → +11.9 %). */
export const PYPL_DETAILS: StockDetails = {
  symbol: 'PYPL',
  displayName: 'PayPal',
  longName: 'PayPal Holdings, Inc.',
  currency: 'USD',
  fulldayPrice: 51.2,
};
