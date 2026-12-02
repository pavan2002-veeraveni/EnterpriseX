describe('Financial Ledger Double-Entry Balance Verification', () => {
  function validateJournalBalance(lines: Array<{ debit: number; credit: number }>) {
    const totalDebits = lines.reduce((s, l) => s + l.debit, 0);
    const totalCredits = lines.reduce((s, l) => s + l.credit, 0);
    const diff = Math.abs(totalDebits - totalCredits);
    return {
      isValid: diff < 0.001,
      totalDebits,
      totalCredits,
      difference: diff
    };
  }

  it('should validate perfectly balanced journal entry', () => {
    const lines = [
      { debit: 1500.00, credit: 0 },
      { debit: 0, credit: 1500.00 },
    ];
    const res = validateJournalBalance(lines);
    expect(res.isValid).toBe(true);
    expect(res.difference).toBe(0);
  });

  it('should reject unbalanced journal entry', () => {
    const lines = [
      { debit: 1500.00, credit: 0 },
      { debit: 0, credit: 1400.00 },
    ];
    const res = validateJournalBalance(lines);
    expect(res.isValid).toBe(false);
    expect(res.difference).toBe(100.00);
  });

  it('should support multi-leg balanced transactions', () => {
    const lines = [
      { debit: 1000.00, credit: 0 }, // Inventory
      { debit: 100.00, credit: 0 },  // VAT Input Tax
      { debit: 0, credit: 1100.00 }, // Accounts Payable
    ];
    const res = validateJournalBalance(lines);
    expect(res.isValid).toBe(true);
    expect(res.totalDebits).toBe(1100.00);
    expect(res.totalCredits).toBe(1100.00);
  });
});
