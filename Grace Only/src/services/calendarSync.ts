import { addYears, format, isValid, parseISO, startOfDay } from 'date-fns';
import type { Activity } from '../types';

export const CALENDAR_ACCOUNTS = {
  'google-1': { provider: 'Google', email: 'gracepshuuya@gmail.com' },
  'google-2': { provider: 'Google', email: 'bygreys.na@gmail.com' },
  outlook: { provider: 'Outlook', email: 'gshuuya@nsa.org.na' },
} as const;

export type CalendarSlot = keyof typeof CALENDAR_ACCOUNTS;

export interface ConnectedCalendar {
  account: string;
  since: string;
  events: Activity[];
}

export type ConnectedCalendars = Partial<Record<CalendarSlot, ConnectedCalendar>>;

const CACHE_KEY = 'tracker_connected_calendars';
const GOOGLE_CLIENT_ID = import.meta.env?.VITE_GOOGLE_CALENDAR_CLIENT_ID?.trim();
const OUTLOOK_CLIENT_ID = import.meta.env?.VITE_OUTLOOK_CALENDAR_CLIENT_ID?.trim();
const GRAPH = 'https://graph.microsoft.com/v1.0';
const MICROSOFT = 'https://login.microsoftonline.com/common/oauth2/v2.0';

export function readConnectedCalendars(): ConnectedCalendars {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export function saveConnectedCalendars(calendars: ConnectedCalendars) {
  localStorage.setItem(CACHE_KEY, JSON.stringify(calendars));
}

export function calendarConfigured(slot: CalendarSlot) {
  return Boolean(slot === 'outlook' ? OUTLOOK_CLIENT_ID : GOOGLE_CLIENT_ID);
}

interface GoogleTokenClient {
  requestAccessToken: (options: { prompt: string }) => void;
}

interface GoogleOAuth {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (response: { access_token?: string }) => void;
    error_callback: () => void;
  }): GoogleTokenClient;
}

let googleLibrary: Promise<GoogleOAuth> | undefined;

export function prepareGoogleCalendar(): Promise<GoogleOAuth> {
  if (!googleLibrary) {
    googleLibrary = new Promise<GoogleOAuth>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = () => {
        const google = (window as Window & { google?: { accounts: { oauth2: GoogleOAuth } } }).google;
        if (google) resolve(google.accounts.oauth2);
        else reject(new Error('Google sign-in could not load.'));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error('Google sign-in could not load.'));
      };
      document.head.append(script);
    }).catch((error) => {
      googleLibrary = undefined;
      throw error;
    });
  }
  return googleLibrary;
}

async function googleToken() {
  const oauth = await prepareGoogleCalendar();
  return new Promise<string>((resolve, reject) => {
    const client = oauth.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/calendar.readonly',
      callback: (response) => response.access_token
        ? resolve(response.access_token)
        : reject(new Error('Google calendar access was cancelled or declined.')),
      error_callback: () => reject(new Error('Google sign-in closed or was blocked by your browser.')),
    });
    client.requestAccessToken({ prompt: 'select_account' });
  });
}

function base64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function outlookToken() {
  if (!crypto.subtle || !('BroadcastChannel' in window)) {
    throw new Error('Open the planner over HTTPS in a browser that supports Microsoft sign-in.');
  }

  const popup = window.open('about:blank', '_blank', 'popup,width=560,height=700');
  if (!popup) throw new Error('Allow pop-ups for the planner and try again.');

  const state = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(48)));
  const redirectUri = new URL(import.meta.env.BASE_URL + 'outlook-calendar-callback.html', location.origin).href;
  const channel = new BroadcastChannel('planner-outlook-' + state);
  const scope = 'https://graph.microsoft.com/Calendars.ReadBasic';

  try {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const params = new URLSearchParams({
      client_id: OUTLOOK_CLIENT_ID,
      response_type: 'code',
      redirect_uri: redirectUri,
      response_mode: 'query',
      scope,
      state,
      code_challenge: base64Url(new Uint8Array(hash)),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });

    const code = await new Promise<string>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Microsoft sign-in timed out. Try again.')), 180_000);
      channel.onmessage = ({ data }) => {
        window.clearTimeout(timeout);
        if (typeof data?.code === 'string' && data.code) resolve(data.code);
        else reject(new Error('Microsoft calendar access was cancelled or declined.'));
      };
      popup.location.replace(`${MICROSOFT}/authorize?${params}`);
    });

    const response = await fetch(`${MICROSOFT}/token`, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: OUTLOOK_CLIENT_ID,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        scope,
      }),
    });
    if (!response.ok) throw new Error('Microsoft sign-in failed. Check the Outlook client ID and SPA redirect URI.');
    const token: { access_token?: string } = await response.json();
    if (!token.access_token) throw new Error('Microsoft did not grant calendar access.');
    return token.access_token;
  } finally {
    channel.close();
    popup.close();
  }
}

async function fetchCalendar<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error(`Calendar sync failed (${response.status}). Check account permissions and try again.`);
  return response.json() as Promise<T>;
}

export function toCalendarActivity(
  slot: CalendarSlot, id: string, name: string | undefined, start: string, end: string | undefined, allDay: boolean,
  since: string, until: string,
): Activity | undefined {
  const date = parseISO(start);
  if (!isValid(date)) return;
  const day = format(date, 'yyyy-MM-dd');
  if (day < since || day >= until) return;

  const endDate = parseISO(end ?? '');
  let time = allDay ? 'All Day' : format(date, 'h:mm a');
  if (!allDay && isValid(endDate) && endDate > date) {
    const endTime = day === format(endDate, 'yyyy-MM-dd') ? format(endDate, 'h:mm a') : '11:59 PM';
    time += ` - ${endTime}`;
  }
  return { id: `external-${slot}-${id}`, name: name?.trim() || 'Busy', date: day, time };
}

function checkCalendarAccount(slot: CalendarSlot, email: string | undefined) {
  const expected = CALENDAR_ACCOUNTS[slot].email;
  if (email?.toLowerCase() !== expected.toLowerCase()) {
    throw new Error(`Choose ${expected} to sync this calendar.`);
  }
}

async function googleEvents(slot: CalendarSlot, token: string, since: string, until: string) {
  const base = 'https://www.googleapis.com/calendar/v3/calendars/primary';
  const calendar = await fetchCalendar<{ id: string }>(base, token);
  checkCalendarAccount(slot, calendar.id);
  const events: Activity[] = [];
  const params = new URLSearchParams({
    singleEvents: 'true',
    timeMin: startOfDay(parseISO(since)).toISOString(),
    timeMax: startOfDay(parseISO(until)).toISOString(),
    fields: 'nextPageToken,items(id,summary,status,start,end)',
    maxResults: '2500',
  });
  let pageToken: string | undefined;
  do {
    if (pageToken) params.set('pageToken', pageToken);
    const page = await fetchCalendar<{
      nextPageToken?: string;
      items?: { id: string; status?: string; summary?: string; start?: { date?: string; dateTime?: string }; end?: { date?: string; dateTime?: string } }[];
    }>(`${base}/events?${params}`, token);
    for (const item of page.items ?? []) {
      const start = item.start?.date ?? item.start?.dateTime;
      if (!start || item.status === 'cancelled') continue;
      const event = toCalendarActivity(slot, item.id, item.summary, start, item.end?.dateTime, Boolean(item.start?.date), since, until);
      if (event) events.push(event);
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  return { account: calendar.id, events };
}

async function outlookEvents(slot: CalendarSlot, token: string, since: string, until: string) {
  const calendar = await fetchCalendar<{ id: string; owner?: { address?: string } }>(`${GRAPH}/me/calendar?$select=id,owner`, token);
  checkCalendarAccount(slot, calendar.owner?.address);
  const params = new URLSearchParams({
    startDateTime: startOfDay(parseISO(since)).toISOString(),
    endDateTime: startOfDay(parseISO(until)).toISOString(),
    '$select': 'id,subject,start,end,isAllDay,isCancelled',
    '$top': '250',
  });
  const events: Activity[] = [];
  let next: string | undefined = `${GRAPH}/me/calendarView?${params}`;
  while (next) {
    if (new URL(next).origin !== new URL(GRAPH).origin) throw new Error('Unexpected Outlook calendar page URL.');
    const page = await fetchCalendar<{
      '@odata.nextLink'?: string;
      value: { id: string; subject?: string; start: { dateTime: string }; end: { dateTime: string }; isAllDay: boolean; isCancelled: boolean }[];
    }>(next, token);
    for (const item of page.value) {
      if (item.isCancelled) continue;
      // Graph returns event times in UTC unless a different response time zone is requested.
      const start = item.isAllDay ? item.start.dateTime.slice(0, 10) : `${item.start.dateTime}Z`;
      const end = `${item.end.dateTime}Z`;
      const event = toCalendarActivity(slot, item.id, item.subject, start, end, item.isAllDay, since, until);
      if (event) events.push(event);
    }
    next = page['@odata.nextLink'];
  }
  return { account: calendar.owner?.address ?? calendar.id, events };
}

export async function syncCalendar(slot: CalendarSlot, connected: ConnectedCalendars): Promise<ConnectedCalendar> {
  if (!calendarConfigured(slot)) throw new Error('Set up this calendar provider before syncing.');
  const today = startOfDay(new Date());
  const since = connected[slot]?.since ?? format(today, 'yyyy-MM-dd');
  const until = format(addYears(today, 1), 'yyyy-MM-dd');
  const result = slot === 'outlook'
    ? await outlookEvents(slot, await outlookToken(), since, until)
    : await googleEvents(slot, await googleToken(), since, until);
  if (!result.account) throw new Error('Could not identify this calendar account.');
  if (connected[slot] && connected[slot].account.toLowerCase() !== result.account.toLowerCase()) {
    throw new Error(`Choose ${connected[slot].account} to refresh this calendar.`);
  }
  if (Object.entries(connected).some(([key, existing]) => key !== slot && existing.account === result.account
    && (key === 'outlook') === (slot === 'outlook'))) {
    throw new Error('This Google account is already connected to the other Google button.');
  }
  return { ...result, since };
}
