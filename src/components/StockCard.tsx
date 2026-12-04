import type { ReactNode } from 'react';
import { Box, ButtonBase, Chip, Tooltip, Typography } from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import TrendingFlatIcon from '@mui/icons-material/TrendingFlat';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import { directionOf, type MoveDirection } from '../types/stock.ts';
import { formatPrice, formatSignedPercent } from '../utils/format.ts';

/** One fact of the card's footer: a tiny label over its value. */
export interface StockCardFact {
  /** Short, upper-case label, e.g. `MKT CAP`. */
  label: string;
  value: ReactNode;
  /** Colours the value and marks it ⚠: the fact that makes the move doubtful. */
  warn?: boolean;
  /** More on hover. */
  title?: string;
  /** Suffix of the value's test id (`{prefix}-{key}`). */
  key: string;
}

/** A second, smaller move under the badge, e.g. the 52-week change beside today's. */
export interface StockCardSecondaryMove {
  /** Short label before the figure, e.g. `52W`, `Today`. */
  label: string;
  /** In percent: `49.6` means +49.6 %. */
  changePercent: number;
  /** Hover text: what the % is measured over. */
  title?: string;
}

/** A short note at the right end of the price line, e.g. when the price was last traded. */
export interface StockCardNote {
  text: string;
  title?: string;
  warn?: boolean;
  key: string;
}

export interface StockCardProps {
  /** Prefix of the test ids of the card (`{prefix}-{SYMBOL}`) and its parts (`{prefix}-price`, …). */
  testIdPrefix: string;
  /** Rank in a ranking, or position in a list. */
  position: number;
  symbol: string;
  name?: string;
  currency: string;
  price: number;
  /** Change in `currency`; left out when unknown. */
  change?: number;
  changePercent: number;
  direction: MoveDirection;
  /** Hover text of the change badge: what the % is measured over. */
  changeTitle?: string;
  /** A second move, shown small under the badge (the name line gives way to it). */
  secondaryMove?: StockCardSecondaryMove;
  /** The move against the biggest in the set, 0 … 1: the length of the bar. */
  share: number;
  /** Draws the bar faint: the move deserves less trust (the card says why). */
  faint?: boolean;
  note?: StockCardNote;
  /** Three facts fit the footer's width. */
  facts: readonly StockCardFact[];
  /** One muted line under the facts (e.g. which watchlists hold the stock); full text on hover. */
  footnote?: string;
  /** Full sentence for assistive tech; the card's visible text is terse. */
  ariaLabel: string;
  /** Looks the stock up. Without it the card is not interactive. */
  onPick?: (symbol: string) => void;
  /** The stock currently looked up in Analysis. */
  active?: boolean;
}

const TONES = {
  up: { palette: 'success', icon: <TrendingUpIcon /> },
  down: { palette: 'error', icon: <TrendingDownIcon /> },
  flat: { palette: 'grey', icon: <TrendingFlatIcon /> },
} as const;

/** The colour of a move, from the theme; "flat" is a neutral grey. */
function toneColor(theme: Theme, direction: MoveDirection, shade: 'main' | 'dark'): string {
  if (direction === 'flat') return theme.palette.grey[shade === 'main' ? 500 : 700];
  return theme.palette[TONES[direction].palette][shade];
}

function Fact({ fact, testIdPrefix }: { fact: StockCardFact; testIdPrefix: string }) {
  const value = (
    <Typography
      component="dd"
      data-testid={`${testIdPrefix}-${fact.key}`}
      data-warn={fact.warn || undefined}
      sx={{
        m: 0,
        fontSize: '0.78rem',
        fontWeight: 600,
        lineHeight: 1.3,
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        color: fact.warn ? 'warning.dark' : 'text.primary',
      }}
    >
      {fact.warn && <WarningAmberRoundedIcon aria-hidden sx={{ fontSize: 13, verticalAlign: '-2px', mr: 0.25 }} />}
      {fact.value}
    </Typography>
  );
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography component="dt" sx={{ fontSize: '0.62rem', fontWeight: 600, color: 'text.secondary', letterSpacing: '0.04em', lineHeight: 1.3 }}>
        {fact.label}
      </Typography>
      {fact.title ? <Tooltip title={fact.title}>{value}</Tooltip> : value}
    </Box>
  );
}

/**
 * One stock as a card that reads top to bottom — shared by the top performers and the watchlists:
 *
 *   1  AACAF                       ↗ +22.71%     who, and how much it moved
 *      AAC Technologies Holdings…   52W +8.40%   (and, if given, a second move over another span)
 *      $5.62  +$1.04              ⚠ Nov 13       the price, and a note on it if there is one
 *      ████████████████████████░░░░              the move, against the biggest in the set
 *      ───────────────────────────────
 *      MKT CAP     VOLUME      VENUE             three facts (whichever the caller has)
 *      $6.35B      ⚠ 100       OTC Pink
 *
 * A doubtful move keeps its figure but gets a fainter bar, and the fact behind the doubt is marked
 * where it stands. The whole card looks the stock up.
 */
export default function StockCard({
  testIdPrefix,
  position,
  symbol,
  name,
  currency,
  price,
  change,
  changePercent,
  direction,
  changeTitle,
  secondaryMove,
  share,
  faint = false,
  note,
  facts,
  footnote,
  ariaLabel,
  onPick,
  active = false,
}: StockCardProps) {
  const id = (part: string) => `${testIdPrefix}-${part}`;

  const content = (
    <>
      {/* Who, and how much it moved */}
      <Box sx={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr) auto', columnGap: 1, alignItems: 'baseline' }}>
        <Typography data-testid={id('rank')} sx={{ fontSize: '0.75rem', fontWeight: 700, color: 'text.secondary', minWidth: 14, textAlign: 'right' }}>
          {position}
        </Typography>
        <Typography data-testid={id('symbol')} sx={{ fontSize: '1rem', fontWeight: 700, lineHeight: 1.3, letterSpacing: '0.01em' }}>
          {symbol}
        </Typography>
        <Chip
          size="small"
          icon={TONES[direction].icon}
          label={formatSignedPercent(changePercent)}
          title={changeTitle}
          data-testid={id('change')}
          data-direction={direction}
          sx={(theme) => ({
            alignSelf: 'center',
            height: 22,
            fontWeight: 700,
            fontVariantNumeric: 'tabular-nums',
            bgcolor: alpha(toneColor(theme, direction, 'main'), 0.12),
            color: toneColor(theme, direction, 'dark'),
            '& .MuiChip-icon': { color: 'inherit', fontSize: 16, ml: 0.5 },
            '& .MuiChip-label': { px: 0.75, fontSize: '0.78rem' },
          })}
        />
        <Typography
          data-testid={id('name')}
          title={name}
          noWrap
          sx={{ gridColumn: secondaryMove ? '2 / 3' : '2 / 4', fontSize: '0.75rem', color: 'text.secondary', lineHeight: 1.35 }}
        >
          {name ?? '\u00a0'}
        </Typography>
        {secondaryMove && (
          <Typography
            data-testid={id('secondary-change')}
            data-direction={directionOf(secondaryMove.changePercent)}
            title={secondaryMove.title}
            sx={(theme) => ({
              gridColumn: '3 / 4',
              justifySelf: 'end',
              fontSize: '0.7rem',
              fontWeight: 600,
              lineHeight: 1.35,
              whiteSpace: 'nowrap',
              fontVariantNumeric: 'tabular-nums',
              color: toneColor(theme, directionOf(secondaryMove.changePercent), 'dark'),
            })}
          >
            <Box component="span" sx={{ color: 'text.secondary', fontWeight: 500, mr: 0.5 }}>
              {secondaryMove.label}
            </Box>
            {formatSignedPercent(secondaryMove.changePercent)}
          </Typography>
        )}
      </Box>

      {/* The price, and a note on it */}
      <Box sx={{ mt: 1, display: 'flex', alignItems: 'baseline', gap: 0.75, minWidth: 0 }}>
        <Typography data-testid={id('price')} sx={{ fontWeight: 700, fontSize: '0.95rem', fontVariantNumeric: 'tabular-nums' }}>
          {formatPrice(price, currency)}
        </Typography>
        {change !== undefined && (
          <Typography
            data-testid={id('change-amount')}
            sx={(theme) => ({ fontSize: '0.75rem', fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: toneColor(theme, direction, 'dark') })}
          >
            {change > 0 ? '+' : change < 0 ? '−' : ''}
            {formatPrice(Math.abs(change), currency)}
          </Typography>
        )}
        {note && (
          <Tooltip title={note.title ?? ''}>
            <Typography
              data-testid={id(note.key)}
              // Plain text with an inline icon (not a flex box), so the note keeps the price's baseline.
              sx={{ ml: 'auto', fontSize: '0.72rem', fontWeight: 600, color: note.warn ? 'warning.dark' : 'text.secondary', whiteSpace: 'nowrap' }}
            >
              {note.warn && <WarningAmberRoundedIcon aria-hidden sx={{ fontSize: 13, verticalAlign: '-2px', mr: 0.25 }} />}
              {note.text}
            </Typography>
          </Tooltip>
        )}
      </Box>

      {/* The move, against the biggest in the set */}
      <Box aria-hidden sx={{ mt: 0.75, height: 4, borderRadius: 2, bgcolor: 'grey.100', overflow: 'hidden' }}>
        <Box
          data-testid={id('bar')}
          sx={(theme) => ({
            height: '100%',
            width: `${Math.max(share * 100, 2)}%`,
            borderRadius: 2,
            bgcolor: alpha(toneColor(theme, direction, 'main'), faint ? 0.3 : 0.8),
          })}
        />
      </Box>

      {/* What the move rests on */}
      <Box
        component="dl"
        sx={{
          m: 0,
          mt: 1.25,
          pt: 1,
          borderTop: '1px solid',
          borderColor: 'divider',
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.max(facts.length, 1)}, minmax(0, 1fr))`,
          columnGap: 1,
        }}
      >
        {facts.map((fact) => (
          <Fact key={fact.key} fact={fact} testIdPrefix={testIdPrefix} />
        ))}
      </Box>
      {footnote && (
        <Typography
          data-testid={id('footnote')}
          title={footnote}
          noWrap
          sx={{ mt: 0.75, fontSize: '0.7rem', color: 'text.secondary', lineHeight: 1.3 }}
        >
          {footnote}
        </Typography>
      )}
    </>
  );

  const frame = {
    display: 'block',
    width: '100%',
    height: '100%',
    textAlign: 'left',
    p: 1.5,
    borderRadius: 1,
    border: '1px solid',
    borderColor: active ? 'secondary.main' : 'divider',
    bgcolor: (theme: Theme) => (active ? alpha(theme.palette.secondary.main, 0.04) : theme.palette.background.paper),
    boxShadow: (theme: Theme) => (active ? `inset 0 0 0 1px ${theme.palette.secondary.main}` : 'none'),
  } as const;

  if (!onPick) {
    return (
      <Box component="article" aria-label={ariaLabel} data-testid={id(symbol)} sx={frame}>
        {content}
      </Box>
    );
  }
  return (
    <ButtonBase
      component="div"
      role="button"
      aria-label={ariaLabel}
      aria-current={active || undefined}
      data-testid={id(symbol)}
      onClick={() => onPick(symbol)}
      sx={{
        ...frame,
        transition: 'border-color 120ms, background-color 120ms',
        '&:hover, &.Mui-focusVisible': {
          borderColor: 'secondary.main',
          bgcolor: (theme: Theme) => alpha(theme.palette.secondary.main, 0.04),
        },
      }}
    >
      {content}
    </ButtonBase>
  );
}
