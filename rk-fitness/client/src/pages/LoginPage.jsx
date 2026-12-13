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

function LoginPage({ isAdminLogin = false }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const { login, logout } = useAuth();
  const navigate = useNavigate();

  const validate = () => {
    const nextErrors = {};
    if (!EMAIL_REGEX.test(email.trim())) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!password) {
      nextErrors.password = 'Please enter your password.';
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
      const user = await login({ email: email.trim(), password, rememberMe });
      if (isAdminLogin && user.role !== 'admin') {
        logout();
        setNotice({ variant: 'error', message: 'This account does not have admin access.' });
        return;
      }
      navigate(isAdminLogin ? '/admin' : '/dashboard', { replace: true });
    } catch (error) {
      const status = error?.response?.status;
      setNotice({
        variant: 'error',
        message:
          status === 429
            ? 'Too many login attempts. Please wait a few minutes and try again.'
            : getApiErrorMessage(error, 'Unable to sign in. Please try again.'),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = (event) => {
    event.preventDefault();
    setNotice({
      variant: 'info',
      message: 'Password reset will be available in a future release. Please contact gym support.',
    });
  };

  return (
    <AuthLayout
      tagline={isAdminLogin ? 'Admin Console' : 'Train Hard. Stay Strong.'}
      title={isAdminLogin ? 'Admin Login' : 'Member Login'}
      subtitle={
        isAdminLogin
          ? 'Protected administrator sign-in for RK FITNESS club management.'
          : 'Access your membership status, renewals, and payment history.'
      }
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
          id="login-email"
          name="email"
          label="Email Address"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (errors.email) setErrors((prev) => ({ ...prev, email: '' }));
          }}
          placeholder={isAdminLogin ? 'admin@rkfitness.in' : 'member@rkfitness.in'}
          error={errors.email}
        />

        <PasswordInput
          id="login-password"
          name="password"
          label="Password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (errors.password) setErrors((prev) => ({ ...prev, password: '' }));
          }}
          placeholder="Enter your password"
          error={errors.password}
        />

        <div className="flex items-center justify-between gap-gutter-sm">
          <label className="inline-flex items-center gap-gutter-xs cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded border-outline-variant bg-surface-container-low text-primary focus:ring-primary"
            />
            <span className="text-body-md text-on-surface-variant">Remember Me</span>
          </label>
          <a
            href="#forgot"
            onClick={handleForgotPassword}
            className="text-body-md text-primary hover:text-primary-hover"
          >
            Forgot Password?
          </a>
        </div>

        <Button type="submit" variant="primary" fullWidth disabled={submitting} className="mt-gutter-xs py-3.5">
          {submitting ? 'Signing in...' : 'Login'}
        </Button>
      </form>

      {!isAdminLogin ? (
        <p className="text-body-md text-on-surface-variant text-center">
          Don&apos;t have an account?{' '}
          <Link to="/register" className="text-primary hover:text-primary-hover">
            Register
          </Link>
        </p>
      ) : (
        <p className="text-body-md text-on-surface-variant text-center">
          Member account?{' '}
          <Link to="/login" className="text-primary hover:text-primary-hover">
            Go to Member Login
          </Link>
        </p>
      )}
    </AuthLayout>
  );
}

export default LoginPage;
