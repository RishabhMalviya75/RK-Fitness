import { useEffect, useState } from 'react';
import AlertBanner from '../common/AlertBanner.jsx';
import Button from '../common/Button.jsx';
import FormInput from '../common/FormInput.jsx';
import { updateProfileRequest } from '../../services/authService.js';

const PHONE_PATTERN = /^[+]?[0-9][0-9\s-]{7,14}$/;

function AccountSettingsSection({ profile, onSaved }) {
  const [name, setName] = useState(profile?.name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(profile?.name || '');
    setPhone(profile?.phone || '');
  }, [profile]);

  if (!profile) {
    return (
      <div className="bg-surface-container border border-outline rounded-lg p-gutter-lg">
        <p className="text-body-md text-on-surface-variant">
          Profile unavailable. Settings cannot be changed right now.
        </p>
      </div>
    );
  }

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    const nextErrors = {};

    if (trimmedName.length < 2) {
      nextErrors.name = 'Name must be at least 2 characters.';
    }
    if (!PHONE_PATTERN.test(trimmedPhone)) {
      nextErrors.phone = 'Enter a valid phone number.';
    }

    setErrors(nextErrors);
    setNotice(null);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      // updateProfileRequest resolves to the user object itself.
      const updatedUser = await updateProfileRequest({
        name: trimmedName,
        phone: trimmedPhone,
      });

      if (onSaved) onSaved(updatedUser);
      setNotice({ variant: 'success', message: 'Profile updated successfully.' });
    } catch (error) {
      setNotice({
        variant: 'error',
        message: error.message || 'Could not update your profile.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-surface-container border border-outline rounded-lg p-gutter-lg flex flex-col gap-gutter-md">
      {notice ? (
        <AlertBanner
          variant={notice.variant}
          message={notice.message}
          onClose={() => setNotice(null)}
        />
      ) : null}

      <p className="text-body-md text-on-surface-variant break-all">
        Signed in as <span className="text-on-surface">{profile.email}</span>. Email cannot be
        changed here.
      </p>

      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-gutter-md"
        aria-busy={saving}
        noValidate
      >
        <FormInput
          id="account-name"
          name="name"
          label="Full Name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (errors.name) setErrors((previous) => ({ ...previous, name: '' }));
            if (notice) setNotice(null);
          }}
          autoComplete="name"
          error={errors.name}
          required
        />

        <FormInput
          id="account-phone"
          name="phone"
          label="Phone Number"
          type="tel"
          value={phone}
          onChange={(event) => {
            setPhone(event.target.value);
            if (errors.phone) setErrors((previous) => ({ ...previous, phone: '' }));
            if (notice) setNotice(null);
          }}
          autoComplete="tel"
          error={errors.phone}
          required
        />

        <div>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default AccountSettingsSection;
