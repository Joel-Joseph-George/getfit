# Phone checklist

What the automatic tests can't try: a real phone, its home-screen app and a real loss of
signal. It takes about ten minutes. Go through it on an iPhone and an Android phone after
a change to installing, offline use, sign-in or sync.

The app is at <https://gritleaf.getfit-api.workers.dev>.

## Install

- [ ] iPhone: open the address in **Safari**, tap Share, then **Add to Home Screen** (it may
      be under View More), then Add.
- [ ] Android: open it in **Chrome** and use Install on the "Data on this device" page.
- [ ] Open Gritleaf from its icon. It fills the screen, with no address bar.
- [ ] Nothing sits under the camera cut-out or the bar at the bottom.

## Without a connection

- [ ] Open the app from its icon once, with a connection, and wait ten seconds.
- [ ] Turn on airplane mode, and check that Wi-Fi is off too. Close the app fully and open
      it again. It opens.
- [ ] Search for a food you never searched for before, and log it.
- [ ] Do a workout with two sets and finish it. The summary shows.
- [ ] Close the app fully and open it again. The food and the workout are still there.

## Signed in

- [ ] Sign in with Google on the Account page.
- [ ] Turn airplane mode off. What you logged shows up on a second device with the same account.
- [ ] Log something on the second device. It shows up on the phone.
- [ ] Friends, Reminders: turn on Food with a time a few minutes away, and save. The phone asks
      once. Close the app; the notification comes within five minutes of the time.
- [ ] Tap the notification. The Food page opens.
- [ ] iPhone: Friends, Apple Health. Follow the steps there, also from the installed app. After
      the first run the page says when the numbers came, and Progress shows your steps.
- [ ] iPhone: set the shortcut's first time to a few minutes away and leave the phone unlocked.
      The numbers arrive by themselves, without questions. (A simulator can't run schedules.)

## In use

- [ ] Scan a barcode. The phone asks for the camera once, and the food is found.
- [ ] Switch the phone between light and dark. The app follows.
- [ ] Set larger text (iPhone: Settings, Display & Brightness, Text Size), then come back to
      the app. The text grows and nothing is cut off.
- [ ] After a new version is published, leave the app for over an hour and come back. The new
      version arrives without reinstalling.

## Results

Simulated phones can't stand in for the real ones, so they are listed apart.

| Date       | Device                       | Result                                                                                                                                  |
| ---------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-30 | iPhone 18 Pro, **simulator** | Install passes, and so do opening and searching offline after one start (the server was off, not airplane mode). The rest wasn't tried. |
