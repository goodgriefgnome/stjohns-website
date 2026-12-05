# Setting up the Planning Center events import

The nightly "Import PCO events" workflow reads public events from Planning Center Calendar and saves them as `imported/pco-events.json`. It needs a token, which you create once. (These steps were written without access to Planning Center's help pages, so check each screen name against what you see and fix this file where Planning Center has moved things.)

`npm run dev` and builds need no token: they use the committed `imported/*-events.json` files.

## One-off setup

1. **Pick a Planning Center person who can only view Calendar**, ideally a dedicated account (for example an "events importer" person). A personal access token can do whatever its owner can, so a view-only owner means a leaked token cannot change anything. In Planning Center People, give that person the Calendar permission "Viewer" and no other products.
2. **Create the token.** Signed in as that person, open <https://api.planningcenteronline.com/personal_access_tokens> and create a new token named `stjohns-website events importer`. Planning Center shows an Application ID and a Secret. The Secret is shown once, so keep the page open for the next step.
3. **Add the secrets to GitHub.** In the repository go to Settings → Secrets and variables → Actions → New repository secret. Add `PCO_APPLICATION_ID` (the Application ID) and `PCO_SECRET` (the Secret).
4. **Run it once.** Open the Actions tab, choose "Import PCO events", press "Run workflow". When it finishes, look at the new commit "PCO events import, …": its message lists what was added, changed or cancelled. The "Deploy to GitHub Pages" run that starts afterwards is named "Deploy after PCO events import".

After that it runs every night at 03:00 Sydney time (02:00 in winter) and commits every night, even when nothing changed, because the file records when the calendar was last checked.

## When it fails

- GitHub emails whoever last edited the schedule. Check that Settings (your profile) → Notifications → Actions is on.
- A failed run writes nothing, so the site keeps yesterday's events.
- If Planning Center returns no events while the saved file has some, the run fails on purpose: a token that lost its permissions looks exactly like an empty calendar. If the calendar really is empty, run the workflow by hand and tick "Allow saving an empty calendar".
- "set the repo secrets": step 3 is missing or the names differ.

## Featured events

Tag an event `Featured` in Planning Center Calendar to put it under Save the date on the home page. (All tags are empty today.)

## After the site has moved over

Revoke the old Cloudflare service's token in Planning Center and retire `calendar.stjohnsanglican.org.au`.
