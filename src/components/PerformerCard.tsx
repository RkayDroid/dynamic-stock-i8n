import {
  describeCaution,
  formatShares,
  formatShortDate,
  formatVolume,
  METRIC_PHRASES,
  METRIC_TITLES,
  THIN_VOLUME_SHARES,
  type PerformerView,
} from '../services/sectorAnalytics.ts';
import { describeMove, formatCompactPrice, formatPrice } from '../utils/format.ts';
import { directionOf } from '../types/stock.ts';
import StockCard, { type StockCardSecondaryMove } from './StockCard.tsx';

export interface PerformerCardProps {
  view: PerformerView;
  /** Looks the stock up. Without it the card is not interactive (offline, for a symbol with no data). */
  onPick?: (symbol: string) => void;
  /** The stock currently looked up in Analysis. */
  active?: boolean;
}

/**
 * One ranked stock of a sector, as a {@link StockCard}: what the move rests on is market cap,
 * volume and venue. A move on a thin trade, or on a last trade before the latest session, gets a
 * fainter bar, with the doubtful fact marked in place (the volume; the date beside the price).
 */
/**
 * The move over the other span than the ranking's, for beneath the badge: the 52-week change on a
 * card ranked by today's, today's on one ranked by the 52-week change. `undefined` when not served.
 */
function otherMove(view: PerformerView): (StockCardSecondaryMove & { phrase: string }) | undefined {
  if (view.metric === 'changePercent') {
    return view.yearChangePercent === undefined
      ? undefined
      : { label: '52W', changePercent: view.yearChangePercent, title: METRIC_TITLES.fiftyTwoWeekChangePercent, phrase: METRIC_PHRASES.fiftyTwoWeekChangePercent };
  }
  return view.dayChangePercent === undefined
    ? undefined
    : { label: 'Today', changePercent: view.dayChangePercent, title: METRIC_TITLES.changePercent, phrase: METRIC_PHRASES.changePercent };
}

export default function PerformerCard({ view, onPick, active = false }: PerformerCardProps) {
  const { rank, symbol, name, currency, price, changePercent, direction, marketCap, volume, venue } = view;
  const caution = describeCaution(view);
  const other = otherMove(view);
  const ariaLabel = [
    `#${rank} ${symbol}${name ? `, ${name}` : ''}: ${describeMove(direction, changePercent)} ${METRIC_PHRASES[view.metric]} at ${formatPrice(price, currency)}.`,
    other && `${capitalize(describeMove(directionOf(other.changePercent), other.changePercent))} ${other.phrase}.`,
    caution,
    onPick && `Look up ${symbol}.`,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <StockCard
      testIdPrefix="performer"
      position={rank}
      symbol={symbol}
      name={name}
      currency={currency}
      price={price}
      // The amount beside the price is today's; it only belongs there when the headline is today's too.
      change={view.metric === 'changePercent' ? view.change : undefined}
      changePercent={changePercent}
      direction={direction}
      changeTitle={METRIC_TITLES[view.metric]}
      secondaryMove={other && { label: other.label, changePercent: other.changePercent, title: other.title }}
      share={view.share}
      faint={view.cautious}
      note={
        view.stale && view.marketTime
          ? { key: 'stale', text: formatShortDate(view.marketTime), title: caution, warn: true }
          : undefined
      }
      facts={[
        { key: 'market-cap', label: 'MKT CAP', value: marketCap !== undefined ? formatCompactPrice(marketCap, currency) : '—' },
        {
          key: 'volume',
          label: 'VOLUME',
          value: volume !== undefined ? formatVolume(volume) : '—',
          warn: view.thin,
          title:
            volume !== undefined
              ? view.thin
                ? `Only ${formatShares(volume)} traded — under ${formatVolume(THIN_VOLUME_SHARES)}, a thin market`
                : formatShares(volume)
              : undefined,
        },
        {
          key: 'venue',
          label: 'VENUE',
          value: venue?.label ?? '—',
          title: venue
            ? venue.otc
              ? `${venue.label} (${venue.code}): traded over the counter, not on a listed exchange`
              : venue.known
                ? `${venue.label} (${venue.code})`
                : `Venue code ${venue.code}`
            : undefined,
        },
      ]}
      ariaLabel={ariaLabel}
      onPick={onPick}
      active={active}
    />
  );
}

const capitalize = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}`;
