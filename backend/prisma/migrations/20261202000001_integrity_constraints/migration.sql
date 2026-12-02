-- EnterpriseX PostgreSQL Integrity Constraints & Immutability Triggers

-- 1. Stock balances must never become negative
ALTER TABLE "stock_balances"
  ADD CONSTRAINT "chk_stock_balances_non_negative"
  CHECK ("quantityOnHand" >= 0 AND "quantityReserved" >= 0);

-- 2. Journal entry lines must be non-negative and cannot hold both debit and credit
ALTER TABLE "journal_entry_lines"
  ADD CONSTRAINT "chk_journal_lines_amounts"
  CHECK (
    "debitAmount" >= 0 AND
    "creditAmount" >= 0 AND
    ("debitAmount" = 0 OR "creditAmount" = 0)
  );

-- 3. Protect posted journal entries from modification or deletion
CREATE OR REPLACE FUNCTION prevent_posted_journal_mutation()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD."isPosted" = true THEN
    RAISE EXCEPTION 'Posted journal entries are immutable. Create a reversal entry instead.';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prevent_posted_journal_update
BEFORE UPDATE OR DELETE ON "journal_entries"
FOR EACH ROW EXECUTE FUNCTION prevent_posted_journal_mutation();

-- 4. Protect stock movements ledger from updates or deletions
CREATE OR REPLACE FUNCTION prevent_stock_movement_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Stock movement ledger entries are immutable.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_prevent_stock_movement_mutation
BEFORE UPDATE OR DELETE ON "stock_movements"
FOR EACH ROW EXECUTE FUNCTION prevent_stock_movement_mutation();
