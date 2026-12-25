---
title: Phone alerts from a web app on iPhone
plan: gemini
kind: research
minutes: 15
---
A small web app runs on Cloudflare Workers with key-value storage and scheduled triggers. It has one user, on an iPhone. It needs to send a few urgent alerts a week, without a paid Apple developer account.

Compare three routes: web push from a Home Screen web app, a push service with its own iPhone app (such as Pushover or ntfy), and email. For each, cover setup steps, cost, how reliably and quickly alerts arrive on a locked iPhone, whether an alert can open a specific page, what can silently stop delivery, and what the service can read.

For web push, confirm whether a Cloudflare Worker can sign and send the messages without a Node-only library, and link a working example or the documentation. Recommend one route and say what would change your mind.

Open every page you cite, and link the page that supports each claim. Prefer official pages and documentation. Use forum posts only for opinions, and give the date of each one. Leave out anything older than two seasons unless you confirm it still holds. End with a list of anything you could not open or confirm.
