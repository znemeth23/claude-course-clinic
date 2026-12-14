# Claude Developer course pet project: Clinic wait time website

## Product requirement
The product is a web interface where patients can check wait times at The Pitt Clinic. The interface is available from any web browser, is responsive, accessible, and it does not require an app or having an account. It displays the current (estimated) wait time at clinic, obtained from the The Pitt Clinic API, so users can see it right away, without having to click anywhere. The information refreshes every 5 minutes automatically (no manual reload needed), and time of the last sync is displayed. Users are notified that the wait time is an estimation, not an exact value. Users are also notified that this wait time is for the reception, individual departments' wait time might differ.

## Technical specification
Approach: static frontend + thin serverless proxy
The goal is a page that loads fast, works in any browser, and needs no servers to maintain. Use a static site with a small serverless function in front of the clinic API.
Browser (static HTML/CSS/JS) -> (fetches every 5 minutes) -> Serverless function (/api/wait-times), caches responses, hides API key -> Clinic API

1. Frontend
- Plain HTML, CSS, and vanilla JavaScript. No framework, no build step, and very little to maintain.
- Responsive layout with CSS Grid/Flexbox and a mobile-first design.
- Accessibility (WCAG 2.2 AA): semantic HTML, sufficient color contrast, keyboard operability, visible focus styles, and a text-based "last updated" timestamp. Use an aria-live="polite" region for the wait time, but announce only when the value changes.
- Auto-refresh: setInterval every 5 minutes calls the API endpoint and updates the DOM. Also refresh when the tab becomes visible again, since browsers throttle timers in background tabs.
- Display: title ("The Pitt Clinic"), current estimate (format example: "5 minutes"), "Last synced: [time of last sync]", and the required notices:
	- "This wait time is an estimate, not an exact value."
	- "This applies to clinic reception. Individual department wait times may differ."
- The wait time font size should be large (at least 64px).

2. Backend (serverless function)
- Use one endpoint, e.g. `GET /api/wait-times`, which returns current value as JSON.
- Hide the clinic API key on the server. Never expose it to the browser.
- Cache responses for about 5 minutes at the edge. This keeps the clinic API from being hit once per visitor and makes the page fast regardless of traffic.

3. Edge cases and miscellaneous
- If the API is down or returns empty, return the last cached value along with its timestamp, so the page can show a "data may be outdated" message instead of breaking.
- Outside the opening hours of the clinic (8:00-18:00), display a clear message that the clinic is closed.
- Zero waiting times are displayed as "0 minutes", negative waiting times are handled similarly to "no data" use case.
- Testing: add a few automated accessibility checks (e.g., axe-core in CI)

## Acceptance criteria
1. A patient can find the current wait time on the main page, without having to click anywhere.
2. Current wait time can be viewed without having to create an account or download an app.
3. Current wait time is accessible from both desktop and mobile (even on a basic smartphone) under 30 seconds.
4. Current wait time is displayed in huge font size, legible for people with bad eyesight.
5. The wait time is obtained from the clinic API and it refreshes every 5 minutes automatically (there's no need for manual reload).
6. Last sync time is shown next to the wait time.
7a. Users are notified that this wait time is an estimation, not an exact value.
7b. Users are notified that this wait time is for the reception, individual departments' wait time might differ.
8. Screen readers can process current wait time correctly and understandably, including when it refreshes.
9. If clinic API is unreachable (or there's no data), display the latest wait time and a warning message.
10. Outside the opening hours of the clinic, display a clear message that the clinic is closed.
11. Zero waiting times are displayed as "0 minutes", negative waiting times are handled similarly to "no data" use case.