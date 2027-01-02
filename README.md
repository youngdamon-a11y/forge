# Forge

A gym and food log for your iPhone. It works without an account, with everything kept on the phone. Sign in with Google, and it's also saved to your own account and shared between your devices.

## Put it on your phone

1. Open the app's web address in **Safari**.
2. Tap **Share**, then **Add to Home Screen**.
3. Open Forge from the new icon and tap **Set my goal**.

It opens full screen and works without signal. Always use the icon rather than the Safari tab, because iPhones keep separate data for each.

## What it does

| | |
|---|---|
| **Training** | A weekly plan for your goal, days, time and equipment. Log sets with last time's numbers beside you, a rest timer, warm-ups, supersets, a plate calculator and swaps. It tells you when to add weight. |
| **Quick Blast** | 10, 20 or 30 minute extras for one area, such as biceps, shoulders or abs, matched to your equipment. They don't count towards the weekly plan or change the weights suggested for your main lifts. |
| **Calories in and out** | What you've eaten against what you've burned: resting, everyday movement and exercise. Worked out from your profile and workouts, or from Apple Watch numbers when there are any. |
| **Exercises** | 120 exercises, each with a moving demo, steps, the common mistake and a YouTube search. Add your own too. |
| **Food** | Calories, protein, carbs, fat and fibre. Search everyday foods, scan barcodes, save meals, and see what fits what's left today. Count food in eggs, slices, glasses, ml or grams, and add units of your own. |
| **Progress** | Weight trend, strength on each lift, sets per muscle, measurements and photos. After two weeks of logging it works out the calories you really burn. |
| **Apple Health** | Steps, active energy, sleep, resting heart rate, weight and workouts. |
| **Apple Music** | Opens Music or your saved playlists. The iPhone app version has play, pause, skip and playlists built in. |
| **Group** | Check in every Monday with friends you invite, then read and comment on each other's week. |
| **Classes** | Paste your gym bookings from your iPhone calendar, or add classes by hand. |
| **Your data** | Bring your history from Hevy, back up to a file, or export a spreadsheet. |

## Web app or iPhone app

The same code makes both. Apple only lets installed iPhone apps read Health directly or control Music, so that's the difference:

| | Web app | iPhone app |
|---|---|---|
| Cost | Free | Free with a Mac, or $99 a year for TestFlight |
| Apple Health | A shortcut copies today's numbers and you paste them in | Syncs both ways by itself |
| Apple Music | Opens the Music app | Controls inside Forge |
| Rest timer alert | While Forge is open | Also when the phone is locked |
| Backup | You save a file | A daily copy in the Files app |

To move from one to the other, use **You > Backup and import**: save a backup in the old one and restore it in the new one.

### iPhone app with a Mac

You need a Mac with Xcode and Node 24.

1. Run `npm ci`, then `npm run ios:sync`, then `npx cap open ios`.
2. In Xcode, select **App**, then **Signing & Capabilities**. Choose your team and change the bundle identifier to something only you would use, such as `com.yourname.forge`.
3. Plug in your iPhone and press Run.

With a free Apple ID the app stops opening after 7 days, until you press Run again. Your data stays. If Xcode says your team can't use HealthKit, you need the paid Apple Developer Program.

### TestFlight

This needs the Apple Developer Program ($99 a year) but no Mac. **This route hasn't been tried yet**, because it needs your Apple account.

1. In [App Store Connect](https://appstoreconnect.apple.com), create an app with your own bundle ID, with HealthKit switched on for that ID.
2. Under **Users and Access > Integrations**, make an API key with the Admin role.
3. In this repository's **Settings > Secrets and variables > Actions**, add the secrets `APPLE_TEAM_ID`, `APP_STORE_KEY_ID`, `APP_STORE_ISSUER_ID` and `APP_STORE_KEY` (the text of the .p8 file), and the variable `BUNDLE_ID`.
4. In **Actions > iPhone app > Run workflow**, tick **Send to TestFlight**.

## Back up your data

If you're signed in, your account keeps everything except progress photos.

If you're not, deleting the icon from your home screen deletes the web app's data. Save a backup to iCloud Drive now and then, from **You > Backup and import**. The Today screen reminds you once a week.

## Accounts and groups

These use [Firebase](https://firebase.google.com), on its free plan. `LIVE` in `src/lib/cloud/config.ts` says which project. Its values are public in any web app. `firestore.rules` is what keeps people's data private. The iPhone app version doesn't have them yet, because Google doesn't allow its sign-in page inside apps like this one.

- To set up a project, open [the setup notebook](https://colab.research.google.com/github/youngdamon-a11y/forge/blob/main/setup.ipynb) and press play, or run the command at the top of `setup.py` in Cloud Shell. It lists your Google projects, lets you pick one that nothing else uses, makes the database, loads the rules and turns on Google sign-in. It prints the project's name. The values for `LIVE` are then at `https://firestore.googleapis.com/v1/projects/NAME/databases/(default)/documents/public/app`.
- `firestore.rules` decides who can see what. Run the setup again whenever it changes. It finds the same project and skips what's already done.
- **Monday reminder:** `.github/workflows/monday.yml` runs `scripts/monday.ts`, which sends a notification at 10am UK time to everyone who turned it on and hasn't checked in. Google lets that one workflow in by checking with GitHub who it is, so no password is stored. It can see where to send reminders and nothing else.
- After running the setup, run **Actions > Monday reminder > Run workflow** once with **prepare**. The switch then appears in the app, under the group. **test** sends one to whoever turned it on last.
- GitHub pauses scheduled jobs after 60 days without a change to a public repository. To start it again, open **Actions > Monday reminder** and choose **Enable workflow**.
- Only you can read what you log. Only members can see a group, and people need an invite to join.
- Whoever owns the Firebase project can look up what's stored in it.

## Working on the code

Needs Node 24.

```
npm ci
npm run dev      # run it locally
npm test         # sums, plans, importers
npm run build
npm run e2e      # uses the built app like a person would (needs Playwright)
npm run e2e:cloud # accounts and groups, on a local copy of Firebase (needs Java 25 and firebase-tools)
npm run ios:sync # copy the build into the Xcode project
```

Every change to `main` is tested and then goes online by itself.

- `src/screens`: one file per tab
- `src/lib`: training, nutrition, Health and storage
- `src/lib/cloud`: accounts, syncing and groups
- `src/data`: exercises, foods and demo poses
- `ios/App/App/*Plugin.swift`: Apple Health, Music and Files

Packaged food data comes from [Open Food Facts](https://world.openfoodfacts.org), under the Open Database Licence. A search or a scan sends only the words or the barcode. Forge gives general fitness guidance, not medical advice.
