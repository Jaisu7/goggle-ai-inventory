# Fastrack Inventory: quick guide

The full guide with pictures of every screen is `Fastrack Inventory User Guide.pdf` in this folder
(print it). The training slides with short videos are `Fastrack Inventory Training.pptx`.

Open the address IT gives you (for example `https://inventory.fastrack.local:3001`) in Chrome or
Edge. Sign in with `name@role`, for example `rahul@operator`, or just your name if nobody else has
it. On the shared laser PC use **Switch employee** from the menu at the top right when the next
person starts.

## Daily flow

1. **Stock In** (store or office): receive full sheets into a rack, or import a list from Excel.
   Excel shows every bad row with its number before anything is saved.
2. **Jobs** (Aneesh, Jithin, Jaise): add the job with company, programs, sheets per program,
   dispatch date and priority. It warns if the sheet is not in stock or a program number is open.
3. **Job Queue**: sorted by priority, then the order the office sets with ▲ ▼ and **Top**, then
   dispatch date. The priority you pick is the one used; a job due today is not changed to Urgent. **Edit** corrects a program (number,
   sheet, sheets) and can mark a laser problem solved in the same save.
4. **Laser Workspace** (operators): the card says **CUT THIS FIRST**. Pick where the sheet came
   from and press **Cut done** after each sheet (1 of 3, 2 of 3 …). One sheet comes off stock then.
   - The other company's rack is never picked for you; picking it records a loan.
   - **Sheet ruined** takes the sheet off stock with a reason; the program still needs a sheet.
   - **Report a problem** (no sheet, program, machine, website) tells the office at once. A missing
     sheet or a program problem sets that program aside and the next one comes up; the laser does
     not wait. Machine and website problems stop everything until the office answers.
     The office's bell shows a red **Laser stopped** notice saying what the problem is; **View**
     opens it in full (the note, who reported it, the job and how far it is) and has **Mark
     solved**, with a line for what was done. The operator is told when it is solved and can
     **View** it too.
   - Right size out of stock? A **bigger sheet** of the same material and thickness is offered; cut
     it and keep the rest as a leftover.
   - Sheet missing or damaged for the job on the card? **Cut this now** on another line of
     **Next in the queue**. The office sees it as cut out of order.
5. After cutting, name the **leftover** on the same screen. Its name says what it is: FT, material,
   thickness, number, e.g. `FT-SS05-1` (SS304 0.5 mm), `FT-SS1-4`, `FT-MS3-2`, `FT-AL2-1`,
   `FT-SS316-12-1`. Write the name, material, thickness and size on the piece with a marker and put
   it in the section shown. No sticker or phone is needed; find it later by typing the name in any
   form (`ft ss1 4` works).
6. When a job is fully cut, the designer and the office get a notice; **View** shows the job.
7. **Job Done** (designers and the office): is the job cut? Two lists, **Job done** (with when it
   finished) and **Not cut yet** (with sheets cut so far). Designers see only their own jobs
   unless they untick **Only my jobs**; the office can pick a designer. The dashboard has a
   **Job done** card too.

## Between Fastrack and PROMED

**Intercompany Loans**: ask to borrow, a manager approves, pay back in full or in part. The ledger
shows who owes what.

## Counting a rack

**Stock Count**: type what you counted. A difference waits for a manager. If stock moved after
your count, it is refused and you count again. Never fix a number by receiving extra sheets.

## Mistakes

- Received into the wrong rack: **Stock Movement**, find the receipt, **Correct**, with a reason.
- A finished program needs more cutting: **Jobs**, Job done, **Reopen**, with a reason.
- Everything is in the **Activity Log** (office and owner), with filters for self-approved and
  reopened.

## New in December 2026

- **Laser time.** On the laser screen, press **▶ Start** when the cut begins. Each **Cut done** adds the time to the program and the clock carries on for the next sheet; the last sheet stops it. Press **Pause** when the laser stops for something else. Starting another program pauses the first one. One stretch counts at most 8 hours. Type the Lantek time per sheet in **Min / sheet** when adding a job (or later with **Edit**); **Reports** then shows measured against planned time per job, also in the Excel and PDF.
- **Does a leftover fit?** On the laser screen, under the sheet tiles: type the part's width and length. It lists pieces of the same material and thickness, smallest first, with the safety margin. **Use this** picks the piece.
- **Photo of a ruined sheet.** In **Sheet ruined**, tap **Add a photo** (the phone opens its camera). The photo is saved with the ruined sheet; managers see **See photo** in the **Activity log**. Only the person who reported it can add the photo, within an hour.
- **Printed labels.** For when the marker rubs off: **Print label** on a new leftover's card, in a piece's detail, or **Print labels for these** for the list on screen (50 at most). One 100 × 50 mm label per piece, for a label printer or plain paper.
- **What to order.** **Sheet Inventory → What to order** lists every line that is low once the queue has its sheets. To order = queue needs + 2 × low-stock level − in stock. **Excel for the supplier** gives one sheet per company.
- **Count one rack a day.** The store dashboard and the **Stock Count** page show today's rack: the one counted longest ago. Tap a line to count it. It also shows how many racks were counted this month.
- **Weekly report by email.** **Settings → Weekly report by email**: type the addresses. Every Monday from 8:00 the month's report (PDF and Excel) is emailed to them. **Send it now** sends one straight away. The mail account goes in the server's `.env` file (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`); for Gmail use `smtp.gmail.com`, port 465, `SMTP_SECURE=true` and an App Password. WhatsApp is not built: it needs a paid WhatsApp Business account; forward the email instead.
