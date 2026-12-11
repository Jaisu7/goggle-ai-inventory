# Pilot checklist (first two weeks)

## Before day 1 (office PC)
- [ ] Run `scripts\Install-FastrackInventory.ps1` (applies every database update, including loans, counts and reports).
- [ ] Run `scripts\Register-StartupTask.ps1` as Administrator. Restart the PC once and check the site opens without anyone logging in.
- [ ] Run `scripts\Register-BackupTask.ps1 -CopyTo <another drive or network folder>`. Then run `Start-ScheduledTask -TaskName 'Fastrack Inventory Backup'` and check a file appears.
- [ ] Practise a restore on a spare PC with `Restore-FastrackInventory.ps1` once.
- [ ] Test the Windows scripts changed on 11 Dec 2026: [WINDOWS_SCRIPTS_TO_TEST.md](WINDOWS_SCRIPTS_TO_TEST.md).
- [ ] Give the PC a fixed address in the router so the link never changes. Put the link on the laser PC desktop.
- [ ] Create users (Users page). Everyone changes the temporary password at first sign-in.
- [ ] Check the catalog (Catalog page): materials, thicknesses, sizes, racks, L1 to L5.
- [ ] Import opening stock from Excel (opening mode), then do a physical count of every rack with Stock Count.
- [ ] Repository on GitHub set to Private.

## Day 1
- [ ] Walk the operator through one real job from queue to leftover.
- [ ] Walk the store manager through Receive and Stock Count.
- [ ] Manager approves one real or practice loan and repayment.

## Every day
- [ ] Manager clears the Approvals badge.
- [ ] Operator presses Cut done after every sheet, and Sheet ruined for every spoiled one.

## End of week 1 and 2
- [ ] Compare the Month report with the real sheets used.
- [ ] Count five racks. Any difference: find out why before changing the number.
- [ ] Write down what people found slow or confusing. Fix the top three.

