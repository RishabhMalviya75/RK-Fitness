import Navbar from '../components/common/Navbar.jsx';
import Footer from '../components/common/Footer.jsx';
import Button from '../components/common/Button.jsx';

function NotFoundPage({
  code = '404',
  title = 'Page Not Found',
  description = 'The page you are looking for does not exist or has been moved.',
}) {
  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-gutter-md py-section">
        <div className="max-w-md w-full bg-surface-container border border-outline rounded-lg p-gutter-xl text-center flex flex-col items-center gap-gutter-md">
          <span className="font-mono text-display-lg text-primary tabular-nums">{code}</span>
          <h1 className="font-headline text-headline-lg text-on-surface uppercase">{title}</h1>
          <p className="text-body-md text-on-surface-variant">{description}</p>
          <Button to="/" variant="primary" className="mt-gutter-xs">
            Back to Home
          </Button>
        </div>
      </main>
      <Footer compact />
    </div>
  );
}

export default NotFoundPage;
