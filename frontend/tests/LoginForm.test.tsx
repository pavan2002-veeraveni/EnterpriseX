import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect } from 'vitest';
import { store } from '@/store';
import { LoginForm } from '@/features/auth/components/LoginForm';

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <Provider store={store}>
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </Provider>
  );
}

describe('LoginForm', () => {
  it('renders email, password inputs, submit button, and interactive demo credentials', () => {
    renderWithProviders(<LoginForm />);
    const emailInput = screen.getByLabelText(/email address/i) as HTMLInputElement;
    const passwordInput = screen.getByLabelText(/^password$/i) as HTMLInputElement;
    expect(emailInput).toBeInTheDocument();
    expect(passwordInput).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument();
    expect(screen.getByText(/demo login credentials/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /ERP Admin/i }));
    expect(emailInput.value).toBe('admin@enterprisex.com');
    expect(passwordInput.value).toBe('Admin@123456');
  });

  it('validates invalid email format via Zod before submission', async () => {
    renderWithProviders(<LoginForm />);
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'not-an-email' } });
    fireEvent.submit(screen.getByRole('button', { name: /sign in/i }).closest('form')!);
    await waitFor(() => {
      expect(screen.getByText(/invalid email address/i)).toBeInTheDocument();
    });
  });
});
