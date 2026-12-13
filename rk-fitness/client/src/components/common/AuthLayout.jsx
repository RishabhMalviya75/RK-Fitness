import { Link } from 'react-router-dom';
import BrandLogo from './BrandLogo.jsx';
import SafeImage from './SafeImage.jsx';
import { MEDIA_ASSETS } from '../../data/mockContent.js';

function AuthLayout({ tagline = 'Train Hard. Stay Strong.', title, subtitle, children }) {
  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col relative">
      <div className="fixed inset-0 z-0">
        <SafeImage
          src={MEDIA_ASSETS.authBg}
          alt=""
          className="w-full h-full object-cover"
          fallbackLabel=""
        />
        <div className="absolute inset-0 bg-surface/85" />
      </div>

      <header className="relative z-10 max-w-7xl mx-auto w-full px-gutter-md md:px-page-margin h-20 flex items-center justify-between">
        <BrandLogo to="/" showSubtitle={false} />
        <Link
          to="/"
          className="text-label-lg text-on-surface-variant hover:text-on-surface inline-flex items-center gap-1 transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to Home</span>
        </Link>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-gutter-md py-gutter-xl">
        <div className="w-full max-w-md bg-surface-container border border-outline rounded-lg p-gutter-xl flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <span className="text-label-sm uppercase tracking-widest text-primary">
              {tagline}
            </span>
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface uppercase">
              {title}
            </h1>
            {subtitle ? (
              <p className="text-body-md text-on-surface-variant">{subtitle}</p>
            ) : null}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

export default AuthLayout;
