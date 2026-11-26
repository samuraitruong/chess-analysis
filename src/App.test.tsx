import { render, screen } from '@testing-library/react';
import App from './App';

describe('App smoke test', () => {
  it('renders application shell heading', () => {
    render(<App />);
    expect(screen.getByText('Grandmaster Studio')).toBeInTheDocument();
  });
});
