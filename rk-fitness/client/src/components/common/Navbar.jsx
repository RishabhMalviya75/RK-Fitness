import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import BrandLogo from './BrandLogo.jsx';
import Button from './Button.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const NAV_LINKS = [
  { label: 'Home', to: '/#home', matchPath: '/' },
  { label: 'About', to: '/#about' },
  { label: 'Facilities', to: '/#facilities' },
  { label: 'Membership', to: '/plans', matchPath: '/plans' },
  { label: 'Trainers', to: '/#trainers' },
  { label: 'Contact', to: '/#contact' },
];

function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname, hash } = useLocation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    navigate('/login', { replace: true });
  };

  const isLinkActive = (item) => {
    if (item.matchPath === '/plans') return pathname === '/plans';
    if (item.matchPath === '/') {
      return pathname === '/' && (!hash || hash === '#home');
    }
    return pathname === '/' && item.to.endsWith(hash) && Boolean(hash);
  };

  return (
    <header className="sticky top-0 z-50 bg-surface border-b border-outline">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin h-20 flex items-center justify-between gap-gutter-md">
        <BrandLogo to="/#home" />

        <nav aria-label="Primary Navigation" className="hidden lg:flex items-center gap-gutter-lg">
          {NAV_LINKS.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              className={`text-label-lg transition-colors duration-state-change ${
                isLinkActive(item)
                  ? 'text-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="hidden lg:flex items-center gap-gutter-sm shrink-0">
          {user ? (
            <>
              <Button to="/dashboard" variant="secondary" size={pathname === '/plans' ? 'sm' : 'md'}>
                Dashboard
              </Button>
              <Button type="button" variant="primary" onClick={handleLogout}>
                Logout
              </Button>
            </>
          ) : (
            <>
              <Button to="/login" variant="secondary" size={pathname === '/plans' ? 'sm' : 'md'}>
                Login
              </Button>
              <Button to="/register" variant="primary">
                Join Now
              </Button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
          className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded bg-surface-container border border-outline text-on-surface"
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            {mobileOpen ? 'close' : 'menu'}
          </span>
        </button>
      </div>

      {mobileOpen ? (
        <div className="lg:hidden bg-surface-container border-t border-outline px-gutter-md py-gutter-lg">
          <nav aria-label="Mobile Navigation" className="flex flex-col gap-gutter-md">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.label}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={`text-label-lg ${
                  isLinkActive(item) ? 'text-primary' : 'text-on-surface'
                }`}
              >
                {item.label}
              </Link>
            ))}
            <div className="grid grid-cols-2 gap-gutter-sm pt-gutter-sm border-t border-outline">
              {user ? (
                <>
                  <Button
                    to="/dashboard"
                    variant="secondary"
                    size="sm"
                    onClick={() => setMobileOpen(false)}
                  >
                    Dashboard
                  </Button>
                  <Button type="button" variant="primary" size="sm" onClick={handleLogout}>
                    Logout
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    to="/login"
                    variant="secondary"
                    size="sm"
                    onClick={() => setMobileOpen(false)}
                  >
                    Login
                  </Button>
                  <Button
                    to="/register"
                    variant="primary"
                    size="sm"
                    onClick={() => setMobileOpen(false)}
                  >
                    Join Now
                  </Button>
                </>
              )}
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}

export default Navbar;
