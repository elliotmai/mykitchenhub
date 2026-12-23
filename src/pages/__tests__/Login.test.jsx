import React from 'react';
import { Route, Routes } from 'react-router-dom';

import Login from '../Login';
import { renderWithProviders, screen, userEvent, authMock } from '../../test-utils';

const open = () =>
  renderWithProviders(
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/meal-plan" element={<p>This week</p>} />
    </Routes>,
    { route: '/login', user: null }
  );
const fill = async (fields) => {
  for (const [placeholder, value] of fields) {
    // eslint-disable-next-line no-await-in-loop
    await userEvent.type(screen.getByPlaceholderText(placeholder), value);
  }
};

describe('Login', () => {
  it('signs in and opens on this week', async () => {
    open();
    await fill([
      ['you@example.com', 'cook@example.com'],
      ['••••••••', 'hunter22'],
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByText('This week')).toBeInTheDocument();
  });

  it('says what went wrong', async () => {
    authMock.signInWithEmailAndPassword.mockRejectedValueOnce(
      authMock.__authError('auth/wrong-password')
    );
    open();
    await fill([
      ['you@example.com', 'cook@example.com'],
      ['••••••••', 'nope'],
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Incorrect password/i);
  });

  it('makes an account once both passwords match and are long enough', async () => {
    open();
    await userEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    await fill([
      ['Your name', 'Sam'],
      ['you@example.com', 'sam@example.com'],
    ]);
    const [first, second] = screen.getAllByPlaceholderText('••••••••');
    const send = () => userEvent.click(screen.getByRole('button', { name: 'Create Account' }));
    await userEvent.type(first, 'abc');
    await userEvent.type(second, 'abd');
    await send();
    expect(screen.getByRole('alert')).toHaveTextContent('Passwords do not match');
    await userEvent.type(second, '{Backspace}c');
    await send();
    expect(screen.getByRole('alert')).toHaveTextContent('at least 6 characters');
    await userEvent.type(first, 'defg');
    await userEvent.type(second, 'defg');
    await send();
    expect(await screen.findByText('This week')).toBeInTheDocument();
  });

  it('sends a reset email and goes back', async () => {
    open();
    await userEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }));
    await fill([['you@example.com', 'cook@example.com']]);
    await userEvent.click(screen.getByRole('button', { name: 'Send Reset Link' }));
    expect(await screen.findByText(/reset email sent/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Back to Login' }));
    expect(screen.getByRole('heading', { name: 'Welcome Back' })).toBeInTheDocument();
  });
});
