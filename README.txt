BACK POCKET 1.0 - HOW TO PUT IT ONLINE AND INSTALL IT

The app is these files. They must all stay together in one folder, served over HTTPS.
Your songs are never uploaded anywhere; they live on each iPhone/iPad.

OPTION A - YOUR WEB HOST (cPanel or similar)
1. Log in to your hosting control panel and open File Manager.
2. Go to public_html (your site's main folder) and create a folder named: backpocket
3. Open that folder, choose Upload, and upload the zip file.
4. Back in File Manager, select the zip and choose Extract. Make sure index.html ends up
   directly inside /backpocket/ (not in a second folder inside it).
5. Delete the zip from the server.
6. Visit https://YOURSITE.com/backpocket/ in Safari to check it opens.

OPTION B - GITHUB PAGES (free)
1. Create a free account at github.com, then create a new public repository named backpocket.
2. Choose "uploading an existing file" and drag in everything from inside this folder
   (index.html, css, js, icons, manifest.webmanifest, sw.js). Commit.
3. Settings > Pages > Source: "Deploy from a branch", Branch: main, folder: / (root). Save.
4. After a minute, your app is at https://YOURNAME.github.io/backpocket/

INSTALL ON IPHONE AND IPAD
1. Open the address in Safari (not Chrome).
2. Tap the Share button, then "Add to Home Screen", then Add.
3. Open Back Pocket from the Home Screen icon. Do this on each device.

UPDATING LATER
Upload the new files over the old ones (same folder). Each device picks up the update
the next time Back Pocket is opened with internet.

YOUR CHORD VOICINGS (voicings.json)
voicings.json holds your own chord shapes. They show first, labeled "Your voicing", when you tap
a chord. Claude keeps this file up to date during songwriting sessions. Each device picks up a
new version the next time Back Pocket is opened with internet; no app update is needed.
