(() => {
  'use strict';

  const API_URL = '/api/wait-times';
  const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
  const CLINIC_TIME_ZONE = 'America/New_York';
  const OPENING_HOUR = 8;
  const CLOSING_HOUR = 18;
  const STORAGE_KEY = 'pittClinicLastWaitTime';

  const MESSAGES = {
    closed: 'The clinic is currently closed. Opening hours: 8:00-18:00.',
    stale: 'Data may be outdated. We could not reach the clinic system, so this is the last known wait time.',
    noData: 'The current wait time is not available right now. Please try again later.'
  };

  const waitTimeEl = document.getElementById('wait-time');
  const lastSyncedEl = document.getElementById('last-synced');
  const statusEl = document.getElementById('status-message');

  let lastGood = loadLastGood();
  let inFlight = false;

  function isValidMinutes(value) {
    return typeof value === 'number' && Number.isFinite(value) && value >= 0;
  }

  function loadLastGood() {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (stored && isValidMinutes(stored.minutes) && stored.timestamp) {
        return stored;
      }
    } catch (err) {
      console.warn('Could not read the stored wait time', err);
    }
    return null;
  }

  function saveLastGood(value) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    } catch (err) {
      console.warn('Could not store the wait time', err);
    }
  }

  function clinicHour(now) {
    try {
      const formatted = new Intl.DateTimeFormat('en-GB', {
        timeZone: CLINIC_TIME_ZONE,
        hour: 'numeric',
        hour12: false
      }).format(now);
      const hour = parseInt(formatted, 10);
      if (!Number.isNaN(hour)) {
        return hour % 24;
      }
    } catch (err) {
      console.warn('Time zone not supported, using device time', err);
    }
    return now.getHours();
  }

  function isClinicOpen(now = new Date()) {
    const hour = clinicHour(now);
    return hour >= OPENING_HOUR && hour < CLOSING_HOUR;
  }

  function plural(count, unit) {
    return `${count} ${unit}${count === 1 ? '' : 's'}`;
  }

  function formatWait(totalMinutes) {
    const minutes = Math.round(totalMinutes);
    if (minutes < 60) {
      return plural(minutes, 'minute');
    }
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest === 0 ? plural(hours, 'hour') : `${plural(hours, 'hour')} ${plural(rest, 'minute')}`;
  }

  function formatTimestamp(date) {
    const sameDay = date.toDateString() === new Date().toDateString();
    return sameDay
      ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  }

  function setText(el, text) {
    if (el.textContent !== text) {
      el.textContent = text;
    }
  }

  function setStatus(text, variant) {
    statusEl.className = variant ? `status-message status-message--${variant}` : 'status-message';
    setText(statusEl, text);
  }

  function setLastSynced(isoTimestamp) {
    const date = new Date(isoTimestamp);
    if (Number.isNaN(date.getTime())) {
      return;
    }
    lastSyncedEl.setAttribute('datetime', date.toISOString());
    setText(lastSyncedEl, formatTimestamp(date));
  }

  function renderWait(value, isStale) {
    waitTimeEl.classList.remove('wait-time--closed');
    setText(waitTimeEl, formatWait(value.minutes));
    setLastSynced(value.timestamp);
    setStatus(isStale ? MESSAGES.stale : '', isStale ? 'warning' : '');
  }

  function renderNoData() {
    waitTimeEl.classList.remove('wait-time--closed');
    setText(waitTimeEl, 'No data available');
    setStatus(MESSAGES.noData, 'warning');
  }

  function renderClosed() {
    waitTimeEl.classList.add('wait-time--closed');
    setText(waitTimeEl, 'Closed');
    setStatus(MESSAGES.closed, 'closed');
  }

  function renderFallback() {
    if (lastGood) {
      renderWait(lastGood, true);
    } else {
      renderNoData();
    }
  }

  function refresh() {
    if (!isClinicOpen()) {
      renderClosed();
      return;
    }
    if (inFlight) {
      return;
    }
    inFlight = true;
    fetch(API_URL, { headers: { Accept: 'application/json' } })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Wait time API responded with ${response.status}`);
        }
        return response.json();
      })
      .then((data) => {
        if (data && isValidMinutes(data.waitMinutes) && data.timestamp) {
          lastGood = { minutes: data.waitMinutes, timestamp: data.timestamp };
          saveLastGood(lastGood);
          renderWait(lastGood, Boolean(data.stale));
        } else {
          renderFallback();
        }
      })
      .catch((err) => {
        console.warn('Could not refresh the wait time', err);
        renderFallback();
      })
      .then(() => {
        inFlight = false;
      });
  }

  refresh();
  setInterval(refresh, REFRESH_INTERVAL_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      refresh();
    }
  });
})();
