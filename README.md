# HW11 — Weekly Schedule Planner

## What the project does

**Live site:** https://cnelly755.github.io/HW11/

**The Big Planner** is a browser-based planner for your whole life, not just school. You paste in your syllabi and add your work shifts, practices and appointments. It finds every due date and builds a day-by-day study schedule that works backward from your deadlines and fits around your events. It also warns you about crunch weeks before they happen.

### Features
- **Syllabus import.** Pulls due dates out of messy syllabus text (`Oct 3`, `Sept. 14`, `9/14`, `Mon 9/14`, `2026-10-03`, `3rd October`, `Week 9`) and guesses whether each one is an exam, quiz, paper, project, lab or homework. A preview lets you fix anything before adding it.
- **Grade weights.** Reads the grading section of a syllabus (`Midterm 20% · Final 30%`), shows what each deadline is worth, and stars the big ones as high priority.
- **Categories and events.** Organize everything into categories (class, work, sports, club, personal). Add **deadlines** (things you prepare for) and **events** (things at a set time, like a work shift, practice, game or appointment). Events can **repeat weekly**, last all day, or need prep hours (like a job interview).
- **Events change your study time.** If a 5–9pm shift takes half of your study window, you get half your study hours that day. An all-day event means no studying.
- **Backward scheduling.** Work is spread over the emptiest days before each deadline, and only moves earlier when a busy week is coming. High-priority items start earlier.
- **Today's timeline.** An hour-by-hour view of today with study sessions fitted into the gaps between your events.
- **What if…?** Check what picking up an extra shift or going to an event would do to your plan before you say yes.
- **Focus timer.** A Pomodoro-style timer (25 min, 50 min or the whole session) that checks off the hours automatically when you finish.
- **Stats.** Study streak, hours this week, planned vs. done for the last 14 days, hours by category, and the next 4 weeks of study vs. event time.
- **Warnings.** Flags crunch weeks, overloaded weeks, overdue items and impossible workloads (with how many hours short you are).
- **Missed sessions.** Unchecked sessions are noticed the next time you open the app and spread over the coming days. There's also a "Can't study today" button.
- **Google Calendar import and export** (`.ics`). Import events from Google Calendar, and export study sessions at real times that fit around them.
- **Calendar view** with study sessions, events, deadlines and crunch weeks.
- **Two themes** (cyberpunk and light), **installable as an app**, and **works offline**.
- **Saves automatically** in your browser (local storage), with backup and restore.

### Files
| File | What it does |
|---|---|
| `index.html` | Page layout |
| `style.css` | Styling (cyberpunk theme + light theme) |
| `planner.js` | The logic: syllabus and grade-weight parser, events, scheduler, crunch detection, timeline, .ics import/export |
| `app.js` | Connects the logic to the page (buttons, tabs, focus timer, stats, saving) |
| `manifest.json`, `sw.js`, `icon*` | Let the site be installed as an app and work offline |
| `main.py` | Our first prototype (a simple weekly task list, written as HTML) |
| `PRESENTATION.md` | Script for our 10-minute class presentation |

## Install and run locally

Requirements: Git and Python 3 (optional). There are no third-party dependencies.

1. Clone the repository and enter its directory:

   ```sh
   git clone https://github.com/CNelly755/HW11.git
   cd HW11
   ```

2. Either double-click `index.html`, or start Python's built-in web server:

   ```sh
   python3 -m http.server 8000
   ```

   and open <http://localhost:8000>.

3. Go to **Import syllabus**, paste a syllabus (or click a sample), select **Find dates**, then **Add selected to my plan**. The **Plan** tab shows your schedule.

4. Stop the server with `Ctrl+C` when finished. Your data stays in that browser.

## Live site (GitHub Pages)

In the repo, go to **Settings → Pages**, set **Source: Deploy from a branch**, **Branch: main**, folder **/ (root)**, and save. After a minute the site is live at <https://cnelly755.github.io/HW11/>.

## Part 1: Our Project

### What program will we build?
We're building a study planner for students. You enter your classes, assignments, and exam dates (or paste in your syllabus), and it makes a day-by-day study schedule that works backward from your deadlines. It also warns you when a week is going to be overloaded.

### Why is it useful or interesting?
Most students have 4–5 classes, each with its own syllabus and deadlines, and it's easy to miss that three big things are due the same week until it's too late. Our program puts everything in one place, spots crunch weeks ahead of time, and turns "I have a lot due" into an actual plan for each day. 

### Why will it take two weeks?
An LLM can get us a basic version (a form and a list of tasks) pretty quickly, but making it actually good takes much longer. After the prototype we plan to:
- Add syllabus import that pulls due dates out of real, messy syllabus text
- Make the scheduling smarter so it spreads work out instead of cramming it before deadlines
- Handle edge cases like overlapping deadlines and impossible workloads
- Let the schedule adjust when you miss a study session
- Add a calendar view and export to Google Calendar
- Save data so it's there when you come back
- Test it with our real class schedules and fix bugs

### How will we demo it in class?
We'll paste in a real syllabus and show the dates it finds, add a second class, and show the study plan it makes.

## Part 2

1. Forking makes your own copy of someones repo on github. Cloning downloads a repo onto your computer.

2. A feature branch is a separate line of work where you build one feature or change without touching the main branch.

3. A pull request shows whats has been changed
4. Someone reviews is or leaves comments to fix things if needed.

5. Fork: You already forked your partner's repo on GitHub, so you have your own copy online.
Clone: Download your fork to your computer.
Branch: Create a feature branch and switch onto it.
Create the file: Make foo.md in the project folder.
Stage: Mark foo.md to be included in the next commit.
Commit: Save the change as a snapshot with a message.
Push: Upload the feature branch to your fork on GitHub.
Pull request: On GitHub, open a PR from your fork's branch to your partner's main branch.
Review and merge: Your partner reviews the PR and merges it, which accepts the change into their repo.

6. git clone <your-fork-URL>
cd <repo-name>
git checkout -b add-foo
touch foo.md
git add foo.md
git commit -m "Add foo.md"
git push origin add-foo

7. git add is like th waiting room for the changes
   git commit puts them in permanant

8. gitignore file is a list of files that Git should ignore. Anything on that list never gets saved to your repo or uploaded to GitHub.

You use it to keep out things that shouldn't be shared, like passwords, API keys, and junk files your computer creates automatically
