import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { parseStockInsights } from '../data/stockInsights.ts';
import type { InsightsStatus } from '../hooks/useStockInsights.ts';
import { PYPL_DETAILS, PYPL_INSIGHTS_PAYLOAD } from '../test/insights.ts';
import type { StockInsights } from '../types/insights.ts';
import type { DataSource, StockDetails } from '../types/stock.ts';
import InsightsPanel, { INSIGHTS_LABEL, INSIGHTS_LINE_HEIGHT, INSIGHTS_SHORT_LABEL } from './InsightsPanel.tsx';

const PYPL = parseStockInsights(PYPL_INSIGHTS_PAYLOAD);

interface Props {
  status?: InsightsStatus;
  insights?: StockInsights | null;
  details?: StockDetails;
  source?: DataSource;
  error?: { title: string; message: string } | null;
  onRetry?: () => void;
}

function renderPanel({ status = 'loaded', insights = PYPL, details = PYPL_DETAILS, source = 'api', error = null, onRetry = vi.fn() }: Props = {}) {
  return render(
    <InsightsPanel status={status} symbol="PYPL" details={details} insights={insights} error={error} source={source} onRetry={onRetry} />,
  );
}

/** Renders the loaded line and opens its details (the popover) by clicking the line. */
async function renderDetails(props: Props = {}) {
  renderPanel(props);
  await userEvent.click(screen.getByTestId('insights-line'));
  return screen.findByRole('dialog', { name: 'Analyst insights for PYPL' });
}

/** A marker's position along its track, in percent (MUI puts it in a generated class, not inline). */
const leftPercent = (testId: string) => parseFloat(getComputedStyle(screen.getByTestId(testId)).left);

describe('InsightsPanel — one line beside Get data', () => {
  it('condenses the API sample into three signals, with no separate Details control', () => {
    renderPanel();
    const line = screen.getByRole('region', { name: INSIGHTS_LABEL });

    // Names itself briefly — it sits in the stock's header — with the full name for assistive tech.
    const heading = within(line).getByRole('heading', { name: INSIGHTS_LABEL });
    expect(heading).toHaveTextContent(INSIGHTS_SHORT_LABEL);
    expect(screen.getByTestId('insights-rating')).toHaveTextContent('Hold33');
    expect(screen.getByTestId('insights-target')).toHaveTextContent('Target$57.31▲11.9%'); // vs the $51.20 full-day price
    expect(screen.getByTestId('insights-health')).toHaveTextContent('Net debt$3.97B');
    expect(within(line).getAllByRole('button').map((b) => b.getAttribute('data-testid'))).toEqual([
      'insights-rating',
      'insights-target',
      'insights-health',
    ]);
    expect(within(line).queryByRole('button', { name: 'Details' })).not.toBeInTheDocument();
  });

  it('is one slim line', () => {
    renderPanel();
    const line = screen.getByTestId('insights-identity').parentElement!;
    expect(getComputedStyle(line).minHeight).toBe(`${INSIGHTS_LINE_HEIGHT}px`);
    expect(getComputedStyle(line).flexWrap).toBe('wrap'); // wraps rather than clips when short of room
  });

  it('lights the consensus step on the five-bar meter', () => {
    renderPanel();
    const bars = Array.from(screen.getByTestId('rating-meter').children);
    expect(bars.map((bar) => bar.hasAttribute('data-lit'))).toEqual([false, false, true, false, false]); // Hold
  });

  it('splits the balance bar by cash and debt', () => {
    renderPanel();
    const [cash] = Array.from(screen.getByTestId('balance-bar').children);
    expect(parseFloat(getComputedStyle(cash).width)).toBeCloseTo((10.28 / (10.28 + 14.251)) * 100, 0);
  });

  it('names each signal in a full sentence for assistive tech, each opening the details', () => {
    renderPanel();
    expect(screen.getByRole('button', { name: 'Analyst consensus: Hold, 2.98 of 5 from 33 analysts. Show details.' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Mean price target $57.31, 11.9% above the latest $51.20. Show details.' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Net debt $3.97B; cash $10.28B, debt $14.25B, revenue +2.0% YoY, margin 13.8%. Show details.',
      }),
    ).toBeInTheDocument();
  });

  it('says a little more on hover', async () => {
    renderPanel();
    await userEvent.hover(screen.getByTestId('insights-target'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Mean 12-month target · range $36.00 – $80.00 · 11.9% above the latest $51.20',
    );
  });

  it('opens the details from anywhere on the line, marking the line while they are open', async () => {
    renderPanel();
    const line = screen.getByTestId('insights-line');
    expect(getComputedStyle(line).cursor).toBe('pointer');
    expect(line).not.toHaveAttribute('data-open');

    // The "Insights" label is not a signal, yet a click on it opens the details too.
    await userEvent.click(screen.getByTestId('insights-identity'));
    const dialog = await screen.findByRole('dialog', { name: 'Analyst insights for PYPL' });
    expect(line).toHaveAttribute('data-open');
    expect(within(dialog).getByTestId('insights-as-of')).toHaveTextContent('as of Nov 14, 2026, 15:00 UTC');
    expect(within(dialog).getByTestId('insights-disclaimer')).toHaveTextContent('not investment advice');

    await userEvent.click(screen.getByRole('button', { name: 'Close insights details' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(line).not.toHaveAttribute('data-open');
  });

  it('lets the keyboard open the details from any signal, which says so to assistive tech', async () => {
    renderPanel();
    const health = screen.getByTestId('insights-health');
    for (const id of ['insights-rating', 'insights-target', 'insights-health']) {
      expect(screen.getByTestId(id)).toHaveAttribute('aria-haspopup', 'dialog');
      expect(screen.getByTestId(id)).toHaveAttribute('aria-expanded', 'false');
    }

    health.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Analyst insights for PYPL' });
    expect(health).toHaveAttribute('aria-expanded', 'true');
    expect(health).toHaveAttribute('aria-controls', dialog.id);

    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(health).toHaveAttribute('aria-expanded', 'false');
    expect(health).not.toHaveAttribute('aria-controls');
  });

  it('keeps a note line inert: nothing to open without insights', async () => {
    renderPanel({ status: 'unavailable', insights: null });
    const line = screen.getByTestId('insights-line');
    expect(getComputedStyle(line).cursor).not.toBe('pointer');
    await userEvent.click(line);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('never raises an alert, whatever the state', () => {
    for (const status of ['loading', 'loaded', 'unavailable', 'failed'] as const) {
      const { unmount } = renderPanel({ status, error: { title: 'Live API error (HTTP 500)', message: 'x' } });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      unmount();
    }
  });

  it('renders nothing while idle', () => {
    const { container } = renderPanel({ status: 'idle', insights: null });
    expect(container).toBeEmptyDOMElement();
  });

  it('holds the line with placeholders while loading', () => {
    renderPanel({ status: 'loading', insights: null });
    expect(screen.getByRole('region', { name: INSIGHTS_LABEL })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByTestId('insights-loading')).toBeInTheDocument();
  });

  it('says quietly when the source has no insights for the symbol, naming the source', () => {
    const { unmount } = renderPanel({ status: 'unavailable', insights: null, source: 'local' });
    expect(screen.getByTestId('insights-note')).toHaveTextContent('No analyst insights for PYPL in the offline data.');
    unmount();
    renderPanel({ status: 'unavailable', insights: null, source: 'api' });
    expect(screen.getByTestId('insights-note')).toHaveTextContent('No analyst insights for PYPL from the live API.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('treats a snapshot with no sections as no coverage', () => {
    renderPanel({ insights: { symbol: 'PYPL', asOf: '2026-11-14T15:00:55Z' } });
    expect(screen.getByTestId('insights-note')).toHaveTextContent('No analyst insights for PYPL');
  });

  it('offers Retry when the request failed', async () => {
    const onRetry = vi.fn();
    renderPanel({ status: 'failed', insights: null, error: { title: 'Live API timed out', message: 'x' }, onRetry });
    expect(screen.getByTestId('insights-note')).toHaveTextContent('Insights for PYPL couldn’t be loaded — Live API timed out.');
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});

describe('InsightsPanel — partial coverage and edge cases', () => {
  it('shows only the signals whose sections were served (BRK.A-style: balance sheet only)', () => {
    renderPanel({ insights: { symbol: 'PYPL', financialHealth: { totalCash: 347.7e9, totalDebt: 127.3e9 } } });
    expect(screen.queryByTestId('insights-rating')).not.toBeInTheDocument();
    expect(screen.queryByTestId('insights-target')).not.toBeInTheDocument();
    expect(screen.getByTestId('insights-health')).toHaveTextContent('Net cash$220.4B');
    expect(getComputedStyle(screen.getByTestId('insights-line')).cursor).toBe('pointer'); // still opens the details
  });

  it('falls back from net cash to revenue growth, then to margin', () => {
    const { unmount } = renderPanel({ insights: { symbol: 'PYPL', financialHealth: { revenueGrowth: -0.027, profitMargin: 0.06 } } });
    expect(screen.getByTestId('insights-health')).toHaveTextContent('Revenue-2.7%');
    expect(screen.queryByTestId('balance-bar')).not.toBeInTheDocument();
    unmount();
    renderPanel({ insights: { symbol: 'PYPL', financialHealth: { profitMargin: 0.1 } } });
    expect(screen.getByTestId('insights-health')).toHaveTextContent('Margin10.0%');
  });

  it('marks a target below today’s price in red with a down arrow', () => {
    renderPanel({ details: { ...PYPL_DETAILS, fulldayPrice: 60 } });
    const upside = screen.getByTestId('insights-upside');
    expect(upside).toHaveTextContent('▼4.5%');
    expect(getComputedStyle(upside).color).toBe('rgb(198, 40, 40)'); // error.dark
  });

  it('uses the median target without a mean, and drops the upside across currencies', () => {
    renderPanel({ insights: { symbol: 'PYPL', currency: 'EUR', priceTarget: { median: 58 } } });
    expect(screen.getByTestId('insights-target-value')).toHaveTextContent('€58.00');
    expect(screen.getByRole('button', { name: 'Median price target €58.00. Show details.' })).toBeInTheDocument();
    expect(screen.queryByTestId('insights-upside')).not.toBeInTheDocument();
  });

  it('labels a consensus the app does not know verbatim, with no step lit', () => {
    renderPanel({ insights: { symbol: 'PYPL', recommendation: { key: 'outperform' } } });
    expect(screen.getByTestId('insights-rating')).toHaveTextContent('Outperform');
    expect(screen.getByTestId('rating-meter').querySelector('[data-lit]')).toBeNull();
  });

  it('shows the figures without an upside until the lookup’s price is in', () => {
    render(<InsightsPanel status="loaded" symbol="PYPL" insights={PYPL} error={null} source="api" onRetry={vi.fn()} />);
    expect(screen.getByTestId('insights-target-value')).toHaveTextContent('$57.31');
    expect(screen.queryByTestId('insights-upside')).not.toBeInTheDocument();
  });

  it('flags mock insights on the line and in the details, and swaps the disclaimer', async () => {
    const dialog = await renderDetails({ insights: { ...PYPL, synthetic: true } });
    expect(screen.getByTestId('insights-mock-mark')).toBeInTheDocument();
    expect(within(dialog).getByTestId('synthetic-badge')).toBeInTheDocument();
    expect(within(dialog).getByTestId('insights-disclaimer')).toHaveTextContent('Mock figures for offline testing');
  });

  it('does not flag real insights', async () => {
    const dialog = await renderDetails();
    expect(screen.queryByTestId('insights-mock-mark')).not.toBeInTheDocument();
    expect(within(dialog).queryByTestId('synthetic-badge')).not.toBeInTheDocument();
  });
});

describe('InsightsPanel — the details popover', () => {
  it('places the mean rating on the 1–5 scale, labelling 1, 3 and 5', async () => {
    await renderDetails();
    const scale = screen.getByRole('img', { name: /Mean rating 2\.98 on a scale from 1 \(Strong Buy\) to 5 \(Sell\): Hold/ });
    expect(scale).toHaveTextContent('Strong BuyHoldSell');
    expect(leftPercent('rating-scale-marker-mean')).toBeCloseTo(49.42, 1); // (2.97674 − 1) / 4
    expect(screen.getByTestId('insights-consensus')).toHaveTextContent('33 analyst opinions, averaging 2.98 — Hold.');
    // The scale's key never breaks inside "1 = Strong Buy" or "5 = Sell".
    expect(screen.getByTestId('insights-consensus').textContent).toContain('1\u00a0=\u00a0Strong\u00a0Buy, 5\u00a0=\u00a0Sell.');
  });

  it('draws the target range with the mean, the median and today’s price on it', async () => {
    await renderDetails();
    expect(
      screen.getByRole('img', {
        name: 'Analyst price targets from $36.00 to $80.00, mean $57.31, median $58.00; latest price $51.20.',
      }),
    ).toBeInTheDocument();
    expect(leftPercent('target-range-marker-median')).toBeCloseTo(50, 1); // (58 − 36) / (80 − 36)
    expect(leftPercent('target-range-marker-price')).toBeCloseTo(34.55, 1);
    expect(leftPercent('target-range-marker-mean')).toBeCloseTo(48.44, 1);
    expect(screen.getByTestId('insights-target-sentence')).toHaveTextContent(
      'The mean target is 11.9% above the latest full-day price of $51.20.',
    );
  });

  it('keys the markers as rows of label and value, like cash and debt', async () => {
    await renderDetails();
    const rows = Array.from(screen.getByTestId('insights-target-key').children);
    expect(rows.map((row) => row.textContent)).toEqual(['Mean$57.31', 'Median$58.00', 'Latest$51.20']);
    for (const row of rows) expect(getComputedStyle(row).display).toBe('grid');
  });

  it('lists a bare low / high when the range is incomplete', async () => {
    await renderDetails({ insights: { symbol: 'PYPL', priceTarget: { mean: 57, low: 36 } } });
    expect(screen.queryByTestId('target-range')).not.toBeInTheDocument();
    expect(screen.getByTestId('insights-target-block')).toHaveTextContent('Low $36.00');
  });

  it('widens the range to take in a price outside it, and says the target is below', async () => {
    await renderDetails({ details: { ...PYPL_DETAILS, fulldayPrice: 90 } });
    const target = screen.getByTestId('insights-target-block');
    expect(target).toHaveTextContent('Low $36.00');
    expect(target).toHaveTextContent('Now $90.00');
    expect(leftPercent('target-range-marker-price')).toBe(100);
    expect(screen.getByTestId('insights-target-sentence')).toHaveTextContent('36.3% below');
  });

  it('sets cash against debt in plain words', async () => {
    await renderDetails();
    expect(screen.getByRole('img', { name: 'Total cash $10.28B, total debt $14.25B' })).toBeInTheDocument();
    expect(screen.getByTestId('insights-health-summary')).toHaveTextContent(
      'Debt exceeds cash by $3.97B. Revenue +2.0% year over year. Profit margin 13.8%.',
    );
  });
});
