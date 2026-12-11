// Returning an untouched sheet that was borrowed from the other company's rack must also
// cancel the debt it created. Without this, issuing and returning the same sheet over and
// over would pile up inter-company debt that was never really owed, and settling it would
// move real sheets between Fastrack and PROMED.
import {audit} from './users.js';

/** Call inside the same transaction as the return, once per issue, with the sheets put back. */
export async function releaseLoanForReturn(c, issueId, returnedQty, actorId) {
 if (!(returnedQty > 0)) return null;
 const loan = (await c.query(
   "SELECT * FROM loans WHERE issue_id=$1 AND from_laser AND status IN ('open','repay_pending') FOR UPDATE", [issueId])).rows[0];
 if (!loan) return null;
 const owed = loan.qty - loan.repaid_qty - loan.repay_pending_qty;
 const release = Math.min(returnedQty, owed);
 if (release <= 0) return null;
 const left = loan.qty - release;
 // qty must stay above zero, so a fully returned loan is cancelled rather than zeroed.
 if (left <= loan.repaid_qty + loan.repay_pending_qty && left <= 0) {
  await c.query("UPDATE loans SET status='cancelled',closed_at=now(),note=$2 WHERE id=$1",
    [loan.id, 'Sheets returned to the lender untouched, so nothing is owed']);
 } else if (left <= loan.repaid_qty && !loan.repay_pending_qty) {
  // The rest was already repaid: the loan is settled, not left open with nothing owed.
  await c.query("UPDATE loans SET qty=$2,status='repaid',closed_at=now() WHERE id=$1", [loan.id, left]);
 } else {
  await c.query('UPDATE loans SET qty=$2 WHERE id=$1', [loan.id, left]);
 }
 await audit(c, actorId, 'LOAN_REDUCED_BY_RETURN', loan.id,
   {released: release, was: loan.qty, now: left <= 0 ? 0 : left, self_approved: true});
 return {released: release, remaining: Math.max(0, left)};
}
