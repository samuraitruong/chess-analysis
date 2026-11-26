import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { EvalBar } from '../EvalBar';

describe('EvalBar', () => {
  it('displays formatted centipawn and mate labels', () => {
    const { rerender } = render(<EvalBar winPct={68} scoreLabel="+1.6" orientation="white" />);
    expect(screen.getByText('+1.6')).toBeInTheDocument();
    expect(screen.getByLabelText('Evaluation +1.6')).toBeInTheDocument();

    rerender(<EvalBar winPct={99} scoreLabel="M3" orientation="black" />);
    expect(screen.getByText('M3')).toBeInTheDocument();
    expect(screen.getByLabelText('Evaluation M3')).toBeInTheDocument();
  });

  it('positions label and bar segments according to orientation and advantage', () => {
    const { rerender } = render(<EvalBar winPct={75} scoreLabel="+2.1" orientation="white" />);
    expect(screen.getByText('+2.1').className).toContain('bottom-1.5');

    rerender(<EvalBar winPct={75} scoreLabel="+2.1" orientation="black" />);
    expect(screen.getByText('+2.1').className).toContain('top-1.5');

    rerender(<EvalBar winPct={20} scoreLabel="-3.0" orientation="white" />);
    expect(screen.getByText('-3.0').className).toContain('top-1.5');

    rerender(<EvalBar winPct={20} scoreLabel="-3.0" orientation="black" />);
    expect(screen.getByText('-3.0').className).toContain('bottom-1.5');
  });
});
