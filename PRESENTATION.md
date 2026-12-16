# The Big Planner — 10-minute presentation script

**Live site:** https://cnelly755.github.io/HW11/

| Time | Section | Rough length |
|---|---|---|
| 0:00 | 1. The problem | 1 min |
| 1:00 | 2. What The Big Planner is + how it's built | 1.5 min |
| 2:30 | 3. Live demo | 5 min |
| 7:30 | 4. What was challenging, and how we fixed it | 2 min |
| 9:30 | 5. What's next + questions | 0.5 min + Q&A |

If you're presenting with a partner, one person can drive the demo while the other talks, then switch for the challenges.

---

## Before class (5 minutes)
1. Open the live site on the classroom computer and press **Ctrl+Shift+R** so it loads the newest version.
2. Go to **Settings → Erase everything** so you start clean.
3. Have a real syllabus copied (or use the built-in **Biology syllabus** sample).
4. Optional: have a `.ics` file exported from your Google Calendar on the computer, to show the import.
5. Zoom the browser to about 125% (**Ctrl +**) so the back row can read it.

---

## 1. The problem (about 1 minute)
> "Most of us have 4–5 classes, and every one has its own syllabus with its own deadlines. On top of that, a lot of us work, play a sport, or have clubs. It's really easy not to notice that you have a midterm, a paper and two quizzes in the same week as three work shifts, until you're already in that week. Regular calendars show you *when* things are due, but they don't tell you *when to start working*, or whether you even have enough time."

## 2. What it is + how it's built (about 1.5 minutes)
> "The Big Planner is a website that turns all of that into an actual plan. You paste in your syllabi and add your work shifts, practices and appointments. It finds every deadline, works out how much time you really have each day after your events, and builds a day-by-day study schedule that works **backward** from your deadlines. It also warns you about crunch weeks ahead of time."

Points to hit:
- It's plain **HTML, CSS and JavaScript**, hosted free on **GitHub Pages**. We chose JavaScript because browsers run it natively, which lets us host it for free with no server. Our first prototype was `main.py`.
- Everything is saved in your own browser, so there are no accounts and your data stays private.
- We used GitHub branches and pull requests to make changes. (Show the **Pull requests → Closed** tab for a second.)

## 3. Live demo (about 5 minutes)
Narrate each step out loud: say what you're clicking and why it matters.

**a) Syllabus import (1 min)**
1. **Import** tab → click **Biology syllabus** (or paste a real one) → **Find dates**.
2. Say: *"It found about a dozen dates written in totally different ways ('12/9', 'Dec. 24', 'Wed 1/6', '19th January') and skipped lines like 'Fall break – no class.'"*
3. Point at the **Worth** column: *"It also read the grading section. The midterm is 20% and the final is 30%, so it starred them as high priority, and they get more prep time."*
4. Point out that past dates are greyed out, and that lecture topics are found but left unchecked.
5. Click **Add selected to my plan**.

**b) Second class → crunch warning (45 sec)**
1. **Import** → **History syllabus** → **Find dates** → **Add selected**.
2. Say: *"'Week 10: Midterm' has no actual date, so it estimated one from the first day of class."*
3. On **Plan**, a **crunch week warning** appears that wasn't there before: *"With both classes in, it noticed four things due in the same week, and it already moved work earlier."* Point at the red bar in **Week by week**.

**c) Events — your whole life, not just school (1 min)**
1. **Categories** tab → **Event**. Make a new category, "Part-time job" (kind: Work). Title "Work shift", pick a weekday, 5pm–9pm, and click the **Fr** button so it **repeats every Friday**. Click **Add event**.
2. Say: *"Events aren't things you study for. They take time away. My study window is 3–10pm, and a 5–9 shift eats more than half of it, so Fridays now get about 1 hour of studying instead of 3. Watch the plan move work off Fridays."*
3. Optional: add "Job interview" as a one-time event with **2 prep hours** and say: *"Some events need prep, so it schedules that too."*
4. Optional: **Import → Google Calendar** with your `.ics` file: *"Or you can just bring in your whole Google Calendar."*

**d) Today's timeline + focus timer (45 sec)**
1. Back to **Plan**. Point at **Today's timeline**: *"It shows today hour by hour, with study sessions fitted into the gaps between events."*
2. Click **▶** next to a session: *"This is a focus timer. Phone away, 25 minutes. When it finishes, it checks off the time automatically."* Start it for a few seconds, then click **Cancel**.
3. Check off a session with the checkbox.

**e) What if…? (30 sec)**
1. In **What if…?**, pick a day in the crunch week, 5–9pm, and click **What would happen?**
2. Read the result out loud. Say something like: *"Before I say yes to an extra shift, I can see exactly what it does: study time that day drops from 3 hours to 1, and it tells me whether that week gets overloaded."* Then click **Never mind** (or **Add it to my plan**).

**f) Missed a day? (15 sec)**
Click **"Can't study today"**: *"Life happens. It rebuilds the plan around it. And if you just don't check things off, the next time you open it, it tells you what you missed and spreads it out."*

**g) Calendar, stats, export, dark mode (45 sec)**
1. **Calendar** tab: color-coded study sessions, events, deadlines, and the crunch week shaded red.
2. **Stats** tab: streak, hours this week, planned vs. done, time per category. (A brand-new plan has little history. If you're short on time, you can do the whole demo from **Settings → Load demo** instead. It loads 2 classes, a job, basketball, personal events and 2 weeks of study history, but it replaces whatever is there.)
3. **Settings → Download .ics**: *"Exports to Google Calendar with real times that fit around your events."*
4. Click **🌙 Dark mode** in the corner: *"There's a dark mode too, for studying at night."* Mention that it can be **installed like an app** and works **offline**.

## 4. What was challenging, and how we fixed it (about 2 minutes)
Pick 4–5 of these. Each one is a problem, then how you solved it.

1. **Syllabus text is a mess.** Every professor writes dates differently: "Oct 3", "Sept. 14", "9/14/26", "Mon 9/14", "3rd October", tables with `|`, or just "Week 9". *Fix:* we wrote a separate pattern for each style and tested them on real syllabi.
   - "Read 1/2 of Ch. 2" was read as January 2, so it now skips fractions.
   - "HW 2 assigned 9/16, due 9/23" has two dates, so it picks the one after "due."
   - Syllabi often skip the year, so it guesses (a "Jan 12" pasted in December means next January).
   - "Final research paper" was labeled an *exam* because it contained "final." Now "final" only counts as an exam if the line isn't about a paper or project.
   - Since it can't be perfect, the import shows a **preview you can fix**.
2. **Making the schedule smart.** Our first version put all the work right before each deadline, which is the cramming we wanted to prevent. *Fix:* the earliest deadline goes first, and each hour of work goes on the emptiest day before it. Work only moves earlier when the normal window is filling up, which is how crunch weeks get handled ahead of time.
3. **Events vs. deadlines.** At first everything was a "class." When we added work and sports, we realized events are different: you don't study *for* a work shift, but it takes away study time. *Fix:* we gave each person a **study window** (like 3–10pm). If an event covers half of it, you get half your hours that day. Then the timeline fits study sessions into the gaps between events.
4. **Edge cases.** One giant 30-hour paper used up all the time, so a small homework due the same day failed too. *Fix:* when deadlines tie, the smaller task goes first, and the app tells you exactly how many hours short you are.
5. **Time zones.** Google Calendar exports some times in UTC (the "Z" at the end). A 3pm UTC dentist appointment is 10am for us. *Fix:* we convert UTC times to local time when importing.
6. **The site wouldn't update.** After we changed the theme, our browsers kept showing the old look, because GitHub tells browsers they can keep files for 10 minutes. *Fix:* we version the files (`style.css?v=6`) and added a service worker that always checks for the newest version first. That service worker also lets the app work offline.

## 5. What's next + questions (about 30 seconds)
> "If we kept going, we'd add reminders and notifications, syncing between your phone and laptop with an account, and letting the planner learn how long things actually take you. Any questions?"

### Likely questions
- **"Why not Python?"** Browsers only run JavaScript natively. Using JavaScript let us host it free on GitHub Pages with no server.
- **"Where's the data stored?"** In your browser's local storage. Nothing is sent anywhere. There's a backup button to move it to another computer.
- **"How does it decide how many hours something takes?"** Each type has a default (exam 8h, quiz 2h, homework 3h, final 12h), and you can change any of them.
- **"What if it gets a date wrong?"** You can fix it in the preview before adding it, and you can edit or delete anything later on the Categories tab.
