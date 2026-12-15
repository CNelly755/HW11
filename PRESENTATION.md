# Presentation notes — The Big Planner

## 1. Explanation of the app (about 1 minute)
- **Problem:** Most students have 4–5 classes, each with its own syllabus. It's easy to miss that three big things are due the same week until it's too late.
- **What The Big Planner does:** You paste in your syllabi. It finds every due date, figures out what kind of work each one is, and builds a day-by-day study plan that works **backward** from each deadline.
- **What makes it more than a to-do list:**
  - It spreads work out instead of cramming the night before.
  - It spots **crunch weeks** ahead of time and moves work earlier.
  - It tells you when a workload is impossible, and by how many hours.
  - If you skip a session, it re-plans automatically.
  - It exports to Google Calendar.
- **How it's built:** Plain HTML, CSS and JavaScript, hosted free on GitHub Pages. Data is saved in the browser, so there's no account or server.

## 2. Demo script (about 2–3 minutes)
Do a practice run first. Clear old data with **Settings → Erase everything**.

1. **Import syllabus** → paste a real syllabus (or click **Biology syllabus**) → **Find dates**.
   - *Say:* "It found a dozen-plus dates written in all different ways (like '12/9', 'Dec. 24', 'Wed 1/6' and '19th January') and skipped lines like 'Fall break – no class.'"
   - (The sample syllabi build their dates around today, so the demo always looks current.)
   - Point out that lecture-topic rows are found but **unchecked**, because they aren't deadlines, and that past dates are greyed out.
   - Point out the line *"HW 2 assigned …, due …"*: it picked the **due** date, not the assigned date.
2. Click **Add selected**. Show the **Plan** tab: today's sessions, upcoming days and the week-by-week bars.
3. **Add a second class:** Import → **History syllabus** → Find dates.
   - *Say:* "'Week 10: Midterm' has no actual date, so it uses the first day of class to estimate one. That's the ≈ mark."
   - Add it, then go back to **Plan**. A **crunch-week warning appears** that wasn't there with only one class: the bio midterm, history paper and two quizzes all land in the same week. Show that the bars turned red and the work was moved earlier.
4. Check off one of today's sessions. Then click **"Can't study today"** and show the plan rebuilding around it.
5. **Calendar** tab: color-coded sessions, deadlines in black, crunch week shaded red.
6. (Optional) **Settings → Download .ics** → show it imported into Google Calendar.

## 3. What was challenging, and how we got it working
**Syllabus text is really messy.** Every professor writes dates differently: "Oct 3", "Sept. 14", "9/14/26", "Mon 9/14", "3rd October", tables with `|` between columns, and sometimes just "Week 9".
- *Fix:* We wrote several pattern matchers, one per date style, and tested them on real syllabi. Each time one broke, we added a case.
- *Bugs we hit:* "Read 1/2 of Ch. 2" was read as January 2, so we taught it to skip fractions. A line like "HW 2 assigned 9/16, due 9/23" has two dates, so it now picks the one after the word "due." Syllabi often leave out the year, so it guesses (e.g. a "Jan 12" pasted in December means next January). "Week 9" only works if you enter the first day of class.
- *Lesson:* We couldn't get to 100%, so the import shows a **preview you can fix** instead of trusting the parser blindly.

**Making the schedule smart, not just "due date minus X days."** Our first version put all the work right before each deadline. That's exactly the cramming we were trying to prevent, and it overloaded crunch weeks while earlier days sat empty.
- *Fix:* The scheduler handles the earliest deadline first. It places work one hour at a time on whichever day in that item's window has the most free time, which spreads it out. Days *before* the window are allowed with a small penalty, so work only moves earlier when the normal window is getting full. That's what makes crunch weeks get handled ahead of time.

**Edge cases.**
- *Impossible workloads:* At first, one giant 30-hour paper used up every hour, so a small homework due the same day failed too. Now, when deadlines tie, the smaller task goes first, and the app tells you exactly how many hours short you are.
- *Missed sessions:* We save each day's plan. The next time you open the app, we compare it with what you checked off, report what was missed, and the re-plan spreads it out automatically.
- *Dates and time zones:* Date math in JavaScript is error-prone (time zones and daylight saving shift days). We store every date as a plain "YYYY-MM-DD" string and only ever work in local time.

**Google Calendar export.** The `.ics` file format is very picky: special line endings, escaped commas, and long lines must be wrapped at 75 characters. We generated the file, imported it into Google Calendar, and fixed it until it loaded cleanly.

**How we used the LLM.** It got us a basic form and task list fast. Most of our two weeks went into testing with our real syllabi, finding where it broke, and fixing those cases.
