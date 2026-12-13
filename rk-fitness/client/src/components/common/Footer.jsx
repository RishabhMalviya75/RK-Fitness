import { Link } from 'react-router-dom';

function Footer({ compact = false }) {
  if (compact) {
    return (
      <footer className="bg-surface border-t border-outline py-gutter-xl">
        <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin flex flex-col sm:flex-row items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <span className="font-headline text-headline-md text-on-surface">RK FITNESS</span>
            <span className="text-label-sm text-primary uppercase">
              Train Hard. Stay Strong.
            </span>
          </div>
          <p className="text-label-sm text-on-surface-variant">
            © 2026 RK FITNESS. All rights reserved.
          </p>
        </div>
      </footer>
    );
  }

  return (
    <footer className="bg-surface border-t border-outline py-gutter-xl">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin grid grid-cols-1 md:grid-cols-4 gap-gutter-xl">
        <div className="flex flex-col gap-gutter-sm">
          <span className="font-headline text-headline-md text-on-surface tracking-wider">
            RK FITNESS
          </span>
          <p className="text-label-sm text-primary uppercase tracking-widest">
            Train Hard. Stay Strong.
          </p>
          <p className="text-body-md text-on-surface-variant">
            International strength and conditioning club in the heart of Bengaluru.
          </p>
        </div>

        <div className="flex flex-col gap-gutter-sm">
          <p className="text-label-lg text-on-surface uppercase">Quick Links</p>
          <Link to="/#about" className="text-body-md text-on-surface-variant hover:text-primary">
            About Us
          </Link>
          <Link
            to="/#facilities"
            className="text-body-md text-on-surface-variant hover:text-primary"
          >
            Facilities
          </Link>
          <Link to="/plans" className="text-body-md text-on-surface-variant hover:text-primary">
            Membership Plans
          </Link>
          <Link
            to="/dashboard"
            className="text-body-md text-on-surface-variant hover:text-primary"
          >
            Member Portal
          </Link>
        </div>

        <div className="flex flex-col gap-gutter-sm">
          <p className="text-label-lg text-on-surface uppercase">Contact</p>
          <p className="text-body-md text-on-surface-variant">
            42 Indiranagar 100 Ft Rd, Bengaluru
          </p>
          <p className="font-mono text-mono-md text-on-surface-variant">+91 80 4123 9800</p>
          <p className="text-body-md text-on-surface-variant">hello@rkfitness.in</p>
        </div>

        <div className="flex flex-col gap-gutter-sm">
          <p className="text-label-lg text-on-surface uppercase">Follow Us</p>
          <div className="flex items-center gap-gutter-sm">
            <a
              href="https://instagram.com"
              target="_blank"
              rel="noreferrer"
              aria-label="Instagram"
              className="w-10 h-10 rounded bg-surface-container border border-outline hover:border-primary flex items-center justify-center text-on-surface transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                photo_camera
              </span>
            </a>
            <a
              href="https://youtube.com"
              target="_blank"
              rel="noreferrer"
              aria-label="YouTube"
              className="w-10 h-10 rounded bg-surface-container border border-outline hover:border-primary flex items-center justify-center text-on-surface transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                play_circle
              </span>
            </a>
            <a
              href="#contact"
              aria-label="Share"
              className="w-10 h-10 rounded bg-surface-container border border-outline hover:border-primary flex items-center justify-center text-on-surface transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                share
              </span>
            </a>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin mt-gutter-xl pt-gutter-lg border-t border-outline flex flex-col sm:flex-row items-center justify-between gap-gutter-sm">
        <p className="text-label-sm text-on-surface-variant">
          © 2026 RK FITNESS. All rights reserved.
        </p>
        <Link
          to="/admin/login"
          className="text-label-sm text-on-surface-variant hover:text-primary"
        >
          Admin Console
        </Link>
      </div>
    </footer>
  );
}

export default Footer;
