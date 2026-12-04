import { useCallback, useMemo, useState } from 'react';
import { Box, Paper, Typography } from '@mui/material';
import type { PatternValueMode } from '../charts/patternChartLayout.ts';
import { usePatternLookup, type UsePatternLookupOptions } from '../hooks/usePatternLookup.ts';
import { PATTERN_MAX_DATES, patternWindow } from '../services/patternAnalytics.ts';
import type { StockService } from '../services/stockService.ts';
import { LAYOUT } from '../layout.ts';
import { DEFAULT_PERFORMANCE_PERIOD, performancePeriodLabel, type PerformancePeriod } from '../types/performance.ts';
import type { DataSource } from '../types/stock.ts';
import ErrorBanner from './ErrorBanner.tsx';
import LoadingIndicator from './LoadingIndicator.tsx';
import PatternResults from './PatternResults.tsx';
import PatternToolbar from './PatternToolbar.tsx';
import SymbolAutocomplete, { SYMBOL_FIELD_HINT, type SymbolSearchConfig } from './SymbolAutocomplete.tsx';

export interface PatternsPageProps {
  service: StockService;
  /** App-wide data source. */
  source: DataSource;
  /** Today's date (`YYYY-MM-DD`): the upper bound of every reference date. */
  today: string;
  /** Symbol to start with, e.g. the one last looked up on the Analysis view. */
  initialSymbol?: string;
  lookupOptions?: UsePatternLookupOptions;
  /** Type-ahead for the symbol field; without it the field is a plain text box. */
  symbolSearch?: SymbolSearchConfig;
}

/** Accessible name of the results panel. */
export const PATTERNS_PANEL_LABEL = 'Price patterns';

const EMPTY_DATES = Array.from({ length: PATTERN_MAX_DATES }, () => '');

/**
 * The Patterns view: one symbol, one period, up to four reference dates — each window fetched
 * from `/historic` and overlaid on a shared axis so recurring shapes stand out. As elsewhere,
 * results belong to what they were fetched for: changing the symbol, a date or the period
 * hides them until Find patterns is clicked again.
 */
export default function PatternsPage({
  service,
  source,
  today,
  initialSymbol = '',
  lookupOptions,
  symbolSearch,
}: PatternsPageProps) {
  const { details, period: loadedPeriod, results, loading, pendingPeriod, error, find, reset } = usePatternLookup(
    service,
    lookupOptions,
  );
  const [symbol, setSymbol] = useState(initialSymbol);
  const [dates, setDates] = useState<string[]>(EMPTY_DATES);
  const [period, setPeriod] = useState<PerformancePeriod>(DEFAULT_PERFORMANCE_PERIOD);
  const [mode, setMode] = useState<PatternValueMode>('price');

  const changeSymbol = useCallback(
    (next: string) => {
      setSymbol(next);
      reset();
    },
    [reset],
  );

  const changeDate = useCallback(
    (index: number, value: string) => {
      setDates((prev) => prev.map((d, i) => (i === index ? value : d)));
      reset();
    },
    [reset],
  );

  /** A period is made of different units (Mondays, months, years…), so its picks start afresh. */
  const changePeriod = useCallback(
    (next: PerformancePeriod) => {
      setPeriod(next);
      setDates(EMPTY_DATES);
      reset();
    },
    [reset],
  );

  const picked = useMemo(
    () => dates.map((d) => d.trim()).filter(Boolean).map((start) => patternWindow(period, start, today)),
    [dates, period, today],
  );
  const runFind = useCallback(() => void find(symbol, picked, period, source), [find, symbol, picked, period, source]);

  const company = details?.displayName ?? details?.longName;

  return (
    <Box component="main" aria-label="Patterns" data-testid="patterns-page" sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Paper sx={{ px: 2, py: 1.5 }}>
        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.5, flexWrap: { xs: 'wrap', md: 'nowrap' } }}>
          <SymbolAutocomplete
            value={symbol}
            onChange={changeSymbol}
            search={symbolSearch}
            hint={SYMBOL_FIELD_HINT}
            required
            fullWidth={false}
            inputTestId="pattern-symbol"
            sx={{ width: { xs: '100%', md: LAYOUT.symbolInput }, flexShrink: 0 }}
          />
          <Typography variant="caption" color="textSecondary" sx={{ pt: 1.25 }}>
            Pick a period and up to {PATTERN_MAX_DATES} of its units — days, weeks, months or years — then click Find
            patterns to overlay the symbol's price path over each. Windows must not overlap.
          </Typography>
        </Box>
      </Paper>

      <Paper
        component="section"
        aria-label={PATTERNS_PANEL_LABEL}
        data-testid="patterns-panel"
        sx={{ display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
      >
        <PatternToolbar
          dates={dates}
          onDateChange={changeDate}
          maxDate={today}
          period={period}
          onPeriodChange={changePeriod}
          onAction={runFind}
          disabled={symbol.trim().length === 0}
          loading={loading}
        />

        {error && (
          <Box sx={{ p: 2 }}>
            <ErrorBanner error={error} />
          </Box>
        )}

        {loading && (
          <Box sx={{ p: 2, pt: 0 }}>
            <LoadingIndicator
              symbol={symbol.trim().toUpperCase()}
              subject="price patterns"
              caption={`Retrieving the past ${
                pendingPeriod ? performancePeriodLabel(pendingPeriod).toLowerCase() : 'period'
              } for ${picked.length} ${picked.length === 1 ? 'reference date' : 'reference dates'}`}
              py={3}
            />
          </Box>
        )}

        {!loading && !error && !results && (
          <Typography variant="body2" color="textSecondary" sx={{ p: 2 }} data-testid="patterns-hint">
            Each picked date becomes one line: the symbol's closing prices over that period, aligned by hour of the
            day, day of the week, week of the month or month of the year, so the windows can be compared side by side.
          </Typography>
        )}

        {results && !loading && loadedPeriod && (
          <>
            {details && (
              <Typography variant="caption" color="textSecondary" sx={{ px: 1.5, pt: 1 }} data-testid="pattern-symbol-caption">
                {details.symbol}
                {company ? ` · ${company}` : ''}
              </Typography>
            )}
            <PatternResults results={results} period={loadedPeriod} currency={details?.currency} mode={mode} onModeChange={setMode} />
          </>
        )}
      </Paper>
    </Box>
  );
}
