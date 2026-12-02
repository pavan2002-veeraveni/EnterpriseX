describe('Workflow 5: Invoice Duplicate Prevention & Idempotency', () => {
  const processedKeys = new Map<string, any>();

  function processInvoice(key: string, invoiceNumber: string, amount: number) {
    if (processedKeys.has(key)) {
      return { status: 200, isDuplicate: true, invoice: processedKeys.get(key) };
    }
    const record = { invoiceNumber, amount, status: 'POSTED', postedAt: new Date().toISOString() };
    processedKeys.set(key, record);
    return { status: 201, isDuplicate: false, invoice: record };
  }

  it('should process invoice on first request', () => {
    const key = 'idem-key-inv-001';
    const res = processInvoice(key, 'INV-2026-001', 5000);
    expect(res.status).toBe(201);
    expect(res.isDuplicate).toBe(false);
  });

  it('should prevent duplicate invoice posting on repeated request with same key', () => {
    const key = 'idem-key-inv-001';
    const res = processInvoice(key, 'INV-2026-001', 5000);
    expect(res.status).toBe(200);
    expect(res.isDuplicate).toBe(true);
    expect(res.invoice.invoiceNumber).toBe('INV-2026-001');
  });
});
