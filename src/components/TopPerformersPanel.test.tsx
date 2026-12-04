import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import sectorJson from '../../public/data/sector.json';
import lastYearLargeJson from '../../public/data/sector-technology-last-year-large.json';
import technologyJson from '../test/sector-technology-otc.json';
import { SectorNotFoundError, type SectorProvider } from '../data/providers/SectorProvider.ts';
import { LiveApiError } from '../data/providers/StockProvider.ts';
import { parseSectorList, parseTopPerformers } from '../data/sectors.ts';
import { DEFAULT_TOP_PERFORMERS_QUERY, type TopPerformersQuery } from '../types/sector.ts';
import type { DataSource } from '../types/stock.ts';
import TopPerformersPanel, { type TopPerformersPanelProps } from './TopPerformersPanel.tsx';

const SECTORS = parseSectorList(sectorJson);
/** Technology today among mid & large caps: the OTC-heavy capture, for the session's warnings. */
const TECH = parseTopPerformers(technologyJson);
/** Technology over the past year among large caps: the real capture. */
const TECH_LAST_YEAR_LARGE = parseTopPerformers(lastYearLargeJson);

function provider(over: Partial<SectorProvider> = {}): SectorProvider {
  return {
    getSectors: vi.fn(async () => SECTORS),
    getTopPerformers: vi.fn(async (key: string, query: TopPerformersQuery) => {
      if (key === 'technology' && query.period === 'today' && query.market === 'mid-large') return TECH;
      if (key === 'technology' && query.period === 'last-year' && query.market === 'large') return TECH_LAST_YEAR_LARGE;
      throw new SectorNotFoundError(key, 'the live API', query);
    }),
    ...over,
  };
}

type Props = Partial<TopPerformersPanelProps> & { initialSector?: string | null; initialQuery?: TopPerformersQuery };

/** The panel with its sector, period and market held in state, as App holds them. */
function Harness({ initialSector = null, initialQuery = DEFAULT_TOP_PERFORMERS_QUERY, ...props }: Props) {
  const [sectorKey, setSectorKey] = useState<string | null>(initialSector);
  const [query, setQuery] = useState<TopPerformersQuery>(initialQuery);
  return (
    <TopPerformersPanel
      provider={props.provider ?? provider()}
      source={(props.source ?? 'api') as DataSource}
      sectorKey={sectorKey}
      onSectorChange={setSectorKey}
      query={query}
      onQueryChange={setQuery}
      onPick={props.onPick ?? vi.fn()}
      {...props}
    />
  );
}

describe('TopPerformersPanel', () => {
  it('opens on the preferred sector, its chip checked among all the sectors', async () => {
    render(<Harness />);
    const group = await screen.findByRole('radiogroup', { name: 'Sector' });
    const chips = within(group).getAllByRole('radio');
    expect(chips).toHaveLength(11);
    expect(within(group).getByRole('radio', { checked: true })).toHaveTextContent('Technology');
    expect(await screen.findByTestId('performer-AACAF')).toBeInTheDocument();
  });

  it('lists the ranking as cards, best first, with when and what qualified', async () => {
    render(<Harness />);
    const grid = await screen.findByRole('list', { name: 'Top performers in Technology, today among mid & large caps' });
    const symbols = within(grid)
      .getAllByTestId('performer-symbol')
      .map((el) => el.textContent);
    expect(symbols).toEqual(['AACAF', 'HPHTF', 'FJTSF', 'WTCHF', 'HUBS', 'BILL', 'QLYS', 'ERIXF', 'ADYYF', 'ASMXF']);
    expect(screen.getByTestId('top-performers-freshness')).toHaveTextContent('Updated Nov 17, 2026, 01:23 UTC · next 02:00 UTC');
    expect(screen.getByTestId('top-performers-market-state')).toHaveTextContent('Market closed');
    expect(screen.getByTestId('top-performers-filters')).toHaveTextContent(
      'Technology · Mid & large caps (≥ $2B) · price ≥ $5.00 · US · ranked by today’s change · click a stock to look it up',
    );
    // Seven of the ten moves rest on thin or old trades: said once, under the cards.
    expect(screen.getByTestId('top-performers-caution')).toHaveTextContent('Fewer than 10K shares traded');
  });

  it('switches sector from its chip, and says so quietly when there is no ranking', async () => {
    render(<Harness />);
    await screen.findByTestId('performer-AACAF');

    await userEvent.click(screen.getByRole('radio', { name: 'Energy' }));
    expect(screen.getByRole('radio', { name: 'Energy' })).toHaveAttribute('aria-checked', 'true');
    expect(await screen.findByTestId('top-performers-note')).toHaveTextContent('No top performers for Energy today among mid & large caps from the live API.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByTestId('performer-grid')).not.toBeInTheDocument();
  });

  it('reports a chip click to its owner rather than choosing by itself', async () => {
    const onSectorChange = vi.fn();
    render(<TopPerformersPanel provider={provider()} source="api" sectorKey={null} onSectorChange={onSectorChange} onPick={vi.fn()} />);
    await userEvent.click(await screen.findByRole('radio', { name: 'Energy' }));
    expect(onSectorChange).toHaveBeenCalledWith('energy');
    expect(screen.getByRole('radio', { name: 'Technology' })).toHaveAttribute('aria-checked', 'true'); // still the owner's choice
  });

  it('keeps a sector chosen before, and words the note for the offline data', async () => {
    render(<Harness initialSector="energy" source="local" />);
    expect(await screen.findByTestId('top-performers-note')).toHaveTextContent('No top performers for Energy today among mid & large caps in the offline data.');
  });

  it('looks a stock up from its card, and highlights the one looked up', async () => {
    const onPick = vi.fn();
    render(<Harness onPick={onPick} activeSymbol="HUBS" />);
    const hubs = await screen.findByRole('button', { name: /^#5 HUBS/ });
    expect(hubs).toHaveAttribute('aria-current', 'true');
    await userEvent.click(screen.getByRole('button', { name: /^#6 BILL/ }));
    expect(onPick).toHaveBeenCalledWith('BILL');
  });

  it('offers no lookup for stocks the source cannot resolve, and says why', async () => {
    render(<Harness source="local" canLookUp={(symbol) => symbol === 'HUBS'} />);
    await screen.findByTestId('performer-AACAF');
    expect(screen.getAllByRole('button').filter((b) => b.dataset.testid?.startsWith('performer-'))).toHaveLength(1);
    expect(screen.getByTestId('top-performers-offline-note')).toHaveTextContent('9 of these 10 stocks can’t be looked up in the offline data.');
  });

  it('drops the "click a stock" hint when none can be looked up', async () => {
    render(<Harness source="local" canLookUp={() => false} />);
    await screen.findByTestId('performer-AACAF');
    expect(screen.getByTestId('top-performers-filters')).not.toHaveTextContent('click a stock');
    expect(screen.getByTestId('top-performers-offline-note')).toHaveTextContent('None of these stocks can be looked up in the offline data.');
  });

  it('holds its place with placeholders while loading', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    render(<Harness provider={provider({ getTopPerformers: async () => (await gate, TECH) })} />);
    expect(screen.getByTestId('sector-chips-loading')).toBeInTheDocument();
    expect(await screen.findByTestId('top-performers-loading')).toHaveAttribute('aria-busy', 'true');
    release();
    expect(await screen.findByTestId('performer-AACAF')).toBeInTheDocument();
  });

  it('offers Retry when the sectors cannot be loaded', async () => {
    const getSectors = vi.fn<SectorProvider['getSectors']>().mockRejectedValueOnce(new LiveApiError('unreachable', 'down')).mockResolvedValue(SECTORS);
    const p = provider({ getSectors });
    render(<Harness provider={p} />);
    expect(await screen.findByTestId('top-performers-note')).toHaveTextContent('Sectors couldn’t be loaded — Live API unreachable.');
    await userEvent.click(screen.getByTestId('sectors-retry'));
    expect(await screen.findByTestId('performer-AACAF')).toBeInTheDocument();
  });

  it('offers Retry when a ranking fails, and says so when nothing qualified', async () => {
    const getTopPerformers = vi
      .fn<SectorProvider['getTopPerformers']>()
      .mockRejectedValueOnce(new LiveApiError('timeout', 'slow'))
      .mockResolvedValue({ ...TECH, performers: [] });
    render(<Harness provider={provider({ getTopPerformers })} />);
    expect(await screen.findByTestId('top-performers-note')).toHaveTextContent(
      'Top performers for Technology couldn’t be loaded — Live API timed out.',
    );
    await userEvent.click(screen.getByTestId('top-performers-retry'));
    expect(await screen.findByText('No Technology stocks qualified for the ranking today among mid & large caps.')).toBeInTheDocument();
  });

  describe('period and market', () => {
    it('start on today among mid & large caps, as toggles under the sectors', async () => {
      render(<Harness />);
      const period = await screen.findByRole('group', { name: 'Period' });
      const market = screen.getByRole('group', { name: 'Market cap' });
      expect(within(period).getAllByRole('button').map((b) => b.textContent)).toEqual(['Today', 'Past year']);
      expect(within(market).getAllByRole('button').map((b) => b.textContent)).toEqual(['Small', 'Mid', 'Mid + Large', 'Large']);
      expect(within(period).getByRole('button', { pressed: true })).toHaveTextContent('Today');
      expect(within(market).getByRole('button', { pressed: true })).toHaveTextContent('Mid + Large');
      // Under the sectors, above the ranking.
      const chips = screen.getByRole('radiogroup', { name: 'Sector' });
      expect(chips.compareDocumentPosition(period)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
      expect(period.compareDocumentPosition(await screen.findByTestId('performer-grid'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });

    it('ask for the ranking picked: 52-week moves, today’s beneath, and no session warnings', async () => {
      const p = provider();
      render(<Harness provider={p} />);
      await screen.findByTestId('performer-AACAF');
      expect(screen.getByTestId('top-performers-caution')).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Past year' }));
      // Nothing for past year among mid & large caps: said so, naming what was asked for.
      expect(await screen.findByTestId('top-performers-note')).toHaveTextContent(
        'No top performers for Technology over the past year among mid & large caps from the live API.',
      );
      await userEvent.click(screen.getByRole('button', { name: 'Large' }));
      const grid = await screen.findByRole('list', { name: 'Top performers in Technology, over the past year among large caps' });
      expect(within(grid).getAllByTestId('performer-symbol')[0]).toHaveTextContent('YZOFF');
      expect(within(grid).getAllByTestId('performer-change')[0]).toHaveTextContent('+2109.71%');
      expect(within(grid).getAllByTestId('performer-secondary-change')[1]).toHaveTextContent('Today-2.83%');
      expect(screen.getByTestId('top-performers-filters')).toHaveTextContent(
        'Technology · Large caps (≥ $10B) · price ≥ $5.00 · US · ranked by 52-week change',
      );
      expect(screen.queryByTestId('top-performers-caution')).not.toBeInTheDocument();
      expect(p.getTopPerformers).toHaveBeenLastCalledWith('technology', { period: 'last-year', market: 'large' });

      // The choice holds across sectors.
      await userEvent.click(screen.getByRole('radio', { name: 'Energy' }));
      expect(await screen.findByTestId('top-performers-note')).toHaveTextContent(
        'No top performers for Energy over the past year among large caps from the live API.',
      );
      expect(p.getTopPerformers).toHaveBeenLastCalledWith('energy', { period: 'last-year', market: 'large' });
    });

    it('report a toggle to their owner rather than choosing by themselves, and cannot be un-checked', async () => {
      const onQueryChange = vi.fn();
      render(
        <TopPerformersPanel provider={provider()} source="api" sectorKey={null} onSectorChange={vi.fn()} onPick={vi.fn()} onQueryChange={onQueryChange} />,
      );
      await userEvent.click(await screen.findByRole('button', { name: 'Small' }));
      expect(onQueryChange).toHaveBeenCalledWith({ period: 'today', market: 'small' });
      expect(screen.getByRole('button', { name: 'Mid + Large' })).toHaveAttribute('aria-pressed', 'true'); // still the owner's choice

      await userEvent.click(screen.getByRole('button', { name: 'Today' })); // already checked
      expect(onQueryChange).toHaveBeenCalledTimes(1);
    });

    it('hint at each bucket’s usual bounds on hover', async () => {
      render(<Harness />);
      await userEvent.hover(await screen.findByRole('button', { name: 'Mid' }));
      expect(await screen.findByRole('tooltip')).toHaveTextContent('Mid caps: market cap $2B–$10B');
    });

    it('are not offered without an owner to tell, nor before the sectors are in', async () => {
      const { unmount } = render(<TopPerformersPanel provider={provider()} source="api" sectorKey={null} onSectorChange={vi.fn()} onPick={vi.fn()} />);
      await screen.findByTestId('performer-AACAF');
      expect(screen.queryByRole('group', { name: 'Period' })).not.toBeInTheDocument();
      unmount();

      render(<Harness provider={provider({ getSectors: () => new Promise(() => {}) })} />);
      expect(screen.getByTestId('sector-chips-loading')).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: 'Period' })).not.toBeInTheDocument();
    });
  });
});
