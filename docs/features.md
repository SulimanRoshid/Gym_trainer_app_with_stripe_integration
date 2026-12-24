# What the platform does, and for whom

Based on a look at how established trainer platforms (Trainerize, TrueCoach, Everfit, CoachRx, Hevy, Strong) arrange their dashboards, then cut down to what a small one-to-one business needs. Their published thresholds are vendor rules, not evidence of what predicts someone giving up.

## Clients

| Need | Feature | State |
|---|---|---|
| What do I do today? | Today's plan first on the home screen, with a Start button | Built |
| When am I next in? | Next session, move or cancel up to 24 hours before | Built |
| What have I paid for? | Sessions left in each pack, expiry, book from the pack | Built |
| Log a workout quickly | Last time's sets shown beside each exercise, copy a set, rest timer, unfinished workouts kept on the device | Built |
| Am I improving? | Workouts per week against a goal, estimated one-rep max, volume, body weight | Built |
| Don't let me forget | Reminders on chosen days, by email if wanted, and an email the day before a session | Built |
| Talk to my trainer | Messages | Built |
| Stay in control of my data | Sharing is off until switched on, per trainer. Download or delete everything | Built |
| Tell my trainer about injuries | Health questionnaire before the first session | Later: needs a data protection assessment first |

## Trainers

| Need | Feature | State |
|---|---|---|
| Who am I seeing today? | Today's sessions, marked done or no-show in one tap | Built |
| Who is slipping? | A list that always gives the reason: missed session, sessions left but none booked, none left, two weeks without a logged workout | Built |
| Know a client | One page with sessions, shared training log, goals, plan, messages and private notes | Built |
| Set work | Reusable plans, copied to a client and adjusted | Built |
| Control my time | Weekly hours, days off, cancel a session | Built |
| What have I earned? | Six months of sales, refunds left out | Built |
| Plan nearly finished | Flag plans about to end | Later: plans have no end date yet |
| Group sessions, waiting lists, payouts | | Later |

## Left out on purpose

- Daily streaks. Rest days are part of training, so the streak counts weeks that hit the goal.
- Calorie totals and combined volume across all exercises. They look precise and mean little.
- One-rep max estimates above 10 reps, where the formula becomes unreliable.

## Who can see what

| | Client | Trainer | Owner |
|---|---|---|---|
| Own workouts, weight, goals | Yes | Only while the client shares, and only their own clients | No |
| Reminders | Own | No | No |
| Sessions and purchases | Own | Their own clients' | No |
| Messages | Own | Their own clients' | No |
| Private notes | Not shown in the app, but included in the client's data download | Their own | No |
| Trainer access | No | No | Grant and remove |

An account is a client by default. Trainer access is granted by the owner at `/admin`; nobody can give it to themselves.
