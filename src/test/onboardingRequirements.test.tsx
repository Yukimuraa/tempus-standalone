import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CompanyPlacementStep } from '../components/onboarding/CompanyPlacementStep';
import { OjtRequirementsStep } from '../components/onboarding/OjtRequirementsStep';
import {
  createDefaultOnboardingFormData,
  validateRequirementsStep,
} from '../services/onboardingService';
import { estimateOjtTimeline } from '../services/scheduleCalculations';
import type { OjtRequirementsData, WorkingScheduleData } from '../types/onboarding';

function ControlledRequirementsStep({
  initial,
  schedule,
  errors = {},
}: {
  initial: OjtRequirementsData;
  schedule?: WorkingScheduleData | null;
  errors?: Record<string, string>;
}) {
  const [req, setReq] = useState(initial);
  return (
    <OjtRequirementsStep
      value={req}
      schedule={schedule}
      errors={errors}
      onChange={setReq}
    />
  );
}

describe('Task 7: Onboarding Requirements, Timeline Preview & Placement Dates', () => {
  it('allows clearing Required OJT Hours completely, rejects non-numeric/negative input, and removes manual Expected Completion Date', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-23');
    render(
      <ControlledRequirementsStep
        initial={defaults.requirements}
        schedule={defaults.schedule}
      />,
    );

    const hoursInput = screen.getByLabelText(/Required OJT Hours/i) as HTMLInputElement;
    expect(hoursInput.value).toBe('600');

    // Can clear completely without forcing "0"
    fireEvent.change(hoursInput, { target: { value: '' } });
    expect(hoursInput.value).toBe('');

    // Rejects negative and alphabetic characters
    fireEvent.change(hoursInput, { target: { value: '-50' } });
    expect(hoursInput.value).toBe('');
    fireEvent.change(hoursInput, { target: { value: 'abc' } });
    expect(hoursInput.value).toBe('');

    // Accepts clean positive numeric entry
    fireEvent.change(hoursInput, { target: { value: '480' } });
    expect(hoursInput.value).toBe('480');

    // Manual Expected Completion Date input must be removed
    expect(screen.queryByLabelText(/Expected Completion Date/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/OJT Start Date/i)).toBeInTheDocument();
  });

  it('validates Required OJT Hours as required and positive, while allowing blank expectedCompletionDate', () => {
    const blankOk = validateRequirementsStep({
      requiredHours: 600,
      startDate: '2026-12-23',
      expectedCompletionDate: '',
      additionalRequirements: '',
    });
    expect(blankOk['requirements.expectedCompletionDate']).toBeUndefined();
    expect(Object.keys(blankOk)).toHaveLength(0);

    const zeroErr = validateRequirementsStep({
      requiredHours: 0,
      startDate: '2026-12-23',
      expectedCompletionDate: '',
      additionalRequirements: '',
    });
    expect(zeroErr['requirements.requiredHours']).toBeDefined();

    const negErr = validateRequirementsStep({
      requiredHours: -10,
      startDate: '2026-12-23',
      expectedCompletionDate: '',
      additionalRequirements: '',
    });
    expect(negErr['requirements.requiredHours']).toBeDefined();

    // Legacy expectedCompletionDate still validated when provided
    const legacyBad = validateRequirementsStep({
      requiredHours: 600,
      startDate: '2026-12-23',
      expectedCompletionDate: '2026-12-01',
      additionalRequirements: '',
    });
    expect(legacyBad['requirements.expectedCompletionDate']).toBeDefined();
  });

  it('calculates timeline accurately skipping non-training days and updates live on form changes', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-23');
    // Mon-Fri 08:00-17:00 with 60 min deducted break = 8 hrs/day
    // 600 hrs / 8 hrs/day = 75 training days = 15 weeks -> ends April 6, 2027
    const estimate = estimateOjtTimeline(600, '2026-12-23', defaults.schedule);
    expect(estimate.status).toBe('ready');
    expect(estimate.startingDateLabel).toBe('December 23, 2026');
    expect(estimate.totalTrainingDays).toBe(75);
    expect(estimate.durationLabel).toBe('15 weeks');
    expect(estimate.estimatedCompletionDateIso).toBe('2027-04-06');
    expect(estimate.estimatedCompletionLabel).toBe('April 6, 2027');

    // UI recalculates live when required hours or start date changes
    render(
      <ControlledRequirementsStep
        initial={defaults.requirements}
        schedule={defaults.schedule}
      />,
    );

    const preview = screen.getByRole('region', { name: /Estimated Timeline Preview/i });
    expect(within(preview).getByText('December 23, 2026')).toBeInTheDocument();
    expect(within(preview).getByText('75 days')).toBeInTheDocument();
    expect(within(preview).getByText('15 weeks')).toBeInTheDocument();
    expect(within(preview).getByText('April 6, 2027')).toBeInTheDocument();

    // Change Required Hours to 400 -> 50 days / 10 weeks
    fireEvent.change(screen.getByLabelText(/Required OJT Hours/i), { target: { value: '400' } });
    expect(within(preview).getByText('50 days')).toBeInTheDocument();
    expect(within(preview).getByText('10 weeks')).toBeInTheDocument();

    // Clear Required Hours -> honest missing-input message instead of fake date
    fireEvent.change(screen.getByLabelText(/Required OJT Hours/i), { target: { value: '' } });
    expect(
      within(preview).getByText(/Enter valid Required OJT Hours and an OJT Start Date/i),
    ).toBeInTheDocument();
  });

  it('shows honest provisional status for flexible schedules or when no training days are enabled', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-23');

    const flexEstimate = estimateOjtTimeline(600, '2026-12-23', {
      ...defaults.schedule,
      scheduleType: 'flexible',
    });
    expect(flexEstimate.status).toBe('flexible-schedule');
    expect(flexEstimate.estimatedCompletionDateIso).toBeNull();
    expect(flexEstimate.note).toMatch(/Flexible/i);

    const noDaysSchedule = {
      ...defaults.schedule,
      days: Object.fromEntries(
        Object.entries(defaults.schedule.days).map(([k, v]) => [k, { ...v, enabled: false }]),
      ) as WorkingScheduleData['days'],
    };
    const noDaysEstimate = estimateOjtTimeline(600, '2026-12-23', noDaysSchedule);
    expect(noDaysEstimate.status).toBe('no-working-days');
    expect(noDaysEstimate.estimatedCompletionDateIso).toBeNull();
  });

  it('keeps Placement Start Date and Placement End Date functional in Step 4', () => {
    const defaults = createDefaultOnboardingFormData('2026-12-23');
    render(
      <CompanyPlacementStep
        value={defaults.company}
        errors={{}}
        onChange={() => {}}
      />,
    );

    expect(screen.getByLabelText(/Placement Start Date/i)).toHaveValue('2026-12-23');
    expect(screen.getByLabelText(/Placement End Date/i)).toHaveValue('');
  });
});
