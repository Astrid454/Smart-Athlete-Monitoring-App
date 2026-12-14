import { Component, OnChanges, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AthleteApi, AthleteEmailTaken, AthleteProfile } from '../../core/api/athlete-api';
import { apiErrorMessage, httpStatus } from '../../core/api/api-error';

@Component({
  selector: 'app-athlete-form',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './athlete-form.html',
  styleUrl: './coach.scss',
})
export class AthleteForm implements OnChanges {
  private readonly data = inject(AthleteApi);
  readonly profile = input.required<AthleteProfile | null>();
  readonly saved = output<number>();
  readonly pending = signal(false);
  readonly error = signal('');
  readonly form = new FormGroup({
    fullName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(150)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(254)],
    }),
    heartRateThresholdBpm: new FormControl<number | null>(null, [
      Validators.required,
      Validators.min(1),
      Validators.max(32767),
      (control) => (Number.isInteger(control.value) ? null : { integer: true }),
    ]),
    password: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        (control) => (/^\s+$/.test(control.value) ? { blank: true } : null),
        (control) =>
          Array.from(control.value).length >= 12 &&
          new TextEncoder().encode(control.value).length <= 72
            ? null
            : { length: true },
      ],
    }),
  });
  readonly fields = [
    {
      key: 'fullName',
      label: 'Full name',
      type: 'text',
      autocomplete: 'name',
      error: 'Enter a name of up to 150 characters.',
    },
    {
      key: 'email',
      label: 'Email',
      type: 'email',
      autocomplete: 'email',
      error: 'Enter a valid email address of up to 254 characters.',
    },
    {
      key: 'heartRateThresholdBpm',
      label: 'Heart-rate threshold (bpm)',
      type: 'number',
      autocomplete: 'off',
      error: 'Enter a positive whole number in BPM within the configured threshold range.',
    },
    {
      key: 'password',
      label: 'Initial password',
      type: 'password',
      autocomplete: 'new-password',
      error: 'Use at least 12 characters and at most 72 UTF-8 bytes.',
    },
  ] as const;

  ngOnChanges(): void {
    const profile = this.profile();
    this.form.reset({
      fullName: profile?.fullName ?? '',
      email: profile?.email ?? '',
      heartRateThresholdBpm: profile?.heartRateThresholdBpm ?? null,
      password: { value: '', disabled: !!profile },
    });
    this.error.set('');
  }

  showError(field: keyof typeof this.form.controls): boolean {
    const control = this.form.controls[field];
    return control.invalid && control.touched;
  }

  async submit(): Promise<void> {
    if (this.pending()) return;
    this.error.set('');
    const { fullName, email } = this.form.controls;
    fullName.setValue(fullName.value.trim());
    email.setValue(email.value.trim());
    this.form.markAllAsTouched();
    const values = this.form.getRawValue();
    if (this.form.invalid || values.heartRateThresholdBpm === null) return;

    const profile = this.profile();
    const changes = {
      fullName: values.fullName,
      email: values.email,
      heartRateThresholdBpm: values.heartRateThresholdBpm,
    };
    this.pending.set(true);
    try {
      const athlete = profile
        ? await this.data.update(profile.id, changes)
        : await this.data.create(changes, values.password);
      this.form.controls.password.reset();
      this.saved.emit(athlete.id);
    } catch (error) {
      if (error instanceof AthleteEmailTaken) {
        email.setErrors({ taken: true });
        email.markAsTouched();
      } else {
        this.error.set(
          httpStatus(error) === 400
            ? this.validationError(!!profile)
            : apiErrorMessage(error, 'Could not save this athlete. Please try again.'),
        );
      }
    } finally {
      this.pending.set(false);
    }
  }

  private validationError(editing: boolean): string {
    const fields = editing
      ? 'the name, email and configured heart-rate threshold range'
      : 'the name, email, initial password and configured heart-rate threshold range';
    return (
      'The server rejected these values. Check ' +
      fields +
      '. Ask your administrator for the allowed BPM limits.'
    );
  }
}
