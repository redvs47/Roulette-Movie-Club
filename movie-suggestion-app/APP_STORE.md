# App Store and Google Play: what to enter

## Addresses

- **Privacy Policy URL:** `https://reel.example.com/privacy` (your own domain)
- **Terms / EULA:** `https://reel.example.com/terms`. People agree to them when they sign up.
- **Support URL:** your website, or `https://reel.example.com/terms` (it has the contact line)

## App Privacy ("nutrition label") answers

Reel Society does **not** track people, show ads, use analytics or share data with data brokers.
Everything below is **linked to the person's account**, used **only for app functionality**,
and **not used for tracking**.

| Apple's category | What Reel Society keeps |
|---|---|
| Contact Info: Name | Real name, only if they add it and choose to show it |
| Contact Info: Email Address | Email address for the account |
| User Content: Photos or Videos | Video reviews, profile picture, optional feedback screenshot |
| User Content: Audio Data | The sound in video reviews (captions are made on your own server) |
| User Content: Customer Support | Messages sent with Send Feedback |
| User Content: Other User Content | Chat messages, ratings, written reviews, suggestions, votes, lists, Letterboxd import |
| Identifiers: User ID | The account's user id |
| Diagnostics: Other Diagnostic Data | App version and device type, only when they send feedback |

Not collected: location (it is wiped from videos and pictures), contacts, browsing history,
search history, purchases, health, financial info, advertising data.

Google Play's Data safety form asks the same things; the answers match. Data is encrypted in
transit (https), and people can delete their account and data in the app.

## Content rules Apple checks for apps where people post (guideline 1.2)

- Terms with no tolerance for objectionable content: `/terms`, agreed to at sign-up
- Report a message, review, rating or person: ··· on the post, or on their profile
- Block people: ··· on a post; unblock in Privacy & Safety
- Remove content: authors and club leaders can remove posts; leaders can remove members
- Act on reports within 24 hours: reports reach the club leader and the people in
  `ADMIN_USER_IDS` as notifications, and the admin inbox is at `GET /api/admin/inbox`
- Delete account: Profile, Privacy & Safety, Delete Account

## For App Review

Apple reviewers need to sign in. Before you submit, make a review account and a small club
on your server, and put the username and password in App Store Connect under
App Review Information. Add a note that the app is invite-only movie clubs among friends.

## Age rating

Reel Society lets people post videos and messages to their clubs, so answer yes to
"user-generated content" and choose the 12+ rating Apple suggests. The Terms say people need
to be 13 or older.
