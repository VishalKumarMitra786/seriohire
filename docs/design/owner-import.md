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
- Apply page: a `.facts` block above the form says the employer is not checked, the application is held, and that if they have not confirmed within 10 days the resume is deleted and the credit goes back (for a free invited application: no credit to return). Removal does the same at once.
- My applications: "Waiting for the employer" with the date and what happens then; or "Post removed", "Not delivered. The employer had not signed in" or "Closed. This is your own job", each with "Credit returned, resume deleted."

## Rules followed
Visible labels; 44px targets; one primary per view; labels of 1 to 3 words; text status, never colour alone; 320px with 200% text, light, dark and forced colours; no motion.

## Claim (`#/claim`, any signed-in member; R26 part 3)
- **Note.** On every signed-in screen, directly under the h1, a `.facts` block (no landmark, so no axe complaint): "SerioHire added a post for your email address. Review it". It appears only when the server finds an unclaimed post for the verified sign-in address; it never redirects and never blocks.
- **Screen.** h1 "Posts added for you", a status line (`role="status"`, takes focus after each action), one card per post: title, the `.added` label, the type, the statement "I am this person, or I may act for this employer.", then **Not mine** (secondary) and **This is mine** (primary). Nothing about applications, resumes or applicants is shown before "This is mine".
- **Not mine** swaps the buttons for an inline Keep / "Not mine, remove it" row (focus on Keep, Escape keeps), as on Security. **This is mine** replaces the card with a short confirmation and a link to My jobs or My posts.
- Empty: "No posts were added for your email address." Reuses the `.imp` wrapping rules; 44px targets; 320px with 200% text, light and dark, forced colours; no motion.
- **Remove page** (`#/remove`) now also says "To take the post over, sign in with this email address and choose "This is mine"". After a claim it offers only "Stop emailing me".
