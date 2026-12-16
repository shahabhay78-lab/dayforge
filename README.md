# DayForge

DayForge is Abhay's home workout coach for resistance loop bands. It is a no-build progressive web app hosted on Vercel.

- **Train:** guided sessions with cues, sets, reps, band colour and a rest timer.
- **Log:** every workout is saved, including past ones you add later.
- **Stay regular:** weekly goal, streaks, milestones, personal bests and a daily reminder.
- **Away days:** travel, sick or rest days lower that week's goal, and a fully away week never breaks the streak.

Data syncs through Firebase when you sign in with Google. Daily reminders come from `api/send-due-notifications.js`, polled by the "DayForge notification poll" GitHub Actions workflow.

Run the tests with `npm test`.
