import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  from12HourValue,
  IosWheelTimePicker,
  to12HourValue,
} from '../components/attendance/IosWheelTimePicker';

describe('IosWheelTimePicker', () => {
  it('converts accurately between 24-hour and 12-hour wheel indices', () => {
    expect(to12HourValue('00:00')).toEqual({ hourIdx: 11, minuteIdx: 0, meridiemIdx: 0 });
    expect(to12HourValue('08:30')).toEqual({ hourIdx: 7, minuteIdx: 30, meridiemIdx: 0 });
    expect(to12HourValue('12:15')).toEqual({ hourIdx: 11, minuteIdx: 15, meridiemIdx: 1 });
    expect(to12HourValue('17:45')).toEqual({ hourIdx: 4, minuteIdx: 45, meridiemIdx: 1 });

    expect(from12HourValue(11, 0, 0)).toBe('00:00');
    expect(from12HourValue(7, 30, 0)).toBe('08:30');
    expect(from12HourValue(11, 15, 1)).toBe('12:15');
    expect(from12HourValue(4, 45, 1)).toBe('17:45');
  });

  it('renders scrollable HR, MIN, AM/PM columns and supports click and keyboard navigation', () => {
    const onChange = vi.fn();
    render(
      <IosWheelTimePicker
        label="Morning Time In"
        value="08:00"
        onChange={onChange}
      />,
    );

    const hourList = screen.getByRole('listbox', { name: 'Morning Time In hour' });
    const minList = screen.getByRole('listbox', { name: 'Morning Time In minute' });
    const periodList = screen.getByRole('listbox', { name: 'Morning Time In period' });

    expect(hourList).toBeInTheDocument();
    expect(minList).toBeInTheDocument();
    expect(periodList).toBeInTheDocument();

    // Keyboard ArrowDown increments hour from 08 to 09
    fireEvent.keyDown(hourList, { key: 'ArrowDown' });
    expect(onChange).toHaveBeenCalledWith('09:00');

    // Keyboard ArrowDown on period toggles AM to PM
    fireEvent.keyDown(periodList, { key: 'ArrowDown' });
    expect(onChange).toHaveBeenCalledWith('20:00');

    // Clicking option 05 in minute column updates minutes
    const min05 = within(minList).getByRole('option', { name: '05' });
    fireEvent.click(min05);
    expect(onChange).toHaveBeenCalledWith('08:05');
  });

  it('renders empty state with Set Time action when value is empty', () => {
    const onChange = vi.fn();
    render(
      <IosWheelTimePicker
        label="Morning Time Out"
        value=""
        defaultWhenSet="12:00"
        onChange={onChange}
      />,
    );

    expect(screen.getByText('No time recorded')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Set Time' }));
    expect(onChange).toHaveBeenCalledWith('12:00');
  });
});
