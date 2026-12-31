# Timetracking App

## Introduction

A simple, lightweight web app for daily work.

## Features

- Organize projects and their tasks (CRUD operations).
- Pomodoro timeboxing to focus on work.
- Pomodoro time slots are configurable (default: 25 minutes focus work / 5 minutes break).
- Track time spent on tasks and projects.
- Dashboard for presenting statistics.
- Clear and simple responsive design.
- Displays minimalistic motivational phrases on the time tracking page.

## Workingtime

A separate page for clocking in and out, independent of projects and Pomodoro.

- Start and end times are stored on the server, so a running booking continues while the tab is hidden or the browser is closed.
- Weekly goal (default 40 hours, configurable in Settings); the daily target is a fifth of it, Monday to Friday. Separate progress bars for week and day.
- Several bookings per day, editable afterwards; overlaps are rejected.
- Mandatory break of 30 minutes above 6 hours presence and 45 minutes above 9 hours, phased in minute by minute. Gaps of at least 15 minutes count towards it.
- A warning appears from 10 hours; nothing stops automatically. Work past midnight counts towards the start day.
- Weekdays without bookings can be marked as absent, which credits the daily target.

## Design

This is a 3-page app:
1. Task selection and Pomodoro timeboxing.
2. Project and task orchestration.
3. Dashboard for statistics (e.g., time spent on projects, completed tasks, etc.).

Design prototype is located in the folder: `./Design_prototype`

## Technical Stack

- **Backend:**
    - Persistent storage: SQLite
    - Python FastAPI
- **Frontend:**
    - React

The full-stack app runs in a single Docker container.
