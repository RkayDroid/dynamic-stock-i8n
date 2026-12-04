/**
 * One listed security of the symbol directory (`public/data/stocks.json`): what the user
 * can search by company name to find the ticker the stock endpoints want.
 */
export interface SymbolEntry {
  /** Normalised ticker as the providers accept it, e.g. "AAPL", "BRK.A". */
  symbol: string;
  /** Listing name as served, e.g. "Apple Inc. Common Stock". */
  name: string;
  /** `name` without the listing boilerplate, e.g. "Apple Inc." — what the dropdown shows. */
  shortName: string;
  /** Exchange or market code when the directory carries one, e.g. "US". */
  exchange?: string;
}
