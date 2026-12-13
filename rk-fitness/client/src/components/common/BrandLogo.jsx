import { Link } from 'react-router-dom';

function BrandLogo({ to = '/', subtitle = 'Train Hard. Stay Strong.', showSubtitle = true }) {
  return (
    <Link to={to} className="flex items-center gap-gutter-sm shrink-0">
      <span className="w-9 h-9 rounded bg-primary text-on-primary flex items-center justify-center font-headline text-headline-md">
        RK
      </span>
      <div className="flex flex-col">
        <span className="font-headline text-headline-md text-on-surface tracking-wider leading-none">
          RK FITNESS
        </span>
        {showSubtitle && subtitle ? (
          <span className="text-label-sm text-primary tracking-widest uppercase leading-none">
            {subtitle}
          </span>
        ) : null}
      </div>
    </Link>
  );
}

export default BrandLogo;
