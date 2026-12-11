# Fastrack Inventory: test cases

Every case runs automatically in a real browser or against the real server, on a test copy of the
database with made-up data, never the factory's. Last full run: **9 Dec 2026**: every case passes.

**How to read it:** *Who* is the person who does it in the factory. *Situation* is what happens.
*Must happen* is the correct behaviour. *Result*: ✅ passed, 🔧 was wrong and is now fixed and passing.

| Who | Sign-in for testing |
|---|---|
| Admin | `jaise@admin` |
| Manager | `jithin@manager` |
| Programmer | `aneesh@programmer` |
| Store | `franklin@store` |
| Laser operator | `rahul@operator`, `siva@operator` |
| Designer | `amal@designer` |
| Owner | `prasad@owner` |
| Accountant | `stemil@accountant` |

## 1. Laser operator (Laser Workspace)

| ID | Situation | Must happen | Result |
|---|---|---|---|
| L-01 | Cut a sheet from rack A0 on a phone | One tap of **Cut done**: 1 of 3 cut, A0 12 → 11 | ✅ |
| L-02 | Cut from a leftover by scanning or typing `ft-2` | Leftover marked used, full-sheet stock untouched | ✅ |
| L-03 | Leftover after the cut | Screen shows the name to write on the steel with a marker (e.g. FT-SS12-4); a plain label can be printed instead; **no QR sticker** | ✅ |
| L-04 | Sheet ruined | Comes off stock as scrap, does **not** count as cut, the job still needs a sheet | ✅ |
| L-05 | Take a sheet from the other company's rack | Warning first; after confirming, a loan is recorded automatically | ✅ |
| L-06 | Finish every program of a job | Job marked completed; designer and office get a notice | ✅ |
| L-07 | Report a problem (no sheet, machine…) | Office told at once; card says "Problem reported" | ✅ |
| L-08 | Laser PC keyboard: keys 1–9, Enter, scanner | 1–9 picks the sheet, Enter is Cut done, Enter twice still cuts once | ✅ |
| L-09 | Cut-done animation | Ring and tick show, never block the next tap | ✅ |
| L-10 | Operator tries office actions | Receive stock, users, loans all refused by the server (403) | ✅ |

## 2. Office: Manager, Programmer, Admin

| ID | Situation | Must happen | Result |
|---|---|---|---|
| O-01 | Add a job for a sheet that is out of stock | Alert first; after confirming the job is added, queue says "Out of stock" | ✅ |
| O-02 | Change priority in the Job Queue | Rows slide to the new order, confirmation toast, toast goes by itself | ✅ |
| O-03 | Cancel a job with a reason | Cancelled and gone from the queue | ✅ |
| O-04 | Change the sheet count; reopen a finished program | Count updated; reopened only with a reason | ✅ |
| O-05 | Find the smallest leftover that fits a part | FT-2 450×900 for a 380×590 part with the 10 mm margin | ✅ |
| O-06 | See a laser problem and mark it solved | Shown first on the dashboard; operator told it is solved | ✅ |
| O-08 | Name a leftover in the office | Gets the next FT name to write on the piece (or print a plain label); numbers never reused | ✅ |
| O-09 | Move, correct the size of, scan and scrap a leftover | Each works and is recorded | ✅ |
| O-10 | Approvals: reject a loan; send a count back | Both rejected with the right status | ✅ |
| O-11 | Reports for every period; Excel, PDF, inventory list | All download and open | ✅ |
| O-12 | Catalog: add a material | Offered at once on Stock In | ✅ |
| O-13 | Settings: safety margin, low-stock level | Saved; the line turns amber at its level | ✅ |
| O-14 | Activity log quick filters | Self-approved, reopened, scrapped, corrections all listed | ✅ |

## 3. Store

| ID | Situation | Must happen | Result |
|---|---|---|---|
| S-01 | Receive 3 sheets into A0 | A0 12 → 15 | ✅ |
| S-02 | Correct a wrong receipt, with a reason | A0 back to 12 | ✅ |
| S-03 | A whole delivery in one go (3 lines, 7 sheets) | Saved together under one delivery note | ✅ |
| S-04 | Download the Excel template | Columns: Company, Material, Thickness, Size, Rack, Quantity, Note | ✅ |
| S-05 | Import a bad Excel file | Every bad row named; **nothing** imported | ✅ |
| S-06 | Import a good Excel file | Stock added to the right racks | ✅ |
| S-07 | Count a rack with a difference | Waits for a manager; stock unchanged until approved | ✅ |
| S-08 | Manager accepts the count | Stock corrected 5 → 4 | ✅ |
| S-09 | PROMED borrows 2 sheets; partial repayment | Live on Approvals; sheets move; ledger says 1 still owed | ✅ |

## 4. Admin only

| ID | Situation | Must happen | Result |
|---|---|---|---|
| A-01 | Create an account, then switch it off | First sign-in forces a new password; switched-off person thrown out at once | ✅ |
| A-02 | Change a role; reset a password | Sign-in name changes to name@role; reset forces a new password | ✅ |
| A-03 | Add and delete a shelf | Admin can; the manager sees racks read-only | ✅ |
| A-04 | Backups page | Shows where backups go and the restore steps | ✅ |

## 5. Designer, Owner, Accountant (looking only)

| ID | Situation | Must happen | Result |
|---|---|---|---|
| V-01 | Designer's job is finished | Designer told; cannot add jobs | ✅ |
| V-02 | Accountant tries to change anything | Every change refused; no borrow form | ✅ |
| V-03 | Accountant downloads reports from the dashboard | All three downloads work | ✅ |
| V-04 | Owner and laser problems | Owner does not see laser problems | ✅ |

## 6. Everyone

| ID | Situation | Must happen | Result |
|---|---|---|---|
| E-01 | Each of the 8 roles opens every menu page | Exactly the right menu; every page opens without error | ✅ |
| E-02 | Someone calls a page that is not their job | Refused by the server (403), not just a hidden button | ✅ |
| E-03 | Sign in as `rahul@operator`, `Rahul`, `RAHUL@OPERATOR` | All work; a wrong password gets a plain message | ✅ |
| E-04 | Change your own password | New password works | ✅ |
| E-05 | Logo, slim menu, search, Ctrl+K | Logo goes home; search finds leftovers, jobs, finished jobs | ✅ |
| E-06 | Bell: unread count, mark all read | Works | ✅ |
| E-07 | Dashboard panels, recent activity search, sort, pages | All work | ✅ |
| E-08 | Sheet Inventory totals, search, low stock, by rack | Totals match the database | ✅ |
| E-09 | Server unreachable | Red "connection lost" banner; clears when it is back | ✅ |
| E-10 | "Less motion" setting | Animations off | ✅ |
| E-11 | **Every button, tab and link on every page, for each role** | No crash, no server error | ✅ 8 roles, 395 buttons, tabs and links, 0 errors |

## 7. Real-life situations: does the system cope?

These are the things that go wrong on a normal day. Each one is acted out against the server.

| ID | Who | Situation | Must happen | What the system did |
|---|---|---|---|---|
| R-01 | Operator | Double-clicks **Cut done**, or holds Enter | One sheet only | ✅ Counted once, stock 3 → 2 |
| R-02 | 2 operators | Both press Cut done on the last sheet of a job at the same moment | One counts; the other is told it is already cut | ✅ One counts; the other: "All sheets for this program are already cut" |
| R-03 | 2 operators | Two jobs grab the only sheet in a rack at once | One gets it, the other is refused; stock 0, never −1 | ✅ One gets it; stock 0, never −1 |
| R-04 | Operator | Cut done from a rack that has none of that sheet | Refused with a message | ✅ "Not enough of that sheet on that rack" |
| R-05 | Operator | Takes from the other company's rack | Asks to confirm, then records the loan | ✅ "That rack belongs to PROMED, but this job is for FASTRACK…"; loan recorded after confirming |
| R-06 | Operator | Sheet ruined with no reason | Asks for a reason | ✅ "Give a reason for the ruined sheet" |
| R-07 | 2 operators | Both report the same problem | Second is told it is already reported | ✅ "A problem is already reported for this program. The office has been told." |
| R-08 | Office + operator | Office cancels the job while the operator is about to cut | Cut refused: "This job was cancelled" | ✅ "This job was cancelled" |
| R-09 | Operator | Wi-Fi drops just after Cut done; the screen retries | Still one sheet | ✅ Still one sheet |
| R-10 | 2 operators | Both scan the same label at once | One saved, the other told to use the next label | ✅ One saved; the other told to use the next label |
| R-11 | Operator | The label roll runs out | "No label left": the piece still gets a name to write on | ✅ Piece still named (FT-28) |
| R-12 | Operator | Types a wrong leftover size (5 mm, 99999, "abc") | Refused with a message | ✅ All refused with a message |
| R-13 | Operator | Scans a leftover that was already scrapped | Refused | ✅ "FT-5 is already scrapped" |
| R-14 | Office | Same Lantek program number entered twice | Warned | ✅ Allowed (two jobs may share a Lantek number), but the form warns and names the other job |
| R-15 | Office | Job form filled wrongly (no name, bad date, 0 sheets…) | Each refused with a message | ✅ All six refused |
| R-16 | Office | Cancels a job that is half cut | Refused with the reason | ✅ "Sheets are already cut for this job. Reduce the sheet count of its programs instead." |
| R-17 | Office | A finished job needs one more sheet | Reopen with a reason; the operator cannot | ✅ Operator refused; office needs a reason; back in the queue |
| R-18 | Office | Lowers the sheet count below what is already cut | Handled without breaking the count | ✅ "Cannot go below 2 sheet(s): that many are already cut or issued" |
| R-19 | Office | Job for a sheet that is not in stock | Saved; laser card says to report it | ✅ Saved; laser card says no sheet is in stock |
| R-20 | Store | Types 0, −5, 2.5, "ten" or a huge number in Stock In | Refused | ✅ All five refused |
| R-21 | Store | Received into the wrong rack; corrects it twice | First correction works; second refused | ✅ First works; second: "This receipt was already corrected" |
| R-22 | Store + manager | Count differs; stock moves before approval | Store cannot approve own count; stale count refused | ✅ Store cannot approve (403); stale count: "Stock moved since this count was taken. Reject it and count again." |
| R-23 | Manager | Borrows more than the other company has | Approval refused; stock never negative | ✅ "Not enough available sheets at that rack" |
| R-24 | Manager | Pays back more than is owed; pays back part | Over-payment refused; part payment accepted | ✅ "Only 3 sheet(s) are still owed"; part payment accepted, 2 still owed |
| R-25 | Anyone | Someone guesses passwords | Blocked for 15 minutes after 8 tries | ✅ Blocked after 8 wrong tries: "Too many tries. Wait 15 minutes, or ask the Admin to reset your password." |
| R-26 | Admin | New person; later leaves the company | Must change temporary password; switched off = signed out at once | ✅ Forced password change; switched off = signed out at once |
| R-27 | Anyone | Two people named Rahul | Plain "rahul" asks which one; name@role works | 🔧 **Was wrong:** plain "rahul" said "username or password is not right". **Fixed:** each Rahul types just "rahul" and their own password; if both have the same password, they are asked to type name@role |
| R-28 | Anyone | Types HTML or SQL into a field | Stored as plain text; nothing runs | ✅ Stored as plain text; SQL characters in search are harmless |
| R-29 | Admin | Deletes a rack that still holds sheets | Refused | ✅ "A0 still holds 24 sheet(s) or leftover piece(s). Move or use them first." |
| R-30 | Manager | Tries to change racks | Refused (admin only) | ✅ Refused (403) |
| R-31 | Store | Chooses a Word file or an empty file for Import | Refused with a message | ✅ "That file is not a valid .xlsx workbook" |
| R-32 | Anyone | A job named `<img onerror=alert(1)>` is shown on Job Queue and Jobs | Shown as text, nothing runs | ✅ Shown as text, no pop-up |

## Also run

- **Server tests:** 37 of 37 pass (stock never negative, repeat-safe saves, roles, labels, same first name).
- **Browser smoke test:** one whole shift from sign-in to loan ledger passes.

## How to run them again

```
bash tools/walkthrough/run-all.sh          # sections 1 to 6
python3 tools/walkthrough/buttons.py       # every button, every role
python3 tools/walkthrough/scenarios.py     # section 7
```
These need PostgreSQL, Chrome and Python with Playwright on a test machine, never the factory server.
