# DayForge

DayForge is Abhay's home workout coach for resistance loop bands. It is a no-build progressive web app hosted on Vercel.

- **Train:** guided sessions with cues, sets, reps, band colour and a rest timer.
- **Pictures:** every exercise has a moving stick-figure picture (`js/exercise-art.js`). Tap it to see it big.
- **Fat-burn circuits:** with 5 or more training days, 1 to 3 of them become no-band circuits with a work and rest interval timer. Counted moves (push-ups, squats, lunges, burpees) are logged in reps with a target per round; holds and cardio (planks, jumping jacks) are timed. It can be turned off in Settings.
- **Variations:** three full-body band workouts and three circuits rotate, so the same session doesn't repeat back to back.
- **Tomorrow's plan:** from 4 PM, Home shows tomorrow's workout and why it was picked from what you did today (for example, legs today means upper body tomorrow). One notification with it goes out in the evening (7 PM by default, set in Settings).
- **Log:** every workout is saved, including past ones you add later.
- **Stay regular:** weekly goal, streaks, milestones, personal bests and a daily reminder.
- **Away days:** travel, sick or rest days lower that week's goal, and a fully away week never breaks the streak.
- **Steps:** log each day's step total against a daily goal (10,000 by default, set in Settings).
- **Two players:** pair with a partner using a one-time code (Settings > Workout partner). Each person uses their own phone and Google sign-in and keeps their own log, goal, streak and away days. Home shows "You vs partner": this week's workouts as a share of each person's own goal (so different goals are fair), streaks, weeks won since pairing, steps today, and up to 3 cheers a day sent as notifications. Only these summaries are shared, never sets, weights or notes. Served by `api/partner.js`.

Data syncs through Firebase when you sign in with Google. Daily reminders and the evening plan notification come from `api/send-due-notifications.js`, polled by the "DayForge notification poll" GitHub Actions workflow.

Run the tests with `npm test`.
