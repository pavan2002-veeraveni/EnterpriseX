import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { describe, it, expect } from 'vitest';
import { authSlice } from '@/features/auth/auth.slice';
import { uiSlice } from '@/store/ui.slice';
import { Sidebar } from '@/components/layout/Sidebar';

describe('Sidebar permission filtering', () => {
  it('hides Admin & Finance modules for Sales User without those permissions', () => {
    const testStore = configureStore({
      reducer: { auth: authSlice.reducer, ui: uiSlice.reducer },
      preloadedState: {
        auth: {
          isAuthenticated: true,
          isLoading: false,
          accessToken: 'tok',
          user: {
            id: 'u1',
            email: 'sales@enterprisex.com',
            firstName: 'Emma',
            lastName: 'Sales',
            organizationId: 'org1',
            roles: ['SALES_USER'],
            permissions: ['sales_orders:read', 'reports:read'],
          },
        },
        ui: { sidebarOpen: true, theme: 'light' as const },
      },
    });

    render(
      <Provider store={testStore}>
        <Sidebar />
      </Provider>
    );

    expect(screen.getByText('Sales & Orders')).toBeInTheDocument();
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
    expect(screen.queryByText('Admin & Users')).not.toBeInTheDocument();
    expect(screen.queryByText('Finance & GL')).not.toBeInTheDocument();
  });
});
