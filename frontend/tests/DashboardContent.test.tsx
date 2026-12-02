import { render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi } from 'vitest';
import { DashboardContent } from '@/features/dashboard/components/DashboardContent';
import { api } from '@/lib/api';

vi.mock('@/lib/api', () => ({
  api: { get: vi.fn() },
}));

describe('DashboardContent', () => {
  it('renders error alert instead of fake hardcoded KPIs when backend fails', async () => {
    (api.get as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Network Error'));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <DashboardContent />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Failed to load dashboard metrics/i);
    });
    expect(screen.queryByText(/372,000/)).not.toBeInTheDocument();
  });

  it('renders real API KPIs when backend succeeds', async () => {
    (api.get as ReturnType<typeof vi.fn>).mockImplementation((url: string) => {
      if (url === '/reports/dashboard') {
        return Promise.resolve({
          data: {
            data: {
              kpi: {
                totalRevenue: 12500,
                totalPurchases: 4400,
                inventoryValuation: 14800,
                accountsPayable: 1000,
                accountsReceivable: 2500,
                pendingApprovals: 2,
                totalSalesOrders: 3,
                totalPurchaseOrders: 1,
              },
              trends: [],
              recentActivities: [],
            },
          },
        });
      }
      return Promise.resolve({ data: { data: [] } });
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <DashboardContent />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('$12,500')).toBeInTheDocument();
      expect(screen.getByText('$4,400')).toBeInTheDocument();
    });
  });
});
