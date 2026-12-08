# Owner import screens (R26, first slice)

Design of record: `docs/sdlc/adr/0004-owner-import.md`. Tokens only; no new colour, font or radius.

## Add a post (`#/import`, owner only)
- Reached from "Add post" in the signed-in home quick links, shown only to an owner while import is on. The header menu does not change. Anyone else sees "This page is not available."
- h1 "Add a post", lead "Only with the person's agreement." One form card: Post type (select), name, title or role wanted, location, skills (person only), expected package, description or about; fieldset "Their email" (Email, Email again); fieldset "Their agreement" (How they agreed, Date they agreed, two ticks).
- **Review** (primary) replaces the form with "Check before publishing": the full address, a domain typo warning if any, the fields, then **Edit** and **Publish now**. Nothing is sent before Publish now.
- Messages: errors in a `role="alert"` line and focus on the field to fix; progress and results in a `role="status"` line that takes focus.
- h2 "Added posts": one card per post with a text status (Not live, Live, Closed, Removed), the masked address, and **Send again**, **Mark bounced**, **Remove**. Removal uses an inline Keep / confirm row (as on Security), Escape keeps. "They asked for no more email." is a tick on Remove.
- Switched off: a `.facts` note and the list only.

## Your post (`#/remove/<id>.<token>`, no sign-in)
h1 "Your post on SerioHire", the post as a card with the label, "Nothing changes until you press a button.", then **Stop emailing me** (secondary) and **Remove this post** (primary). A bad link gets one message and a Contact link.

## Label and held applications
- `.added`: a short surface block with a dawn edge, "Added by SerioHire for <name>, with their permission", on job cards, the apply page, Find people, My jobs, My posts and the remove page (server pages show the same words).
- Apply page: a `.facts` block above the form says the employer is not checked, the application is held, and removal returns the credit. The 10-day sentence is added with the code that does it.
- My applications: "Waiting for the employer", or "Post removed. Credit returned, resume deleted."

## Rules followed
Visible labels; 44px targets; one primary per view; labels of 1 to 3 words; text status, never colour alone; 320px with 200% text, light, dark and forced colours; no motion.
