// Synthetic identifiers for the Demo provider. They are deliberately distinct from
// Razorpay ids (`order_...`, `pay_...`) so Demo records can never be mistaken for or
// passed off as real gateway identifiers.
const crypto = require('crypto');

const DEMO_ORDER_PREFIX = 'demo_order_';
const DEMO_PAYMENT_PREFIX = 'demo_pay_';

const randomSuffix = () => crypto.randomBytes(12).toString('hex');

const newDemoOrderId = () => `${DEMO_ORDER_PREFIX}${randomSuffix()}`;
const newDemoPaymentId = () => `${DEMO_PAYMENT_PREFIX}${randomSuffix()}`;

const isDemoOrderId = (value) =>
  typeof value === 'string' && value.startsWith(DEMO_ORDER_PREFIX) && value.length > DEMO_ORDER_PREFIX.length;

const isDemoPaymentId = (value) =>
  typeof value === 'string' &&
  value.startsWith(DEMO_PAYMENT_PREFIX) &&
  value.length > DEMO_PAYMENT_PREFIX.length;

module.exports = {
  DEMO_ORDER_PREFIX,
  DEMO_PAYMENT_PREFIX,
  newDemoOrderId,
  newDemoPaymentId,
  isDemoOrderId,
  isDemoPaymentId,
};
