import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import lastYearLargeJson from '../../public/data/sector-technology-last-year-large.json';
import midLargeJson from '../../public/data/sector-technology-today-mid-large.json';
import technologyJson from '../test/sector-technology-otc.json';
import { parseTopPerformers } from '../data/sectors.ts';
import { describePerformers, type PerformerView } from '../services/sectorAnalytics.ts';
import PerformerCard from './PerformerCard.tsx';

const VIEWS = Object.fromEntries(describePerformers(parseTopPerformers(technologyJson)).map((v) => [v.symbol, v]));
const HUBS = VIEWS.HUBS;
const AACAF = VIEWS.AACAF;
const viewsOf = (json: unknown) => Object.fromEntries(describePerformers(parseTopPerformers(json)).map((v) => [v.symbol, v]));
const TODAY = viewsOf(midLargeJson);
const LAST_YEAR = viewsOf(lastYearLargeJson);

describe('PerformerCard', () => {
  it('shows who, how much it moved, and what the move rests on', () => {
    render(<PerformerCard view={HUBS} />);
    const card = screen.getByTestId('performer-HUBS');
    expect(within(card).getByTestId('performer-rank')).toHaveTextContent('5');
    expect(within(card).getByTestId('performer-symbol')).toHaveTextContent('HUBS');
    expect(within(card).getByTestId('performer-name')).toHaveTextContent('HubSpot, Inc.');
    expect(within(card).getByTestId('performer-change')).toHaveTextContent('+6.78%');
    expect(within(card).getByTestId('performer-price')).toHaveTextContent('$231.98');
    expect(within(card).getByTestId('performer-change-amount')).toHaveTextContent('+$14.73');
    expect(within(card).getByTestId('performer-market-cap')).toHaveTextContent('$11.33B');
    expect(within(card).getByTestId('performer-volume')).toHaveTextContent('2.2M');
    expect(within(card).getByTestId('performer-venue')).toHaveTextContent('NYSE');
    // A sound move: nothing marked.
    expect(within(card).queryByTestId('performer-stale')).not.toBeInTheDocument();
    expect(within(card).getByTestId('performer-volume')).not.toHaveAttribute('data-warn');
  });

  it('draws the move as a bar against the sector’s biggest', () => {
    render(<PerformerCard view={HUBS} />);
    expect(parseFloat(screen.getByTestId('performer-bar').style.width || getComputedStyle(screen.getByTestId('performer-bar')).width)).toBeCloseTo(
      HUBS.share * 100,
      1,
    );
  });

  it('marks the facts that make a move doubtful, where they stand, with a fainter bar', () => {
    const { unmount } = render(<PerformerCard view={HUBS} />);
    const soundBar = getComputedStyle(screen.getByTestId('performer-bar')).backgroundColor;
    unmount();

    render(<PerformerCard view={AACAF} />);
    expect(screen.getByTestId('performer-volume')).toHaveAttribute('data-warn', 'true');
    expect(screen.getByTestId('performer-volume')).toHaveTextContent('100');
    expect(screen.getByTestId('performer-stale')).toHaveTextContent('Nov 13');
    expect(screen.getByTestId('performer-venue')).toHaveTextContent('OTC Pink');
    expect(getComputedStyle(screen.getByTestId('performer-bar')).backgroundColor).not.toBe(soundBar);
    // The reason is in the card's name for assistive tech.
    expect(screen.getByRole('article')).toHaveAccessibleName(
      '#1 AACAF, AAC Technologies Holdings Inc.: up 22.71% today at $5.62. Only 100 shares traded; last traded Nov 13, before the latest session.',
    );
  });

  it('looks the stock up on a click or from the keyboard', async () => {
    const onPick = vi.fn();
    render(<PerformerCard view={HUBS} onPick={onPick} />);
    const card = screen.getByRole('button', { name: /^#5 HUBS, HubSpot, Inc\.: up 6\.78% today at \$231\.98\. Look up HUBS\.$/ });

    await userEvent.click(card);
    card.focus();
    await userEvent.keyboard('{Enter}');
    expect(onPick).toHaveBeenCalledTimes(2);
    expect(onPick).toHaveBeenCalledWith('HUBS');
  });

  it('is a plain, unclickable card without a lookup', () => {
    render(<PerformerCard view={HUBS} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('article')).not.toHaveAccessibleName(/Look up/);
  });

  it('marks the stock currently looked up', () => {
    render(<PerformerCard view={HUBS} onPick={vi.fn()} active />);
    expect(screen.getByRole('button')).toHaveAttribute('aria-current', 'true');
  });

  it('shows a fall, and leaves out what was not served', () => {
    const down: PerformerView = {
      rank: 3,
      symbol: 'DOWN',
      currency: 'EUR',
      price: 9,
      metric: 'changePercent',
      change: -1,
      changePercent: -10,
      direction: 'down',
      share: 1,
      thin: false,
      stale: false,
      cautious: false,
    };
    render(<PerformerCard view={down} />);
    expect(screen.getByTestId('performer-change')).toHaveTextContent('-10.00%');
    expect(screen.getByTestId('performer-change')).toHaveAttribute('data-direction', 'down');
    expect(screen.getByTestId('performer-change-amount')).toHaveTextContent('−€1.00');
    expect(screen.getByTestId('performer-market-cap')).toHaveTextContent('—');
    expect(screen.getByTestId('performer-venue')).toHaveTextContent('—');
    expect(screen.getByRole('article')).toHaveAccessibleName('#3 DOWN: down 10.00% today at €9.00.');
    expect(screen.queryByTestId('performer-secondary-change')).not.toBeInTheDocument(); // no 52-week move served
  });

  it('says what the headline measures, and leaves today’s amount out of a 52-week headline', () => {
    const { unmount } = render(<PerformerCard view={HUBS} />);
    expect(screen.getByTestId('performer-change')).toHaveAttribute('title', 'Change since the previous close');
    expect(screen.getByTestId('performer-change-amount')).toHaveTextContent('+$14.73');
    unmount();

    render(<PerformerCard view={{ ...HUBS, metric: 'fiftyTwoWeekChangePercent', changePercent: 49.6, dayChangePercent: 6.78 }} />);
    expect(screen.getByTestId('performer-change')).toHaveAttribute('title', 'Change over the past 52 weeks');
    expect(screen.getByTestId('performer-change')).toHaveTextContent('+49.60%');
    expect(screen.queryByTestId('performer-change-amount')).not.toBeInTheDocument();
  });

  it('shows the 52-week move under today’s, and says both to assistive tech', () => {
    render(<PerformerCard view={TODAY.AKAM} />);
    expect(screen.getByTestId('performer-change')).toHaveTextContent('+9.12%');
    const year = screen.getByTestId('performer-secondary-change');
    expect(year).toHaveTextContent('52W-2.17%');
    expect(year).toHaveAttribute('data-direction', 'down');
    expect(year).toHaveAttribute('title', 'Change over the past 52 weeks');
    expect(screen.getByRole('article')).toHaveAccessibleName('#10 AKAM, Akamai Technologies, Inc.: up 9.12% today at $92.36. Down 2.17% over 52 weeks.');
  });

  it('heads a past-year card with the 52-week move and shows today’s beneath it, without the session’s warnings', () => {
    render(<PerformerCard view={LAST_YEAR.YZOFF} />);
    expect(screen.getByTestId('performer-change')).toHaveTextContent('+2109.71%');
    expect(screen.getByTestId('performer-change')).toHaveAttribute('title', 'Change over the past 52 weeks');
    expect(screen.getByTestId('performer-secondary-change')).toHaveTextContent('Today0.00%');
    expect(screen.getByTestId('performer-secondary-change')).toHaveAttribute('data-direction', 'flat');
    expect(screen.queryByTestId('performer-change-amount')).not.toBeInTheDocument();
    // 178 shares of an OTC quote that last traded the day before: a plain fact over 52 weeks.
    expect(screen.getByTestId('performer-volume')).toHaveTextContent('178');
    expect(screen.getByTestId('performer-volume')).not.toHaveAttribute('data-warn');
    expect(screen.queryByTestId('performer-stale')).not.toBeInTheDocument();
    expect(screen.getByTestId('performer-venue')).toHaveTextContent('OTC Pink');
    expect(screen.getByRole('article')).toHaveAccessibleName(
      '#1 YZOFF, Yangtze Optical Fibre And Cable Joint Stock Limited Company: up 2109.71% over 52 weeks at $22.76. Unchanged today.',
    );
  });
});
