/**
 * Fetches and caches the subscribed calendars.
 *
 * Read-only by design: the overlay exists so that planning happens against the
 * appointments that are already fixed. Nothing is ever written back.
 */
import { requestUrl } from 'obsidian';

import type { OverlayEvent } from '../calendar/event-index';
import { debug, reportError } from '../log';
import type { IcsSourceConfig } from '../types';
import { parseIcs } from './ics-parser';

interface CacheEntry {
  fetchedAt: number;
  text: string;
}

export interface LoadResult {
  events: OverlayEvent[];
  /** Names of the calendars that could not be fetched this time. */
  failed: string[];
}

export class IcsService {
  private readonly cache = new Map<string, CacheEntry>();

  /**
   * Loads every enabled calendar and returns the occurrences in `[from, to]`.
   *
   * Uses Obsidian's `requestUrl` rather than `fetch`, which is what makes this
   * work at all: the renderer enforces CORS and virtually no calendar server
   * sends the headers that would satisfy it.
   */
  async load(
    sources: readonly IcsSourceConfig[],
    from: string,
    to: string,
    ttlMinutes: number
  ): Promise<LoadResult> {
    const events: OverlayEvent[] = [];
    const failed: string[] = [];

    const enabled = sources.filter((source) => source.enabled && source.url.trim());

    await Promise.all(
      enabled.map(async (source) => {
        const text = await this.read(source, ttlMinutes);
        if (text === null) {
          failed.push(source.name || source.url);
          return;
        }
        try {
          for (const occurrence of parseIcs(text, from, to)) {
            events.push({ ...occurrence, sourceName: source.name || 'Kalender', color: source.color });
          }
        } catch (error) {
          reportError(`Could not parse calendar "${source.name}"`, error);
          failed.push(source.name || source.url);
        }
      })
    );

    return { events, failed };
  }

  /** Returns the calendar body, from cache when it is still fresh. */
  private async read(source: IcsSourceConfig, ttlMinutes: number): Promise<string | null> {
    const url = source.url.trim();
    const cached = this.cache.get(url);
    if (cached && Date.now() - cached.fetchedAt < ttlMinutes * 60_000) {
      return cached.text;
    }

    try {
      // webcal:// is the same document over https.
      const response = await requestUrl({
        url: url.replace(/^webcal:\/\//i, 'https://'),
        method: 'GET',
      });
      this.cache.set(url, { fetchedAt: Date.now(), text: response.text });
      debug('fetched calendar', source.name, response.text.length, 'bytes');
      return response.text;
    } catch (error) {
      reportError(`Could not fetch calendar "${source.name}"`, error);
      // Serve a stale copy rather than making appointments disappear because
      // the network blipped.
      return cached?.text ?? null;
    }
  }

  /** Forces the next load to go to the network. */
  invalidate(): void {
    this.cache.clear();
  }
}
