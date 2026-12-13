export const MEDIA_ASSETS = {
  heroBg: '/images/hero-barbell-lift.jpg',
  aboutFloor: '/images/about-training-floor.jpg',
  authBg: '/images/auth-training-floor.jpg',
};

export const PLACEHOLDER_PLANS = [
  {
    id: 'monthly-placeholder',
    name: 'Monthly',
    durationInMonths: 1,
    price: 999,
    description: 'Flexible month-to-month access',
    isRecommended: false,
    previewBenefits: [
      'Full gym floor & cardio access',
      'Locker room & shower access',
      'Initial fitness orientation',
    ],
    benefits: [
      'Full gym floor, strength & cardio zones',
      'Locker room & shower amenities',
      'Initial movement & equipment orientation',
      'Digital member portal access',
    ],
  },
  {
    id: 'half-yearly-placeholder',
    name: 'Half Yearly',
    durationInMonths: 6,
    price: 4999,
    description: 'Consistent 6-month transformation',
    isRecommended: false,
    previewBenefits: [
      'Everything in Monthly plan',
      '2 personal training intro sessions',
      'Group conditioning classes',
    ],
    benefits: [
      'All Monthly plan benefits included',
      '2 guided personal training sessions',
      'Unlimited group conditioning classes',
      '15-day membership freeze option',
    ],
  },
  {
    id: 'yearly-placeholder',
    name: 'Yearly',
    durationInMonths: 12,
    price: 8999,
    description: 'Best value · Save ₹2,989 annually',
    isRecommended: true,
    previewBenefits: [
      'Unlimited 12-month all-zone access',
      'Quarterly InBody composition scans',
      'Custom workout & nutrition blueprint',
    ],
    benefits: [
      'Unlimited 12-month all-zone club access',
      '4 personal training sessions & custom split',
      'Quarterly InBody composition & strength audit',
      'Dedicated locker & 30-day freeze privilege',
      '2 guest passes per month',
    ],
  },
]

export const GYM_FACILITIES = [
  {
    icon: 'precision_manufacturing',
    title: 'Modern Gym Equipment',
    description:
      'Plate-loaded biomechanics machines, digital cable towers, and calibrated dumbbells up to 60 kg.',
  },
  {
    icon: 'fitness_center',
    title: 'Strength Training',
    description:
      'Eight competition power racks, Olympic lifting platforms, and competition-spec bumper plates.',
  },
  {
    icon: 'directions_run',
    title: 'Cardio Zone',
    description:
      'Curved non-motorized treadmills, Concept2 rowers, assault bikes, and stair climbers.',
  },
  {
    icon: 'sports_martial_arts',
    title: 'Personal Training',
    description:
      'Dedicated 1-on-1 coaching with custom periodized programs, form checks, and nutrition tracking.',
  },
  {
    icon: 'exercise',
    title: 'Weight Training',
    description:
      'Spacious free-weight turf with incline benches, specialty bars, and isolation stations.',
  },
  {
    icon: 'bolt',
    title: 'Functional Fitness',
    description:
      '30-meter sled track, battle ropes, plyometric boxes, kettlebells, and mobility turf.',
  },
]

export const TRAINERS = [
  {
    name: 'Arjun Deshmukh',
    specialty: 'Strength & Conditioning',
    experience: '9 Years Experience · CSCS Certified',
    image: '/images/trainers/arjun-deshmukh.png',
    alt: 'Arjun Deshmukh, Head of Strength and Conditioning',
  },
  {
    name: 'Meera Nair',
    specialty: 'Functional Fitness & Mobility',
    experience: '7 Years Experience · Athletic Rehab',
    image: '/images/trainers/meera-nair.png',
    alt: 'Meera Nair, Functional Fitness and Mobility Coach',
  },
  {
    name: 'Vikram Rathore',
    specialty: 'Hypertrophy & Bodybuilding',
    experience: '11 Years Experience · Physique Prep',
    image: '/images/trainers/vikram-rathore.png',
    alt: 'Vikram Rathore, Hypertrophy and Bodybuilding Coach',
  },
]

export const TESTIMONIALS = [
  {
    quote:
      'The equipment quality and coaching discipline at RK FITNESS are unmatched. Dropped 11 kg in six months while adding 40 kg to my deadlift.',
    name: 'Siddharth Menon',
    tenure: 'Yearly Member · 18 Months',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrC3y5L4pIIOfBt3RFaftbtfsa4TvXTfy4ZyMd5XLaSasqc4z9Q7nXoOO3CUDMTeze1xOFxQQCchG7ydlX6rIUbM12p3xGJIB59WLkKOjxE_XkvIAsto0hPGX91uvmwQCDLTm7QSF2dvY-i4PFzlrT6N2glq--Cghe-XWDl3QD-r0m3rxukZFp9Jns7LD8wldrqBzTLPjBk7YGxNKtN75E0xm68JhIH0AcrBQosoo0PRV4eCMaXQ',
  },
  {
    quote:
      'Clean, focused, zero gimmicks. Coach Meera rebuilt my shoulder mobility and now I train pain-free five mornings a week.',
    name: 'Ananya Verma',
    tenure: 'Half Yearly Member',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrCTc_He3baD0CY1gGyEri5Lckxp49lIcMEHJFy9uIZZY9U9Cb32iSuMo5WJ9WGuriYjI9rcsff7KDhP6VRcJCIP_xv8gkikbNc8xqTDSClt_LATmXoiatxkiapRGM51cBRSSlrJVEEHGJcNPmLYCBYi6-rzyXvyIjyt7r-MuFPtLBwNEGBL7pEaJRCm6Ks0xsU6kY67X9IFc1UpM_fa1dJ9mJ_1lNg7iPKtTwTa_p37m44uYuPyYw',
  },
  {
    quote:
      'Best strength floor in the city. Calibrated plates, real power racks, and an atmosphere that pushes you to show up.',
    name: 'Karthik Iyer',
    tenure: 'Yearly Member · 2 Years',
    image:
      'https://lh3.googleusercontent.com/aida/ALJJyrAwy8aaTIpyVsiMcro_7JYms67_NHTB80m82IBE0s7eHkEyLwKfls7MOhg-HAc0uuywAJIfPbUkGLvdWVf9HMU5o3UP3wgwcNNMjP8EJZuvNabo5oQ4MYwuL6VIjBqK8kcP1aAhpldhM6n4UAJi0hgHfMcBvryVoS5d4dXE1C8AZMf7vwrY1SP160Mhgbzzq4nSbjPP91Bv1oiss4oW4E7_G0gKu5QiQSIMbxOSr80K8nQDl9omzA',
  },
]
