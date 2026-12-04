import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { StockDetails } from '../types/stock.ts';
import SecurityHeader from './SecurityHeader.tsx';

const full: StockDetails = {
  symbol: 'AAPL',
  displayName: 'Apple',
  longName: 'Apple Inc.',
  sector: 'Technology',
  exchange: 'NMS',
  market: 'us_market',
  currency: 'USD',
  language: 'en-US',
  fulldayPrice: 347.725,
};

describe('SecurityHeader', () => {
  it('reads as one header: the company as a heading with its ticker, a line of facts, the price', () => {
    render(<SecurityHeader details={full} />);
    const header = screen.getByRole('region', { name: 'Apple Inc. (AAPL)' });

    expect(within(header).getByRole('heading', { level: 2, name: 'Apple Inc.' })).toBeInTheDocument();
    expect(screen.getByTestId('summary-symbol')).toHaveTextContent('AAPL');
    expect(screen.getByTestId('security-facts')).toHaveTextContent(
      'TechnologyNASDAQ Global Select Market (NMS)US Market',
    );
    expect(screen.getByTestId('detail-fullday-price')).toHaveTextContent('$347.73');
    expect(screen.getByTestId('detail-price-caption')).toHaveTextContent('USD · full-day price');
  });

  it('is not a grid of tiles', () => {
    render(<SecurityHeader details={full} />);
    expect(screen.queryByTestId('detail-tiles')).not.toBeInTheDocument();
    expect(screen.getByTestId('security-header').querySelectorAll('.MuiPaper-root')).toHaveLength(0);
  });

  it('labels each fact for hover and keeps the raw codes there', () => {
    render(<SecurityHeader details={full} />);
    expect(screen.getByTestId('detail-sector')).toHaveAttribute('title', 'Sector');
    expect(screen.getByTestId('detail-exchange')).toHaveAttribute('title', 'Exchange');
    expect(screen.getByTestId('detail-market')).toHaveAttribute('title', 'Market (us_market)');
  });

  it('mentions the marketing name on hover when it differs from the legal one', () => {
    render(<SecurityHeader details={full} />);
    expect(screen.getByTestId('detail-company')).toHaveAttribute('title', 'Apple Inc. (Apple)');
  });

  it('does not show the listing language (parsed, deliberately hidden)', () => {
    render(<SecurityHeader details={full} />);
    expect(screen.getByTestId('security-header')).not.toHaveTextContent('en-US');
  });

  it('falls back to the display name, then to the ticker, for the heading', () => {
    const { unmount } = render(<SecurityHeader details={{ symbol: 'AAPL', displayName: 'Apple' }} />);
    expect(screen.getByRole('heading', { name: 'Apple' })).toBeInTheDocument();
    expect(screen.getByTestId('detail-company')).not.toHaveAttribute('title');
    unmount();
    render(<SecurityHeader details={{ symbol: 'V' }} />);
    expect(screen.getByRole('heading', { name: 'V' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'V (V)' })).toBeInTheDocument();
  });

  it('leaves out whatever /stock did not send', () => {
    render(<SecurityHeader details={{ symbol: 'V', longName: 'Visa Inc.', exchange: 'XYZ' }} />);
    expect(screen.getByTestId('detail-exchange')).toHaveTextContent('XYZ'); // unknown code: shown as is
    expect(screen.queryByTestId('detail-sector')).not.toBeInTheDocument();
    expect(screen.queryByTestId('detail-market')).not.toBeInTheDocument();
    expect(screen.queryByTestId('detail-fullday-price')).not.toBeInTheDocument();
  });

  it('has no fact line at all without facts', () => {
    render(<SecurityHeader details={{ symbol: 'V', fulldayPrice: 10 }} />);
    expect(screen.queryByTestId('security-facts')).not.toBeInTheDocument();
    expect(screen.getByTestId('detail-price-caption')).toHaveTextContent(/^full-day price$/); // no currency known
  });

  it('ends with the footer it is given (the insights line), across its full width', () => {
    render(<SecurityHeader details={full} footer={<p data-testid="footer">insights</p>} />);
    const header = screen.getByTestId('security-header');
    expect(header.lastElementChild).toBe(screen.getByTestId('footer'));
    // Set apart from the name and facts by a real gap, not butted against them.
    expect(getComputedStyle(header).gap).toBe('8px');
    expect(getComputedStyle(header).flexDirection).toBe('column');
  });

  it('formats the price in the listing currency', () => {
    render(<SecurityHeader details={{ symbol: 'SAP', fulldayPrice: 1234.5, currency: 'EUR' }} />);
    expect(screen.getByTestId('detail-fullday-price')).toHaveTextContent('€1,234.50');
    expect(screen.getByTestId('detail-price-caption')).toHaveTextContent('EUR · full-day price');
  });
});
