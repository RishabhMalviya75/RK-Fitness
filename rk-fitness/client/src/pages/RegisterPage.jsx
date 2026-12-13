import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AuthLayout from '../components/common/AuthLayout.jsx';
import FormInput from '../components/common/FormInput.jsx';
import PasswordInput from '../components/common/PasswordInput.jsx';
import Button from '../components/common/Button.jsx';
import AlertBanner from '../components/common/AlertBanner.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getApiErrorMessage } from '../services/api.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function RegisterPage() {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const handleChange = (field) => (event) => {
    const value = event.target.value;
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const validate = () => {
    const nextErrors = {};
    if (form.name.trim().length < 2) {
      nextErrors.name = 'Please enter your full name.';
    }
    if (!EMAIL_REGEX.test(form.email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (form.phone.replace(/\D/g, '').length < 10) {
      nextErrors.phone = 'Enter a valid 10-digit phone number.';
    }
    if (form.password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }
    if (!form.confirmPassword || form.confirmPassword !== form.password) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }
    return nextErrors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      setNotice(null);
      return;
    }

    setNotice(null);
    setSubmitting(true);
    try {
      await register({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
        confirmPassword: form.confirmPassword,
      });
      navigate('/dashboard', { replace: true });
    } catch (error) {
      const status = error?.response?.status;
      const message = getApiErrorMessage(error, 'Unable to create your account. Please try again.');
      if (status === 409) {
        setErrors((prev) => ({ ...prev, email: 'This email is already registered.' }));
      }
      setNotice({ variant: 'error', message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      tagline="Train Hard. Stay Strong."
      title="Create Member Account"
      subtitle="Start your membership and manage your training online."
    >
      {notice ? (
        <AlertBanner
          variant={notice.variant}
          message={notice.message}
          onClose={() => setNotice(null)}
        />
      ) : null}

      <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md" noValidate>
        <FormInput
          id="reg-name"
          name="name"
          label="Full Name"
          type="text"
          required
          autoComplete="name"
          value={form.name}
          onChange={handleChange('name')}
          placeholder="Rohan Kulkarni"
          error={errors.name}
        />

        <FormInput
          id="reg-email"
          name="email"
          label="Email Address"
          type="email"
          required
          autoComplete="email"
          value={form.email}
          onChange={handleChange('email')}
          placeholder="rohan@example.in"
          error={errors.email}
        />

        <FormInput
          id="reg-phone"
          name="phone"
          label="Phone Number"
          type="tel"
          required
          autoComplete="tel"
          value={form.phone}
          onChange={handleChange('phone')}
          placeholder="+91 98765 43210"
          error={errors.phone}
        />

        <PasswordInput
          id="reg-password"
          name="password"
          label="Password"
          required
          autoComplete="new-password"
          value={form.password}
          onChange={handleChange('password')}
          placeholder="Minimum 8 characters"
          error={errors.password}
        />

        <PasswordInput
          id="reg-confirm"
          name="confirmPassword"
          label="Confirm Password"
          required
          autoComplete="new-password"
          value={form.confirmPassword}
          onChange={handleChange('confirmPassword')}
          placeholder="Re-enter your password"
          error={errors.confirmPassword}
        />

        <Button type="submit" variant="primary" fullWidth disabled={submitting} className="mt-gutter-xs py-3.5">
          {submitting ? 'Creating account...' : 'Create Account'}
        </Button>
      </form>

      <p className="text-body-md text-on-surface-variant text-center">
        Already have an account?{' '}
        <Link to="/login" className="text-primary hover:text-primary-hover">
          Login
        </Link>
      </p>
    </AuthLayout>
  );
}

export default RegisterPage;
