import { useState } from 'react';
import AlertBanner from '../common/AlertBanner.jsx';
import Button from '../common/Button.jsx';
import FormInput from '../common/FormInput.jsx';

const CONTACT_ITEMS = [
  {
    icon: 'location_on',
    label: 'Club Address',
    value: '42 Indiranagar 100 Feet Road, Bengaluru 560038',
    mono: false,
  },
  {
    icon: 'call',
    label: 'Phone',
    value: '+91 80 4123 9800',
    mono: true,
  },
  {
    icon: 'mail',
    label: 'Email',
    value: 'hello@rkfitness.in',
    mono: false,
  },
];

function ContactSection() {
  const [form, setForm] = useState({ name: '', phone: '', email: '', message: '' });
  const [submitted, setSubmitted] = useState(false);

  const handleChange = (field) => (event) => {
    setSubmitted(false);
    setForm((prev) => ({ ...prev, [field]: event.target.value }));
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    setSubmitted(true);
    setForm({ name: '', phone: '', email: '', message: '' });
  };

  return (
    <section id="contact" className="py-section bg-surface-container-low">
      <div className="max-w-7xl mx-auto px-gutter-md md:px-page-margin grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl">
        <div className="lg:col-span-5 flex flex-col gap-gutter-lg">
          <span className="text-label-sm uppercase tracking-widest text-primary">
            Visit The Club
          </span>
          <h2 className="font-headline text-display-lg-mobile md:text-display-lg text-on-surface uppercase">
            Get In Touch
          </h2>

          <div className="flex flex-col gap-gutter-md">
            {CONTACT_ITEMS.map((item) => (
              <div key={item.label} className="flex items-start gap-gutter-md">
                <span className="material-symbols-outlined text-primary mt-0.5" aria-hidden="true">
                  {item.icon}
                </span>
                <div>
                  <p className="text-label-lg text-on-surface">{item.label}</p>
                  <p
                    className={
                      item.mono
                        ? 'font-mono text-mono-md text-on-surface-variant tabular-nums'
                        : 'text-body-md text-on-surface-variant'
                    }
                  >
                    {item.value}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-lg bg-surface-container border border-outline p-gutter-lg flex flex-col items-center justify-center gap-gutter-sm min-h-44 text-center">
            <span
              className="material-symbols-outlined text-primary text-headline-lg"
              aria-hidden="true"
            >
              map
            </span>
            <p className="text-title-md text-on-surface">RK FITNESS Flagship — Indiranagar</p>
            <p className="text-label-sm text-on-surface-variant">
              Google Maps Embed · Free Basement Parking Available
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 bg-surface-container border border-outline rounded-lg p-gutter-xl">
          <h3 className="font-headline text-headline-md text-on-surface uppercase mb-gutter-lg">
            Book a Free Gym Tour
          </h3>
          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
              <FormInput
                id="contact-name"
                label="Full Name"
                type="text"
                required
                value={form.name}
                onChange={handleChange('name')}
                placeholder="Your name"
              />
              <FormInput
                id="contact-phone"
                label="Phone Number"
                type="tel"
                required
                value={form.phone}
                onChange={handleChange('phone')}
                placeholder="+91 98765 43210"
              />
            </div>

            <FormInput
              id="contact-email"
              label="Email Address"
              type="email"
              required
              value={form.email}
              onChange={handleChange('email')}
              placeholder="you@example.com"
            />

            <FormInput
              id="contact-message"
              label="Message"
              as="textarea"
              rows={4}
              value={form.message}
              onChange={handleChange('message')}
              placeholder="Tell us your fitness goals or preferred visit time..."
            />

            <Button type="submit" variant="primary" className="w-full md:w-fit px-gutter-xl">
              Send Inquiry
            </Button>

            {submitted ? (
              <AlertBanner
                variant="success"
                message="Inquiry received. Our front desk will reach out within 2 hours."
                onClose={() => setSubmitted(false)}
              />
            ) : null}
          </form>
        </div>
      </div>
    </section>
  );
}

export default ContactSection;
